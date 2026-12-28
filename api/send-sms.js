import { createHmac, timingSafeEqual } from 'node:crypto';
import config from '../config.json' with { type: 'json' };
import { db, inviter } from './_lib/db.js';
import { secret } from './_lib/secret.js';

const answer = (status, message) => Response.json(message ? { error: { http_code: status, message } } : {}, { status });

/** Supabase signs every call. Without its signature nobody can make us send messages. */
function signed(headers, body) {
  const id = headers.get('webhook-id'), at = headers.get('webhook-timestamp');
  const key = secret('SEND_SMS_HOOK_SECRET').replace(/^v1,whsec_/, '');
  if (!key || !id || !(Math.abs(Date.now() / 1000 - Number(at)) < 300)) return false;
  const right = createHmac('sha256', Buffer.from(key, 'base64')).update(`${id}.${at}.${body}`).digest();
  return (headers.get('webhook-signature') ?? '').split(' ').some((one) => {
    const given = Buffer.from(one.replace(/^v1,/, ''), 'base64');
    return given.length === right.length && timingSafeEqual(given, right);
  });
}

/** Supabase calls this with a code, and we send it through SMS4Free. The number and the code are never logged. */
export async function POST(request) {
  const body = await request.text();
  if (!signed(request.headers, body)) return answer(401, 'signature');
  try {
    const { user, sms } = JSON.parse(body);
    const number = String(sms.phone || user.new_phone || user.phone).replace(/\D/g, '');
    if (!/^9725\d{8}$/.test(number)) return answer(400, 'only Israeli mobile numbers');
    // Until joining opens, only members and invited women get a code. Nobody else can use up the messages.
    const known = config.joining_open || (await inviter(user.user_metadata?.invite))
      || (await db(`members?id=eq.${encodeURIComponent(user.id)}&select=id`)).length;
    if (!known) return answer(403, 'joining is closed');
    const res = await fetch('https://api.sms4free.co.il/ApiSMS/v2/SendSMS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4000), // Supabase waits five seconds
      body: JSON.stringify({
        key: secret('SMS4FREE_KEY'), user: secret('SMS4FREE_USER'), pass: secret('SMS4FREE_PASS'),
        sender: secret('SMS4FREE_SENDER') || secret('SMS4FREE_USER'), // a name in letters works only after buying a package
        recipient: `0${number.slice(3)}`,
        msg: `קוד הכניסה שלך ל-Woman Friendly: ${sms.otp}\n\n@womanfriendly.org #${sms.otp}`, // the last line lets the phone fill it in
      }),
    });
    const { status } = await res.json();
    if (status > 0) return answer(200);
    console.error(`sms ${Number(status)}`);
  } catch (error) {
    console.error(/^database \d+$/.test(error.message) ? error.message : error.name);
  }
  return answer(500, 'not sent');
}
