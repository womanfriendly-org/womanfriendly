// The names of areas, ours and not Google's, so that they may be sent to the model.
const TLV = 'תל אביב';
const AREAS = [
  [`${TLV}, הצפון הישן`, 32.087, 34.775], [`${TLV}, הצפון החדש`, 32.087, 34.79], [`${TLV}, לב העיר`, 32.074, 34.775],
  [`${TLV}, שרונה והסביבה`, 32.072, 34.788], [`${TLV}, רוטשילד ונחלת בנימין`, 32.065, 34.773], [`${TLV}, נווה צדק`, 32.061, 34.765],
  [`${TLV}, פלורנטין`, 32.056, 34.77], [`${TLV}, יפו`, 32.051, 34.755], [`${TLV}, הנמל`, 32.098, 34.775],
  [`${TLV}, רמת אביב`, 32.113, 34.798], [`${TLV}, רמת החייל`, 32.11, 34.838], [`${TLV}, מזרח העיר`, 32.058, 34.797],
  ['גבעתיים ורמת גן', 32.077, 34.814], ['חולון', 32.015, 34.78], ['בת ים', 32.017, 34.745], ['ראשון לציון', 31.97, 34.79],
  ['קריית אונו והסביבה', 32.05, 34.872], ['פתח תקווה', 32.09, 34.89], ['רמת השרון', 32.142, 34.84], ['הרצליה', 32.165, 34.843],
  ['הרצליה', 32.175, 34.805], ['הוד השרון', 32.15, 34.89], ['רעננה', 32.184, 34.87], ['כפר סבא', 32.176, 34.91],
  ['נתניה', 32.32, 34.855], ['חדרה', 32.434, 34.92], ['מודיעין', 31.9, 35.01], ['רחובות', 31.894, 34.81], ['אשדוד', 31.8, 34.645],
  ['אשקלון', 31.668, 34.57], ['ירושלים', 31.778, 35.215], ['חיפה', 32.8, 34.99], ['באר שבע', 31.252, 34.79], ['אילת', 29.557, 34.95],
];
const LONG = [...new Set(AREAS.flatMap(([name]) => name.split(/[, ]+/)).map((w) => w.replace(/^ו/, '')))].filter((w) => w.length > 5 && w !== 'הסביבה');
/** One letter is missing, extra or different. */
function oneOff(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}
/** The model sometimes misses a letter in the name of an area. */
export const spell = (text) => text.replace(/[א-ת]{5,}/g, (word) => {
  const ways = [0, 1, 2].map((n) => word.match(new RegExp(`^([ובלמש]{${n}})(.+)$`))).filter(Boolean);
  if (ways.some(([, , rest]) => LONG.includes(rest))) return word;
  for (const [, before, rest] of ways) {
    const right = LONG.find((w) => oneOff(rest, w));
    if (right) return before + right;
  }
  return word;
});

/** Why a place fits, from its area and vibes alone: "ביפו, מקום שמח לערב עם חברות". */
export function reason(area, vibes) {
  const how = [['quiet', 'שקט'], ['lively', 'שמח']].filter(([v]) => vibes.includes(v)).map(([, w]) => w).join(' ו');
  const what = [['friends', 'לערב עם חברות'], ['date', 'לדייט']].filter(([v]) => vibes.includes(v)).map(([, w]) => w).join(' או ');
  const where = area && `ב${area.replace(`${TLV}, `, '').replace(/^הנמל$/, 'נמל תל אביב').replace(/^הצפון/, 'צפון')}`;
  return [where, how ? `מקום ${[how, what].filter(Boolean).join(' ')}` : what && `מתאים ${what}`].filter(Boolean).join(', ');
}

const KM = 111.32, FAR = 6;

/** The nearest area to a location, or null when none is near. */
export function areaOf({ lat, lng }) {
  if (lat == null || lng == null) return null;
  let best = null, least = FAR;
  for (const [name, y, x] of AREAS) {
    const km = Math.hypot((lat - y) * KM, (lng - x) * KM * Math.cos((lat * Math.PI) / 180));
    if (km < least) [best, least] = [name, km];
  }
  return best;
}
