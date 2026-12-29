// Sends the automatic e-mails through Resend. A mail that fails never stops what the woman was doing.
import { db } from './db.js';
import { secret } from './secret.js';

const FROM = 'Woman Friendly <info@womanfriendly.org>';
const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * lines: the paragraphs. link: [words, address], optional.
 * key: Resend sends only one mail with the same key in 24 hours, so a second run does not send twice.
 * Returns whether Resend accepted it.
 */
export async function sendMail({ to, subject, lines, link, key }) {
  const html = `<div dir="rtl" lang="he" style="font-family:Arial,sans-serif;font-size:17px;line-height:1.6;color:#3b2a2c;text-align:right">${
    lines.map((line) => `<p>${safe(line)}</p>`).join('')}${link ? `<p><a href="${link[1]}" style="color:#6b1f33">${safe(link[0])}</a></p>` : ''}</div>`;
  const text = [...lines, ...(link ? [`${link[0]}: ${link[1]}`] : [])].join('\n\n');
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret('RESEND_API_KEY')}`, 'Content-Type': 'application/json',
        'User-Agent': 'womanfriendly/1.0', ...(key && { 'Idempotency-Key': key }),
      },
      body: JSON.stringify({ from: FROM, to, subject: subject.replace(/\s+/g, ' '), html, text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error(`mail ${res.status}`);
    return res.ok;
  } catch (error) {
    console.error(`mail ${error.name}`);
    return false;
  }
}

/** The same, to the admin. */
export async function mailAdmin(mail) {
  try {
    const admins = await db('members?is_admin=eq.true&select=email');
    return admins.length > 0 && await sendMail({ ...mail, to: admins.map((a) => a.email) });
  } catch (error) {
    console.error(`mail ${error.name}`);
    return false;
  }
}
