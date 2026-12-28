// Which part of the map she is looking at. Nothing here is saved or sent to our server.
const KM = 111.32; // one degree of latitude
const across = (lat) => KM * Math.cos((lat * Math.PI) / 180);

/** A square around a point, km from the middle to each side. */
export const around = ({ lat, lng }, km) => ({
  north: lat + km / KM, south: lat - km / KM, east: lng + km / across(lat), west: lng - km / across(lat),
});
/** The square that holds all the places, with a small margin. */
export function holding(places) {
  const lats = places.map((p) => p.lat), lngs = places.map((p) => p.lng);
  return { north: Math.max(...lats) + 0.01, south: Math.min(...lats) - 0.01, east: Math.max(...lngs) + 0.01, west: Math.min(...lngs) - 0.01 };
}
export const middle = (a) => ({ lat: (a.north + a.south) / 2, lng: (a.east + a.west) / 2 });
/** A place without a location is never hidden, because nobody knows where it is. */
export const inside = (p, area) =>
  !area || p.lat == null || (p.lat <= area.north && p.lat >= area.south && p.lng <= area.east && p.lng >= area.west);
export const distance = (a, b) =>
  a.lat == null ? Infinity : Math.hypot((a.lat - b.lat) * KM, (a.lng - b.lng) * across(b.lat));
