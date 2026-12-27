// Loads Google Maps once.
import { MAPS_KEY } from './settings.js';

let loading;
export function google() {
  loading ??= new Promise((resolve, reject) => {
    window.__mapsReady = () => resolve(window.google.maps);
    window.gm_authFailure = () => window.dispatchEvent(new Event('maps-refused'));
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_KEY}&v=weekly&language=he&region=IL&loading=async&callback=__mapsReady`;
    script.onerror = () => { loading = null; script.remove(); reject(new Error('maps')); };
    document.head.append(script);
  });
  return loading;
}
