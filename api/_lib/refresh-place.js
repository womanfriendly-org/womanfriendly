import { db } from './db.js';
import { placeStatus, topVibes } from './place-status.js';

/** Recalculates one place from its ratings and saves the result. */
export async function refreshPlace(placeId, config, now = Date.now()) {
  const [[place], ratings, allRaters] = await Promise.all([
    db(`places?id=eq.${placeId}&select=id,status,drop_count`),
    db(`ratings?place_id=eq.${placeId}&select=id,rater_key,color,vibes,ignored,created_at,updated_at`),
    db('ratings?select=rater_key'),
  ]);
  if (!place || place.status === 'closed') return null;

  const raters = new Set(allRaters.map((r) => r.rater_key)).size;
  const next = placeStatus({ ratings, raters, now, config });
  if (next.ignoreIds.length) {
    await db(`ratings?id=in.(${next.ignoreIds.join(',')})`, { method: 'PATCH', body: { ignored: true } });
  }
  const justDropped = place.status === 'green' && next.status === 'down';
  // Back without waiting: the only bad rating was corrected or cancelled, so the drop never counted.
  const undone = place.status === 'down' && next.status !== 'down' && !next.ignoreIds.length;
  await db(`places?id=eq.${placeId}`, {
    method: 'PATCH',
    body: {
      status: next.status,
      dropped_at: next.droppedAt,
      drop_count: Math.max(0, place.drop_count + (justDropped ? 1 : 0) - (undone ? 1 : 0)),
      vibes: topVibes(ratings.filter((r) => !r.ignored)),
    },
  });
  return { ...next, justDropped };
}
