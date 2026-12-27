// The real Google map, in the site's soft colours. Street names stay, other businesses are hidden.
import { google } from './google.js';
import { EMPTY, pinSvg } from './pin.js';

const color = (featureType, elementType, value) => ({ featureType, elementType, stylers: [{ color: value }] });
const hide = (featureType, elementType = 'all') => ({ featureType, elementType, stylers: [{ visibility: 'off' }] });
const STYLE = [
  color('all', 'labels.text.fill', '#7a5560'),
  { featureType: 'all', elementType: 'labels.text.stroke', stylers: [{ color: '#fff8f6' }, { weight: 3 }] },
  color('landscape', 'geometry.fill', '#fbece8'),
  color('landscape.man_made', 'geometry.fill', '#f9e6e1'),
  color('road', 'geometry.fill', '#ffffff'),
  color('road', 'geometry.stroke', '#f3dcd8'),
  color('road.highway', 'geometry.fill', '#fbdfe5'),
  color('water', 'geometry.fill', '#b9d7ec'),
  color('water', 'labels.text.fill', '#3f7597'),
  color('poi.park', 'geometry.fill', '#e3e8c4'),
  hide('poi.business'), hide('poi.medical'), hide('poi.school'), hide('poi.government'),
  hide('poi', 'labels.icon'), hide('transit', 'labels.icon'), hide('road', 'labels.icon'),
];

export function createMap(element, onPick) {
  element.innerHTML = '<div class="google-map"></div>';
  let map, Pin, pins = [], pending, known = null, centre;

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
      Pin = class extends OverlayView {
        constructor(place, isNew) { super(); this.place = place; this.isNew = isNew; }
        onAdd() {
          const pin = document.createElement('button');
          pin.type = 'button';
          pin.className = this.isNew ? 'pin new' : 'pin';
          pin.setAttribute('aria-label', this.place.name ?? 'מקום מומלץ');
          pin.innerHTML = pinSvg;
          OverlayView.preventMapHitsFrom(pin);
          pin.onclick = () => onPick(this.place);
          this.pin = pin;
          this.getPanes().overlayMouseTarget.append(pin);
        }
        draw() {
          const point = this.getProjection().fromLatLngToDivPixel(new maps.LatLng(this.place.lat, this.place.lng));
          this.pin.style.left = `${point.x}px`;
          this.pin.style.top = `${point.y}px`;
        }
        onRemove() { this.pin.remove(); }
      };
      map = new GoogleMap(element.querySelector('.google-map'), {
        center: centre ?? { lat: 32.0745, lng: 34.7755 }, zoom: 14, minZoom: 7,
        styles: STYLE, disableDefaultUI: true, zoomControl: matchMedia('(min-width: 860px)').matches,
        gestureHandling: 'greedy', clickableIcons: false, keyboardShortcuts: true,
      });
      if (pending) draw(...pending);
    } catch { problem(); }
  }

  function draw(places, all) {
    pins.forEach((pin) => pin.setMap(null));
    pins = places.filter((p) => p.lat != null).map((place) => {
      const pin = new Pin(place, known && !known.has(place.id));
      pin.setMap(map);
      return pin;
    });
    known = new Set(all.map((p) => p.id));
  }

  start();
  return {
    goTo(place, smooth) {
      if (place.lat == null) return;
      centre = { lat: place.lat, lng: place.lng };
      if (map) smooth ? map.panTo(centre) : map.setCenter(centre);
    },
    show(places, all) {
      element.querySelector('.hint')?.remove();
      if (!places.length) element.insertAdjacentHTML('beforeend', `<p class="empty hint">${EMPTY}</p>`);
      if (map) draw(places, all); else pending = [places, all];
    },
  };
}
