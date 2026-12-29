import { secret } from './secret.js';

const TYPES = ['restaurant', 'cafe', 'bar', 'pub', 'wine_bar', 'coffee_shop', 'night_club'];

/** Checks with Google that this is a restaurant, café or bar in Israel. Returns its location, or null. */
export async function checkPlace(placeId) {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: {
      'X-Goog-Api-Key': secret('GOOGLE_MAPS_SERVER_KEY'),
      'X-Goog-FieldMask': 'location,types,addressComponents',
    },
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`google ${res.status}`);
  const place = await res.json();
  const inIsrael = place.addressComponents?.some(
    (part) => part.types?.includes('country') && part.shortText === 'IL',
  );
  const fits = place.types?.some((type) => TYPES.includes(type) || type.endsWith('_restaurant'));
  return inIsrael && fits && place.location
    ? { lat: place.location.latitude, lng: place.location.longitude }
    : null;
}

/** Where a place is now, its name, and whether it has closed for good. Null when Google no longer knows it. */
export async function lookUp(placeId) {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=he`, {
    headers: { 'X-Goog-Api-Key': secret('GOOGLE_MAPS_SERVER_KEY'), 'X-Goog-FieldMask': 'location,businessStatus,displayName' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`google ${res.status}`);
  const { location, businessStatus, displayName } = await res.json();
  if (!location) return null;
  return { lat: location.latitude, lng: location.longitude, closed: businessStatus === 'CLOSED_PERMANENTLY', name: displayName?.text ?? '' };
}

/** The name of a place for an e-mail. Google's names are never saved. */
export async function nameOf(place) {
  const found = place.google_place_id && await lookUp(place.google_place_id).catch(() => null);
  return found?.name || place.manual_details?.name || 'מקום בלי שם';
}
