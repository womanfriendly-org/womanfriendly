// A drawn map for the sample data. On the live site Google Maps takes its place.
import { EMPTY, pinSvg } from './pin.js';

const BOX = { north: 32.098, south: 32.050, west: 34.7570, east: 34.7960 };
const W = 1000, H = 1300;
const x = (lng) => ((lng - BOX.west) / (BOX.east - BOX.west)) * W;
const y = (lat) => ((BOX.north - lat) / (BOX.north - BOX.south)) * H;

function drawing() {
  let streets = '';
  for (let i = 0; i < 14; i++) {
    const left = 330 + i * 62, wide = i % 4 === 1;
    streets += `<path d="M${left} -20C${left - 40} 400 ${left - 90} 800 ${left - 190} 1320" stroke-width="${wide ? 13 : 5}"/>`;
  }
  for (let i = 0; i < 17; i++) {
    const top = -40 + i * 86, wide = i % 5 === 2;
    streets += `<path d="M150 ${top + 40}C450 ${top + 10} 700 ${top + 5} 1020 ${top - 40}" stroke-width="${wide ? 13 : 5}"/>`;
  }
  const name = (text, left, top, turn) =>
    `<text transform="translate(${left} ${top}) rotate(${turn})" text-anchor="middle" fill="#8d6670" stroke="#F8E9E2" stroke-width="6" paint-order="stroke" font-size="21" font-weight="600" font-family="Heebo, sans-serif">${text}</text>`;
  const labels = [
    name('בן יהודה', 352, 415, -82), name('דיזנגוף', 598, 415, -82), name('אבן גבירול', 846, 415, -82),
    name('ארלוזורוב', 480, 153, -4), name('פרישמן', 470, 583, -4), name('אלנבי', 470, 1013, -4),
  ].join('');
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" preserveAspectRatio="none">
    <rect width="${W}" height="${H}" fill="#F8E9E2"/>
    <g fill="#E2E8D8"><path d="M560 -10h460v70c-170 40-300 10-460 30z"/><rect x="600" y="430" width="105" height="76" rx="12"/><rect x="405" y="905" width="92" height="66" rx="12"/><rect x="800" y="770" width="120" height="100" rx="14"/></g>
    <g fill="none" stroke="#fff">${streets}</g>
    <path d="M-10 -10H290C270 380 210 820 70 1310H-10z" fill="#fdeadb"/>
    <path d="M-10 -10H262C242 380 182 820 42 1310H-10z" fill="#CFE3EA"/>
    <path d="M1010 95C860 130 720 60 540 110 430 140 350 120 262 128" fill="none" stroke="#CFE3EA" stroke-width="20"/>
    <text x="110" y="560" fill="#3f7597" font-size="26" text-anchor="middle" font-family="Heebo, sans-serif">הים התיכון</text>
    ${labels}
  </svg>`;
}

export function createMap(element, onPick, { onMove = () => {}, onDrag = () => {} } = {}) {
  element.innerHTML = `<div class="map-scroll" tabindex="-1"><div class="map-world">${drawing()}<div class="pins"></div></div></div>
    <p class="map-note">מפה ומקומות לדוגמה</p>`;
  const scroll = element.querySelector('.map-scroll');
  const pins = element.querySelector('.pins');
  let known = null, chosen;

  const lat = (top) => BOX.north - (top / scroll.scrollHeight) * (BOX.north - BOX.south);
  const lng = (left) => BOX.west + (left / scroll.scrollWidth) * (BOX.east - BOX.west);
  let settle;
  const moved = () => { clearTimeout(settle); settle = setTimeout(() => element.offsetWidth && onMove({
    north: lat(scroll.scrollTop), south: lat(scroll.scrollTop + scroll.clientHeight),
    west: lng(scroll.scrollLeft), east: lng(scroll.scrollLeft + scroll.clientWidth),
  }), 150); };
  scroll.addEventListener('scroll', moved);

  const goTo = (place, smooth) => scroll.scrollTo({
    left: (x(place.lng) / W) * scroll.scrollWidth - scroll.clientWidth / 2,
    top: (y(place.lat) / H) * scroll.scrollHeight - scroll.clientHeight / 2 - 20,
    behavior: smooth ? 'smooth' : 'auto',
  });

  // Mouse drag on a computer. On a phone the finger scrolls by itself.
  let from = null;
  scroll.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && !e.target.closest('.pin'))
      { from = { x: e.clientX + scroll.scrollLeft, y: e.clientY + scroll.scrollTop }; onDrag(); }
  });
  addEventListener('pointermove', (e) => from && scroll.scrollTo(from.x - e.clientX, from.y - e.clientY));
  addEventListener('pointerup', () => { from = null; });

  return {
    fit: (a) => { goTo({ lat: (a.north + a.south) / 2, lng: (a.east + a.west) / 2 }); moved(); },
    pick(place) {
      chosen = place?.id;
      pins.querySelectorAll('.pin').forEach((pin) => pin.classList.toggle('on', pin.dataset.id === chosen));
      if (place) goTo(place, true);
    },
    me(point) {
      element.querySelector('.me')?.remove();
      pins.insertAdjacentHTML('afterend', `<span class="me" style="left:${(x(point.lng) / W) * 100}%;top:${(y(point.lat) / H) * 100}%"></span>`);
    },
    show(places, total) {
      pins.innerHTML = '';
      element.querySelector('.empty')?.remove();
      for (const place of places) {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = known && !known.has(place.id) ? 'pin new' : 'pin';
        pin.classList.toggle('on', place.id === chosen);
        pin.dataset.id = place.id;
        pin.style.left = `${(x(place.lng) / W) * 100}%`;
        pin.style.top = `${(y(place.lat) / H) * 100}%`;
        pin.setAttribute('aria-label', place.name);
        pin.innerHTML = pinSvg;
        pin.onclick = () => onPick(place);
        pins.append(pin);
      }
      known = new Set(total.map((p) => p.id));
      if (!total.length) element.insertAdjacentHTML('beforeend',
        `<p class="empty">${EMPTY}</p>`);
    },
  };
}
