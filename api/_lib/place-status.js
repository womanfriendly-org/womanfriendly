// The traffic-light rules, in one place. No database and no network here,
// so every rule can be tested. The numbers come from config.json.

const DAY = 24 * 60 * 60 * 1000;
const time = (value) => new Date(value).getTime();

/** Newest rating of each woman. Only this one counts. */
export function latestPerRater(ratings) {
  const latest = new Map();
  for (const rating of ratings) {
    const known = latest.get(rating.rater_key);
    if (!known || time(rating.created_at) > time(known.created_at)) {
      latest.set(rating.rater_key, rating);
    }
  }
  return [...latest.values()];
}

/** Two most common vibes among the green ratings that count. */
export function topVibes(ratings) {
  const counts = new Map();
  for (const rating of latestPerRater(ratings)) {
    if (rating.color !== 'green') continue;
    for (const vibe of rating.vibes ?? []) counts.set(vibe, (counts.get(vibe) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([vibe]) => vibe);
}

/**
 * Decides whether a place is on the map.
 * ratings: every rating of the place { id, rater_key, color, ignored, created_at, updated_at }
 * raters:  how many different women have rated anything in the community
 * Returns { status, droppedAt, ignoreIds }. ignoreIds are the orange and red
 * ratings that stop counting because the place has just returned.
 */
export function placeStatus({ ratings, raters, now = Date.now(), config }) {
  const counted = ratings.filter((r) => !r.ignored);
  const greens = (list) => latestPerRater(list).filter((r) => r.color === 'green');

  // A correction replaces the row itself, so a corrected orange or red is not here.
  // A new green on another day does not erase an old red: the place still has to wait.
  const raterCount = (color) =>
    new Set(counted.filter((r) => r.color === color).map((r) => r.rater_key)).size;
  const dropped =
    raterCount('orange') >= config.small_orange_to_drop ||
    raterCount('red') >= config.small_red_to_drop;

  if (!dropped) {
    const shown = greens(counted).length >= config.small_min_greens_to_show;
    return { status: shown ? 'green' : 'none', droppedAt: null, ignoreIds: [] };
  }

  const bad = counted.filter((r) => r.color !== 'green');
  const lastBad = Math.max(...bad.map((r) => time(r.updated_at)));
  const waitDays =
    raters > config.small_community_max
      ? config.small_return_days_after_growth
      : config.small_return_days;
  const newGreens = greens(counted).filter((r) => time(r.updated_at) > lastBad);

  if (now - lastBad >= waitDays * DAY && newGreens.length >= config.small_return_greens) {
    return { status: 'green', droppedAt: null, ignoreIds: bad.map((r) => r.id) };
  }
  return { status: 'down', droppedAt: new Date(lastBad).toISOString(), ignoreIds: [] };
}
