import config from '../config.json' with { type: 'json' };
import { db, inviter, signedIn } from './_lib/db.js';
import { handler } from './_lib/http.js';
import { mailAdmin } from './_lib/mail.js';

const fail = (status, error) => ({ status, error });
const text = (value, most) => (typeof value === 'string' && value.trim().length <= most ? value.trim() : '');

/** Turns whoever signed in and verified a phone into a member. For now only through a personal invitation. */
export default handler(async (req) => {
  const user = await signedIn(req);
  if (!user) return fail(401, 'login');
  if (!/^9725\d{8}$/.test(user.phone ?? '') || !user.phone_confirmed_at) return fail(403, 'phone');

  const body = req.body ?? {};
  const name = text(body.name, 80), email = text(body.email, 254), social = text(body.social, 300);
  if (!name) return fail(400, 'name');
  if (!['female', 'male', 'other'].includes(body.gender)) return fail(400, 'gender');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'email');
  if (body.terms !== true) return fail(400, 'terms');

  const friend = await inviter(body.invite);
  if (!friend) return fail(403, 'invite');
  const [already] = await db(`members?id=eq.${encodeURIComponent(user.id)}&select=id`);
  if (already) return { ok: true };
  const count = (await db('members?status=eq.approved&select=id')).length;
  if (count >= config.pilot_max_members) return fail(403, 'full');

  await db('members', {
    method: 'POST',
    body: {
      id: user.id, name, gender: body.gender, email, social_link: social || null, status: 'approved',
      invited_by: friend.id, updates_consent: body.updates === true, terms_accepted_at: new Date().toISOString(),
    },
  });
  await mailAdmin({
    subject: `הצטרפות חדשה: ${name}`, key: `joined/${user.id}`,
    lines: [`${name} עכשיו בקהילה.`, `יש ${count + 1} חברות וחברים, מתוך ${config.pilot_max_members}.`],
    link: ['למסך הניהול', 'https://womanfriendly.org/admin.html#members'],
  });
  return { ok: true };
});
