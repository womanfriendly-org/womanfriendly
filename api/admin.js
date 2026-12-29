import config from '../config.json' with { type: 'json' };
import { approvedMember, db } from './_lib/db.js';
import { nameOf } from './_lib/google.js';
import { handler } from './_lib/http.js';
import { mailAdmin } from './_lib/mail.js';
import { refreshPlace } from './_lib/refresh-place.js';
import { numbers, summary } from './_lib/summary.js';

const TYPES = ['restaurant', 'cafe', 'bar'];
const VIBES = ['friends', 'date', 'quiet', 'lively'];
const fail = (status, error) => ({ status, error });

export default handler(async (req) => {
  const member = await approvedMember(req);
  if (!member) return fail(401, 'login');
  if (!member.is_admin) return fail(403, 'admin');

  const body = req.body ?? {};
  if (body.action === 'overview') return overview();
  if (body.action === 'summary') return mailSummary();
  if (typeof body.place !== 'string' || !/^[0-9a-f-]{36}$/.test(body.place)) return fail(400, 'place');
  if (body.action === 'fix') return fix(body);
  if (body.action === 'restore') return restore(body.place);
  return fail(400, 'action');
});

/**
 * Ratings go out with a place, a colour and a month. Never with a day or anything that points to a woman:
 * in a small community a day is enough to guess who it was.
 */
async function overview() {
  const [members, places, ratings, answers] = await Promise.all([
    db('members?status=eq.approved&select=name,rater_key,joined_at&order=joined_at.desc'),
    db('places?select=id,google_place_id,status,dropped_at,drop_count,vibes,type_override,vibe_override,manual_details&order=created_at.desc'),
    db('ratings?select=place_id,rater_key,color,created_at&order=created_at.desc'),
    db('answers?select=place_id,reasons'),
  ]);
  const weekAgo = Date.now() - 7 * 86400000;
  return {
    numbers: { ...numbers(members, ratings), most: config.pilot_max_members },
    members: members.map((m) => ({ name: m.name, joined: m.joined_at.slice(0, 10) })),
    places: places.map(({ dropped_at, ...place }) => ({
      ...place, dropped: dropped_at?.slice(0, 7) ?? null, new_drop: place.status === 'down' && Date.parse(dropped_at) > weekAgo,
    })),
    ratings: ratings.map((r) => ({ place_id: r.place_id, color: r.color, month: r.created_at.slice(0, 7) })),
    answers: summary(answers),
  };
}

/** The pilot in one e-mail: totals only, nothing about who rated. */
async function mailSummary() {
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const [members, ratings, down] = await Promise.all([
    db('members?status=eq.approved&select=id,is_admin,invited_by,rater_key,joined_at'),
    db('ratings?select=rater_key,color,created_at'),
    db(`places?status=eq.down&dropped_at=gt.${weekAgo}&select=google_place_id,manual_details`),
  ]);
  const n = numbers(members, ratings);
  const admins = members.filter((m) => m.is_admin).map((m) => m.id);
  const byFriend = members.filter((m) => m.invited_by && !admins.includes(m.invited_by)).length;
  const dropped = await Promise.all(down.map(nameOf));
  const sent = await mailAdmin({
    subject: 'סיכום הפיילוט',
    lines: [
      `חברות וחברים: ${n.members} מתוך ${config.pilot_max_members}. דרך חברה ולא דרכך: ${byFriend}.`,
      `דירוגים: ${n.ratings}.`,
      `דירוגים ירוקים: ${n.ratings ? Math.round((n.greens / n.ratings) * 100) : 0}% (${n.greens} מתוך ${n.ratings}).`,
      `חזרו לדרג אחרי השבוע הראשון: ${n.returned}.`,
      `ירדו מהמפה השבוע: ${dropped.join(', ') || 'אין'}.`,
    ],
    link: ['למסך הניהול', 'https://womanfriendly.org/admin.html'],
  });
  return sent ? { ok: true } : fail(502, 'mail');
}

/** null gives the place back its own type or vibes. */
async function fix({ place, type = null, vibes = null }) {
  if (type !== null && !TYPES.includes(type)) return fail(400, 'type');
  if (vibes !== null && !(Array.isArray(vibes) && vibes.every((v) => VIBES.includes(v)))) return fail(400, 'vibes');
  await db(`places?id=eq.${place}`, { method: 'PATCH', body: { type_override: type, vibe_override: vibes } });
  return { ok: true };
}

/** For mistakes only: the orange and red ratings stop counting, and stay in the list. */
async function restore(id) {
  const [place] = await db(`places?id=eq.${id}&select=status`);
  if (place?.status !== 'down') return fail(409, 'not_down');
  await db(`ratings?place_id=eq.${id}&color=in.(orange,red)`, { method: 'PATCH', body: { ignored: true } });
  return { ok: true, on_map: (await refreshPlace(id, config)).status === 'green' };
}
