import config from '../config.json' with { type: 'json' };
import { approvedMember, db } from './_lib/db.js';
import { checkPlace, nameOf } from './_lib/google.js';
import { handler } from './_lib/http.js';
import { mailAdmin } from './_lib/mail.js';
import { refreshPlace } from './_lib/refresh-place.js';

const HOUR = 60 * 60 * 1000;
const COLORS = ['green', 'orange', 'red'];
const VIBES = ['friends', 'date', 'quiet', 'lively'];
const REASONS = ['staff', 'security', 'individuals', 'crowd', 'venue', 'no_one_to_ask'];

const fail = (status, error) => ({ status, error });
const picked = (list, allowed) =>
  Array.isArray(list) && list.length > 0 && list.every((item) => allowed.includes(item))
    ? [...new Set(list)]
    : null;

export default handler(async (req) => {
  const member = await approvedMember(req);
  if (!member) return fail(401, 'login');
  if (!['female', 'other'].includes(member.gender)) return fail(403, 'view_only');

  const body = req.body ?? {};
  const placeId = body.google_place_id;
  if (typeof placeId !== 'string' || !/^[\w-]{10,300}$/.test(placeId)) return fail(400, 'place');

  if (body.action === 'rate') return rate(member, placeId, body.color, body.answer_id);
  if (body.action === 'mine') return mine(member, placeId);
  if (body.action === 'cancel') return cancel(member, placeId, body.answer_id);
  if (body.action === 'vibes') return vibes(member, placeId, body.vibes);
  if (body.action === 'reasons') return reasons(member, placeId, body.reasons);
  return fail(400, 'action');
});

const findPlace = async (googleId) =>
  (await db(`places?google_place_id=eq.${googleId}&select=id`))[0];

const lastRating = async (member, place) =>
  (await db(
    `ratings?place_id=eq.${place.id}&rater_key=eq.${member.rater_key}` +
      '&select=id,color,created_at,updated_at&order=created_at.desc&limit=1',
  ))[0];

/** Her last rating of this place, while it can still be changed or cancelled. */
async function openRating(member, place) {
  const last = place && (await lastRating(member, place));
  return last && Date.now() - Date.parse(last.created_at) < config.correction_hours * HOUR ? last : null;
}

/** The answer's random id is known only to her own device. The place must match too. */
async function removeAnswer(place, id) {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return;
  await db(`answers?id=eq.${id}&place_id=eq.${place.id}`, { method: 'DELETE' });
}

async function mine(member, googleId) {
  const last = await openRating(member, await findPlace(googleId));
  return { color: last?.color ?? null };
}

async function cancel(member, googleId, answerId) {
  const place = await findPlace(googleId);
  const last = await openRating(member, place);
  if (!last) return fail(409, 'no_rating');
  await db(`ratings?id=eq.${last.id}`, { method: 'DELETE' });
  await removeAnswer(place, answerId);
  await refreshPlace(place.id, config);
  return { ok: true };
}

async function rate(member, googleId, color, answerId) {
  if (!COLORS.includes(color)) return fail(400, 'color');
  const now = Date.now();

  const today = await db(
    `ratings?rater_key=eq.${member.rater_key}` +
      `&created_at=gte.${new Date(now - 24 * HOUR).toISOString()}&select=id`,
  );
  if (today.length >= config.max_ratings_per_day) return fail(429, 'too_many');

  let place = await findPlace(googleId);
  if (!place) {
    const location = await checkPlace(googleId);
    if (!location) return fail(400, 'place');
    [place] = await db('places?on_conflict=google_place_id', {
      method: 'POST',
      headers: { Prefer: 'return=representation,resolution=merge-duplicates' },
      body: { google_place_id: googleId, ...location, location_fetched_at: new Date(now).toISOString() },
    });
  }

  const last = await openRating(member, place);
  if (last) {
    await db(`ratings?id=eq.${last.id}`, {
      method: 'PATCH',
      body: { color, vibes: [], ignored: false, updated_at: new Date(now).toISOString() },
    });
    await removeAnswer(place, answerId);
  } else {
    await db('ratings', {
      method: 'POST',
      body: { place_id: place.id, rater_key: member.rater_key, color },
    });
  }
  const { justDropped } = (await refreshPlace(place.id, config)) ?? {};
  if (justDropped) await tellAdmin(place.id, googleId);

  // The answer is the same whether or not the place is on the map.
  return { ok: true };
}

/** Only the name of the place. Never the colour, or anything about who rated. */
async function tellAdmin(placeId, googleId) {
  const name = await nameOf({ google_place_id: googleId });
  await mailAdmin({
    subject: `מקום ירד מהמפה: ${name}`, key: `down/${placeId}`,
    lines: [`${name} ירד מהמפה.`, 'זה מידע בלבד. המקום יחזור לבד כשהתנאים יתקיימו.'],
    link: ['למסך הניהול', 'https://womanfriendly.org/admin.html'],
  });
}

/** The latest rating, only if she gave it in the last hour. Follow-up answers need it. */
async function freshRating(member, googleId) {
  const place = await findPlace(googleId);
  const last = place && (await lastRating(member, place));
  return last && Date.now() - Date.parse(last.updated_at) < HOUR ? { place, last } : null;
}

async function vibes(member, googleId, list) {
  const chosen = Array.isArray(list) && !list.length ? [] : picked(list, VIBES); // empty: she took them all back
  if (!chosen) return fail(400, 'vibes');
  const fresh = await freshRating(member, googleId);
  if (fresh?.last.color !== 'green') return fail(409, 'no_rating');
  await db(`ratings?id=eq.${fresh.last.id}`, { method: 'PATCH', body: { vibes: chosen } });
  await refreshPlace(fresh.place.id, config);
  return { ok: true };
}

/**
 * Saved with place, colour and month only. Nothing in the database links it to her or to her rating.
 * The id goes back to her device alone, so that she can still take the answer back.
 */
async function reasons(member, googleId, list) {
  const chosen = picked(list, REASONS);
  if (!chosen) return fail(400, 'reasons');
  const fresh = await freshRating(member, googleId);
  if (!fresh || fresh.last.color === 'green') return fail(409, 'no_rating');
  const [answer] = await db('answers', {
    method: 'POST',
    body: {
      place_id: fresh.place.id,
      color: fresh.last.color,
      month: `${new Date().toISOString().slice(0, 7)}-01`,
      reasons: chosen,
    },
  });
  return { ok: true, answer_id: answer.id };
}
