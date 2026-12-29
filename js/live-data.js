// The real data: places from Supabase, names from Google, ratings through the server functions.
import { accessToken } from './auth.js';
import { google } from './google.js';
import { API, SUPABASE_KEY, SUPABASE_URL } from './settings.js';

const KIND = { cafe: ['cafe', 'coffee_shop', 'bakery'], bar: ['bar', 'pub', 'wine_bar', 'night_club'] };
function kind(types = []) {
  if (types.some((t) => KIND.bar.includes(t))) return 'bar';
  if (types.some((t) => KIND.cafe.includes(t))) return 'cafe';
  if (types.some((t) => t === 'restaurant' || t.endsWith('_restaurant'))) return 'restaurant';
  return null;
}

/** Her own row. Null when she is not a member. */
export async function me() {
  const token = await accessToken();
  if (!token) return null;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/members?select=gender,status,is_admin,invite_code`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('member');
  return (await res.json())[0] ?? null;
}

export async function greenPlaces() {
  const token = await accessToken();
  if (!token) return [];
  const res = await fetch(`${SUPABASE_URL}/rest/v1/places?select=id,google_place_id,lat,lng,vibes,type_override,vibe_override,manual_details`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('places');
  return (await res.json()).map((p) => ({
    id: p.google_place_id ?? p.id, lat: p.lat, lng: p.lng, vibes: p.vibe_override ?? p.vibes,
    fixedType: p.type_override, ...(p.manual_details ?? {}),
  }));
}

// Names, addresses, types and photos come from Google when they are shown, and are never saved.
// Each one is asked for once per visit, because Google charges for names. A photo is charged when it loads.
function photoOf([photo] = []) {
  if (!photo) return null;
  const by = photo.authorAttributions[0]; // Google asks to name the photographer next to the photo
  return { src: photo.getURI({ maxWidth: 800 }), by: by?.displayName, link: by?.uri };
}
const details = new Map();
export async function fill(places) {
  const { Place } = await (await google()).importLibrary('places');
  await Promise.all(places.map(async (p) => {
    if (p.name) return;
    if (!details.has(p.id)) {
      const place = new Place({ id: p.id, requestedLanguage: 'he' });
      details.set(p.id, place.fetchFields({ fields: ['displayName', 'formattedAddress', 'types', 'photos'] }).then(() => ({
        name: place.displayName, address: (place.formattedAddress ?? '').replace(/, ישראל$/, ''), type: kind(place.types), photo: photoOf(place.photos),
      })));
    }
    try { Object.assign(p, await details.get(p.id)); } catch { details.delete(p.id); }
    p.type = p.fixedType ?? p.type ?? 'restaurant';
  }));
}

/** Opening hours and the place's own site, only for the few places the helper offers: Google charges more for these. */
const visits = new Map();
export async function visitInfo(places) {
  const { Place } = await (await google()).importLibrary('places');
  await Promise.all(places.map(async (p) => {
    if (!visits.has(p.id)) {
      const place = new Place({ id: p.id, requestedLanguage: 'he' });
      visits.set(p.id, place.fetchFields({ fields: ['regularOpeningHours', 'websiteURI', 'googleMapsURI'] }).then(() => ({
        hours: place.regularOpeningHours?.weekdayDescriptions ?? [], site: place.websiteURI, google: place.googleMapsURI,
      })));
    }
    try { Object.assign(p, await visits.get(p.id)); } catch { visits.delete(p.id); }
  }));
}

let token;
/** near: where she is looking, so that the closest places come first. */
export async function search(text, near) {
  const input = text.trim();
  if (input.length < 2) return [];
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await (await google()).importLibrary('places');
  token ??= new AutocompleteSessionToken();
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input, sessionToken: token, language: 'he', region: 'il', includedRegionCodes: ['il'],
    locationBias: { center: near, radius: 20000 },
  });
  return suggestions
    .map(({ placePrediction: p }) => p && ({
      id: p.placeId, name: p.mainText?.text ?? p.text.text, address: p.secondaryText?.text ?? '', type: kind(p.types),
    }))
    .filter((p) => p?.type);
}

// Google allows five types. Its own '(regions)' group leaves neighbourhoods and streets out.
const AREAS = ['locality', 'sublocality', 'neighborhood', 'route', 'administrative_area_level_2'];
let areaToken;
export async function searchAreas(text) {
  const input = text.trim();
  if (input.length < 2) return [];
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await (await google()).importLibrary('places');
  areaToken ??= new AutocompleteSessionToken();
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input, sessionToken: areaToken, language: 'he', region: 'il', includedRegionCodes: ['il'], includedPrimaryTypes: AREAS,
  });
  return suggestions.filter((s) => s.placePrediction).map(({ placePrediction: p }) => ({
    name: p.mainText?.text ?? p.text.text, address: (p.secondaryText?.text ?? '').replace(/,? ?ישראל$/, ''),
    async bounds() {
      const place = p.toPlace();
      await place.fetchFields({ fields: ['viewport'] });
      areaToken = null;
      return place.viewport.toJSON();
    },
  }));
}

const send = (body) => call('rate', body);
export const join = (details) => call('join', details);
/** The text a friend gets, with the personal link that lets her join. */
export const invitation = (member) =>
  `הוזמנת להצטרף לקהילת Woman Friendly: נשים שמדרגות יחד מקומות בילוי ומשפיעות על תרבות הבילוי.\nhttps://womanfriendly.org/?i=${member.invite_code}`;
/** What she writes goes only to the model that answers. Nothing is kept. */
export const where = (messages, only) => call('where', { messages, only });
export const deleteAccount = () => call('delete-account', { confirm: true });
export async function call(name, body) {
  const token = await accessToken();
  if (!token) throw new Error('login');
  const res = await fetch(`${API}/api/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(answer.error ?? 'server');
  return answer;
}

// The server cannot tell which anonymous answer is hers. Only this device remembers it, for a day.
const ANSWERS = 'wf-answers';
function answers() {
  try {
    const all = Object.entries(JSON.parse(localStorage.getItem(ANSWERS)) ?? {});
    return Object.fromEntries(all.filter(([, a]) => Date.now() - a.at < 24 * 3600000));
  } catch { return {}; }
}
function remember(id, answer) {
  const { [id]: _, ...rest } = answers();
  const all = answer ? { ...rest, [id]: { id: answer, at: Date.now() } } : rest;
  try { localStorage.setItem(ANSWERS, JSON.stringify(all)); } catch { /* private window */ }
}
export function forget() { try { localStorage.removeItem(ANSWERS); } catch { /* private window */ } }
export async function rate(id, color) {
  await send({ action: 'rate', google_place_id: id, color, answer_id: answers()[id]?.id });
  remember(id, null);
  token = null; // a new search is a new Google session
}
export const sendVibes = (id, vibes) => send({ action: 'vibes', google_place_id: id, vibes });
export async function sendReasons(id, color, reasons) {
  remember(id, (await send({ action: 'reasons', google_place_id: id, reasons })).answer_id);
}
export const myRating = async (id) => (await send({ action: 'mine', google_place_id: id })).color;
export async function cancel(id) {
  await send({ action: 'cancel', google_place_id: id, answer_id: answers()[id]?.id });
  remember(id, null);
}
export const help = async () => (await fetch('data/help.json')).json();
