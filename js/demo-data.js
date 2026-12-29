// Sample data, so the screens can be tried before the server is connected.
// The places are invented. The traffic-light rules are the real ones.
import { placeStatus, topVibes } from '../api/_lib/place-status.js';

const config = {
  small_community_max: 50, small_min_greens_to_show: 1, small_orange_to_drop: 1, small_red_to_drop: 1,
  small_return_days: 90, small_return_greens: 2, small_return_days_after_growth: 30, correction_hours: 24,
};
const place = (id, name, type, address, lat, lng) => ({ id, name, type, address, lat, lng });
const places = [
  place('p1', 'קפה נוהד', 'cafe', 'רחוב הדקל 42, תל אביב', 32.0835, 34.7765),
  place('p2', 'בר היען', 'bar', 'רחוב השקמה 7, תל אביב', 32.0700, 34.7738),
  place('p3', 'מסעדת לולה', 'restaurant', 'שדרות הזית 18, תל אביב', 32.0660, 34.7815),
  place('p4', 'המאפייה של תמר', 'cafe', 'רחוב הרימון 3, תל אביב', 32.0905, 34.7835),
  place('p5', 'גינה תשע', 'bar', 'סמטת התאנה 9, תל אביב', 32.0570, 34.7705),
  place('p6', 'שולחן ארוך', 'restaurant', 'רחוב הגפן 25, תל אביב', 32.0775, 34.7870),
  place('p7', 'קפה מרפסת', 'cafe', 'רחוב האלון 11, תל אביב', 32.0618, 34.7768),
  place('p8', 'בר לימון', 'bar', 'רחוב הערבה 30, תל אביב', 32.0752, 34.7725),
  place('p9', 'טברנה כחולה', 'restaurant', 'רחוב הים 5, תל אביב', 32.0870, 34.7718),
];

let ratings;
let count = 0;
function add(place_id, rater_key, color, daysAgo, vibes = []) {
  const at = new Date(Date.now() - daysAgo * 86400000).toISOString();
  ratings.push({ id: `r${++count}`, place_id, rater_key, color, vibes, ignored: false, created_at: at, updated_at: at });
}
export function reset() {
  ratings = [];
  add('p1', 'a', 'green', 12, ['friends', 'quiet']);
  add('p1', 'b', 'green', 4, ['quiet']);
  add('p2', 'a', 'green', 20, ['lively', 'friends']);
  add('p3', 'c', 'green', 9, ['date']);
  add('p4', 'd', 'green', 2);
  add('p5', 'b', 'green', 30, ['lively']);
  add('p6', 'e', 'green', 15, ['friends', 'date']);
  add('p7', 'c', 'green', 6);
  add('p7', 'd', 'red', 3);
}
reset();

const ofPlace = (id) => ratings.filter((r) => r.place_id === id);
const mine = (id) =>
  ofPlace(id).filter((r) => r.rater_key === 'me').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

export async function greenPlaces() {
  return places
    .filter((p) => placeStatus({ ratings: ofPlace(p.id), raters: 5, config }).status === 'green')
    .map((p) => ({ ...p, vibes: topVibes(ofPlace(p.id)) }));
}
export async function search(text) {
  const query = text.trim();
  return query ? places.filter((p) => `${p.name} ${p.address}`.includes(query)).slice(0, 5) : [];
}
const AREAS = [['הצפון הישן', 32.087, 34.7755], ['לב העיר', 32.0725, 34.7745], ['נווה צדק', 32.0615, 34.7665], ['רוטשילד', 32.064, 34.774]];
export async function searchAreas(text) {
  const query = text.trim();
  return AREAS.filter(([name]) => query && name.includes(query)).map(([name, lat, lng]) => ({
    name, address: 'תל אביב', bounds: async () => ({ north: lat + 0.004, south: lat - 0.004, east: lng + 0.004, west: lng - 0.004 }),
  }));
}
export async function rate(id, color) {
  const last = mine(id);
  if (last && Date.now() - Date.parse(last.created_at) < config.correction_hours * 3600000) {
    Object.assign(last, { color, vibes: [], updated_at: new Date().toISOString() });
  } else add(id, 'me', color, 0);
}
export async function sendVibes(id, vibes) { mine(id).vibes = vibes; }
export async function sendReasons() { /* anonymous: nothing about her is kept */ }
export const myRating = async (id) => mine(id)?.color ?? null;
export async function cancel(id) { ratings.splice(ratings.indexOf(mine(id)), 1); }
/** A pretend helper: the real one is in api/where. */
export async function where(messages, only) {
  const found = (await greenPlaces()).filter((p) => !only || only.includes(p.id)).slice(0, 3);
  return { reply: 'הנה כמה רעיונות מהמפה. כדאי להתקשר ולוודא שיש מקום.', picks: found.map((p) => ({ id: p.id, why: 'דוגמה להסבר קצר' })), needs_help: false };
}
export function forget() { /* nothing is remembered */ }
export async function join() { /* nothing is sent */ }
export const invitation = () => 'הזמנה לדוגמה: https://womanfriendly.org';
export async function deleteAccount() { reset(); }
export const help = async () => (await fetch('data/help.json')).json();
export async function fill() { /* the sample places already have names */ }
