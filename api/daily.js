import config from '../config.json' with { type: 'json' };
import { db } from './_lib/db.js';
import { lookUp } from './_lib/google.js';
import { mailAdmin } from './_lib/mail.js';
import { refreshPlace } from './_lib/refresh-place.js';

const DAY = 24 * 60 * 60 * 1000;
const MOST = 50; // in one run. The rest wait for tomorrow

/**
 * Vercel calls this once a day (see vercel.json). It does only what is due, so calling it again does nothing,
 * and it answers nothing about the places. That is why it needs no secret.
 */
export async function GET() {
  const before = (days) => new Date(Date.now() - days * DAY).toISOString();
  let failed = 0;
  const each = async (rows, run) => {
    for (const row of rows) {
      try { await run(row); } catch (error) {
        failed += 1;
        console.error(/^(database|google) \d+$/.test(error.message) ? error.message : error.name);
      }
    }
  };
  try {
    // Places that went down come back by themselves when enough time and enough new greens have passed.
    await each(await db('places?status=eq.down&select=id'), ({ id }) => refreshPlace(id, config));

    // Google lets us keep a location for 30 days. From day 27 we ask again, which leaves three days for retries.
    const due = await db(`places?google_place_id=not.is.null&lat=not.is.null&location_fetched_at=lt.${before(27)}`
      + `&select=id,google_place_id,status,location_fetched_at&order=location_fetched_at&limit=${MOST}`);
    await each(due, async (place) => {
      const save = (body) => db(`places?id=eq.${place.id}`, { method: 'PATCH', body });
      const forget = { lat: null, lng: null };
      let found;
      try { found = await lookUp(place.google_place_id); } catch (error) {
        if (Date.parse(place.location_fetched_at) < Date.now() - 30 * DAY) await save(forget);
        throw error;
      }
      if (!found) await save(forget); // Google no longer knows it
      else await save({ lat: found.lat, lng: found.lng, location_fetched_at: new Date().toISOString(), ...(found.closed && { status: 'closed' }) });
      if (found?.closed && place.status !== 'closed') {
        await mailAdmin({
          subject: `מקום נסגר: ${found.name}`, key: `closed/${place.id}`,
          lines: [`לפי Google, ${found.name || 'אחד המקומות'} נסגר לצמיתות, ולכן ירד מהמפה.`, 'זה מידע בלבד. אין מה לעשות.'],
        });
      }
    });
  } catch (error) {
    failed += 1;
    console.error(/^database \d+$/.test(error.message) ? error.message : error.name);
  }
  return Response.json({ ok: !failed }, { status: failed ? 500 : 200 });
}
