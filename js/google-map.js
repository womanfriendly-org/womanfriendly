// The real Google map, in the site's soft colours. Street names stay, other businesses are hidden.
import { WIDE } from './settings.js';
import { google } from './google.js';
import { EMPTY, pinSvg } from './pin.js';

const color = (featureType, elementType, value) => ({ featureType, elementType, stylers: [{ color: value }] });
const hide = (featureType, elementType = 'all') => ({ featureType, elementType, stylers: [{ visibility: 'off' }] });
const STYLE = [
  color('all', 'labels.text.fill', '#6F5860'),
  { featureType: 'all', elementType: 'labels.text.stroke', stylers: [{ color: '#fff8f6' }, { weight: 3 }] },
  color('landscape', 'geometry.fill', '#F8E9E2'),
  color('landscape.man_made', 'geometry.fill', '#F5E3DA'),
  color('road', 'geometry.fill', '#ffffff'),
  color('road', 'geometry.stroke', '#EBDDD0'),
  color('road.highway', 'geometry.fill', '#F6DCE3'),
  color('water', 'geometry.fill', '#CFE3EA'),
  color('water', 'labels.text.fill', '#3f7597'),
  color('poi.park', 'geometry.fill', '#E2E8D8'),
  hide('poi.business'), hide('poi.medical'), hide('poi.school'), hide('poi.government'),
  hide('poi', 'labels.icon'), hide('transit', 'labels.icon'), hide('road', 'labels.icon'),
];

export function createMap(element, onPick, { onMove = () => {}, onDrag = () => {} } = {}) {
  element.innerHTML = '<div class="google-map"></div>';
  let map, Spot, pins = [], pending, known = null, waiting = null, me = null, dot = null, drawn = '', current, chosen;
  const shown = () => element.offsetWidth > 0;

  function problem() {
    element.querySelector('.problem')?.remove();
    element.insertAdjacentHTML('beforeend',
      '<div class="empty problem"><p>המפה לא נטענה כרגע.</p><button class="quiet" type="button">לנסות שוב</button></div>');
    element.querySelector('.problem button').onclick = () => { element.querySelector('.problem').remove(); start(); };
  }
  addEventListener('maps-refused', problem);

  async function start() {
    try {
      const maps = await google();
      const { Map: GoogleMap, OverlayView } = await maps.importLibrary('maps');
      Spot = class extends OverlayView { // an element of ours that stays on its point
        constructor(node, { lat, lng }) { super(); this.node = node; this.at = new maps.LatLng(lat, lng); }
        onAdd() { OverlayView.preventMapHitsFrom(this.node); this.getPanes().overlayMouseTarget.append(this.node); }
        draw() {
          const point = this.getProjection().fromLatLngToDivPixel(this.at);
          this.node.style.left = `${point.x}px`;
          this.node.style.top = `${point.y}px`;
        }
        onRemove() { this.node.remove(); }
      };
      map = new GoogleMap(element.querySelector('.google-map'), {
        center: { lat: 32.0745, lng: 34.7755 }, zoom: 14, minZoom: 7,
        styles: STYLE, disableDefaultUI: true, zoomControl: matchMedia(WIDE).matches,
        gestureHandling: 'greedy', clickableIcons: false, keyboardShortcuts: true,
      });
      map.addListener('idle', () => { if (shown() && !waiting && map.getBounds()) onMove(map.getBounds().toJSON()); });
      map.addListener('dragstart', onDrag);
      if (pending) draw(...pending);
      if (me) putMe();
      new ResizeObserver(fitWaiting).observe(element);
    } catch { problem(); }
  }

  // A hidden map has no size, so it is moved only when it is seen again.
  function fitWaiting() {
    if (!waiting || !map || !shown()) return;
    const area = waiting;
    waiting = null;
    map.fitBounds(area, 0);
  }
  function putMe() {
    dot?.setMap(null);
    const node = document.createElement('span');
    node.className = 'me';
    dot = new Spot(node, me);
    dot.setMap(map);
  }

  function draw(places, all) {
    current = new Map(places.map((p) => [p.id, p]));
    const now = [...current.keys()].join();
    if (now === drawn && known) return;
    drawn = now;
    pins.forEach((pin) => pin.setMap(null));
    pins = places.filter((p) => p.lat != null).map((place) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = known && !known.has(place.id) ? 'pin new' : 'pin';
      node.classList.toggle('on', place.id === chosen);
      node.dataset.id = place.id;
      node.setAttribute('aria-label', place.name ?? 'מקום מומלץ');
      node.innerHTML = pinSvg;
      node.onclick = () => onPick(current.get(place.id));
      const pin = new Spot(node, place);
      pin.setMap(map);
      return pin;
    });
    known = new Set(all.map((p) => p.id));
  }

  start();
  return {
    fit(area) { waiting = area; fitWaiting(); },
    /** Marks one pin and brings it to the middle. Nothing: no pin is marked. */
    pick(place) {
      chosen = place?.id;
      pins.forEach(({ node }) => node.classList.toggle('on', node.dataset.id === chosen));
      if (place) map?.panTo({ lat: place.lat, lng: place.lng });
    },
    me(point) { me = point; if (map) putMe(); },
    show(places, all) {
      element.querySelector('.hint')?.remove();
      if (!all.length) element.insertAdjacentHTML('beforeend', `<p class="empty hint">${EMPTY}</p>`);
      if (map) draw(places, all); else pending = [places, all];
    },
  };
}
