import { about } from './about.js';
import { around, distance, holding, inside, middle } from './area.js';
import { enterCode, phone, profile, restore, returning, sendCode, signIn, signOut } from './auth.js';
import { googleIcon, icon } from './icons.js';
import { israeliMobile } from './phone.js';
import { EMPTY } from './pin.js';
import { LIVE, WHERE, WIDE } from './settings.js';
import { createSos } from './sos.js';
import { createWhere } from './where.js';
import { COLORS, REASONS, TYPES, VIBES, safe } from './words.js';

const data = await import(LIVE ? './live-data.js' : './demo-data.js');
const { createMap } = await import(LIVE ? './google-map.js' : './map.js');

const LEGAL = 'הדירוגים מבוססים על חוויות אישיות של משתמשות, ואינם מהווים התחייבות להתנהלות המקום או ערובה לביטחון ולנוחות בביקור עתידי. Woman Friendly אינה אחראית להתנהלות המקומות המדורגים או לחוויות המתרחשות בהם.';

const $ = (selector, root = document) => root.querySelector(selector);
const main = $('#main'), sheet = $('#sheet');
let places = [], filter = 'all', canRate = true, member = null;
let picked = null; // the place whose card is open on the map
let area = null, me = null, justRated = null; // area: the part of the map she sees. me: known only after she asks for it

/* ---------- welcome and join ---------- */
const INVITE = 'wf-invite';
/** The code from a friend's link. Kept on the device, because Google's page comes in between. */
const invite = {
  get code() { try { return localStorage.getItem(INVITE); } catch { return null; } },
  keep(code) { try { code ? localStorage.setItem(INVITE, code) : localStorage.removeItem(INVITE); } catch { /* private window */ } },
};
{
  const code = new URLSearchParams(location.search).get('i');
  if (code) { invite.keep(code); history.replaceState(null, '', location.pathname + location.hash); }
}
const pages = ['welcome', 'join', 'app'];
function go(page) {
  for (const id of pages) $(`#${id}`).hidden = id !== page;
  document.body.dataset.page = page;
  scrollTo(0, 0);
  if (page !== 'app') return;
  setArea(around({ lat: 32.0745, lng: 34.7755 }, 2.5));
  // She has allowed it before, so the map opens where she is. Otherwise the phone would ask her out of the blue.
  if (LIVE) navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') locate(); }, () => {});
}
$('[data-join=google]').innerHTML = `הצטרפי עם Google${googleIcon}`;
$('[data-join=phone]').innerHTML = `הצטרפי עם טלפון${icon('phone')}`;
for (const button of document.querySelectorAll('[data-join]')) {
  button.onclick = () => {
    if (!LIVE) return joinForm();
    if (!invite.code) return notOpen();
    if (button.dataset.join === 'google') signIn().catch(signInFailed);
    else phonePage({ join: true });
  };
}
$('#welcome-about').onclick = () => aboutPage();
$('#login').onclick = LIVE ? loginPage : () => go('app');

function notOpen() {
  open(`<div class="center"><h2 id="sheet-title">עוד רגע נפתחות</h2><p class="sub">כרגע מצטרפות רק דרך קישור הזמנה אישי. אנחנו בונות את הקהילה בהדרגה.</p></div>
    <button class="primary" type="button" id="home">סגירה</button>`, { full: false });
  $('#home').onclick = () => sheet.close();
}

function loginPage() {
  open(`<h2 id="sheet-title">כניסה</h2>
    <button class="primary" type="button" id="with-google">כניסה עם Google${googleIcon}</button>
    <button class="secondary" type="button" id="with-phone">כניסה עם טלפון${icon('phone')}</button>`, { full: false });
  $('#with-google').onclick = () => signIn().catch(signInFailed);
  $('#with-phone').onclick = () => phonePage({ back: loginPage });
}

/** link: she is already in, and adds a phone to her account. */
function phonePage({ link = false, join = false, back, typed = '' }) {
  open(`<form class="code" novalidate><div><h2 id="sheet-title">${join ? 'אימות טלפון' : link ? 'חיבור טלפון לחשבון' : 'כניסה עם טלפון'}</h2>
      <p class="sub">${join ? 'כך כל חשבון שייך לאדם אחד.' : link ? 'אחרי החיבור אפשר להיכנס גם עם הטלפון.' : ''} נשלח לך קוד ב-SMS.</p></div>
    <div class="field"><label for="phone">מספר טלפון</label><div class="box"><input id="phone" type="tel" dir="ltr" autocomplete="tel" placeholder="050-1234567" value="${safe(typed)}">${icon('phone')}</div>
      <p class="error" role="alert" id="problem" hidden></p></div>
    <button class="primary" type="submit">שליחת קוד</button></form>`, { full: false, back });
  const input = $('#phone');
  input.focus();
  submit(async () => {
    const number = israeliMobile(input.value);
    if (!number) return 'צריך מספר נייד ישראלי, למשל 050-1234567';
    try { await sendCode(number, { link, invite: join ? invite.code : undefined }); } catch (error) {
      if (error.status === 429) return 'כבר נשלח קוד. אפשר לבקש קוד חדש בעוד דקה.';
      if (link && error.status === 422) return 'המספר הזה כבר מחובר לחשבון אחר.';
      if (link || join || !error.refused) return 'הקוד לא נשלח. אפשר לנסות שוב.';
      // A number that is not a member's gets the same next page, so that nobody can find out who is a member.
    }
    codePage({ link, join, number, again: () => phonePage({ link, join, back, typed: input.value }) });
  });
}
function codePage({ link, join, number, again }) {
  open(`<form class="code" novalidate><div><h2 id="sheet-title">מה הקוד?</h2>
      <p class="sub">${link || join ? 'שלחנו קוד ב-SMS למספר' : 'אם המספר מחובר לחשבון, קוד ב-SMS בדרך אל'} <bdi dir="ltr">0${number.slice(4, 6)}-${number.slice(6)}</bdi></p></div>
    <div class="field"><label for="code">קוד בן 6 ספרות</label><div class="box"><input id="code" dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="6">${icon('lock')}</div>
      <p class="error" role="alert" id="problem" hidden></p></div>
    <button class="primary" type="submit">${join ? 'המשך' : link ? 'חיבור הטלפון' : 'כניסה'}</button></form>`, { full: false, back: again });
  const input = $('#code');
  input.focus();
  submit(async () => {
    if (!/^\d{6}$/.test(input.value.trim())) return 'צריך להקליד את 6 הספרות';
    try { await enterCode(number, input.value.trim(), { link }); } catch (error) {
      return error.refused ? 'הקוד לא נכון, או שהזמן שלו עבר.' : 'משהו השתבש אצלנו. אפשר לנסות שוב.';
    }
    if (!link) return location.reload(); // opens as any visit: a member sees the map, a new woman the form
    if (join) { sheet.close(); return joinForm(); }
    open(`<div class="center"><h2 id="sheet-title">הטלפון מחובר</h2><p class="sub">מעכשיו אפשר להיכנס גם איתו.</p></div>
      <button class="primary" type="button" id="home">סגירה</button>`, { full: false });
    $('#home').onclick = () => sheet.close();
  });
}
/** Runs the form in the sheet. The text that comes back, if any, is what went wrong. */
function submit(run) {
  const form = $('form', sheet), button = $('[type=submit]', form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    button.disabled = true;
    const problem = await run();
    if (!form.isConnected || typeof problem !== 'string') return;
    button.disabled = false;
    $('#problem', form).textContent = problem;
    $('#problem', form).hidden = false;
  };
}

function signInFailed() {
  open(`<div class="center"><h2 id="sheet-title">הכניסה לא הצליחה</h2><p class="sub">אפשר לנסות שוב.</p></div>
    <button class="primary" type="button" id="home">סגירה</button>`, { full: false });
  $('#home').onclick = () => sheet.close();
}

function joinForm() {
  const known = profile();
  const field = (id, label, note, look, attributes) => `<div class="field"><label for="${id}">${label}${note ? ` <small>(${note})</small>` : ''}</label>
    <div class="box"><input id="${id}" name="${id}" ${attributes}>${icon(look)}</div></div>`;
  $('#join').innerHTML = `<form novalidate>
    <div class="join-top"><img class="logo" src="images/logo.png" alt=""><h1 id="join-title">הצטרפות לקהילה</h1></div>
    ${field('name', 'שם', '', 'person', `type="text" autocomplete="name" maxlength="80" required placeholder="השם שלך" value="${safe(known.name)}"`)}
    <fieldset class="field"><legend>מגדר</legend><div class="options">
      ${[['female', 'אישה'], ['male', 'גבר'], ['other', 'אחר']].map(([id, name]) => `<label><input type="radio" name="gender" value="${id}" required><span>${name}</span></label>`).join('')}</div></fieldset>
    ${field('email', 'מייל', '', 'mail', `type="email" dir="ltr" autocomplete="email" maxlength="254" required placeholder="name@example.com" value="${safe(known.email)}"`)}
    ${field('social', 'קישור לרשת חברתית', 'לא חובה', 'link', 'type="text" dir="ltr" inputmode="url" maxlength="300" placeholder="instagram.com/..."')}
    <div>
      <div class="field"><label class="check" style="font-weight:400;margin:0"><input type="checkbox" name="terms" required><span>קראתי ואני מסכימ/ה <a href="terms.html" target="_blank">לתקנון</a></span></label></div>
      <label class="check"><input type="checkbox" name="updates">אשמח לקבל עדכונים במייל</label>
    </div>
    <p class="error" role="alert" id="join-problem" hidden></p>
    <div><button class="primary" type="submit">הצטרפות</button><button class="quiet" type="button" id="join-back">חזרה</button></div>
  </form>`;
  go('join');
  $('#join .check a').onclick = (e) => { e.preventDefault(); termsPage(); }; // over the form, so what she wrote stays
  $('#join-back').onclick = async () => { if (LIVE) await signOut(); go('welcome'); };
  const form = $('#join form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    form.querySelectorAll('.field .error').forEach((p) => p.remove());
    const problems = { name: 'צריך למלא שם', gender: 'צריך לבחור אפשרות אחת', email: 'צריך למלא מייל תקין', terms: 'כדי להצטרף צריך לאשר את התקנון' };
    let first;
    for (const [name, message] of Object.entries(problems)) {
      const input = form.elements[name];
      const one = input.length ? input[0] : input;
      if (one.checkValidity() && (name !== 'name' || one.value.trim())) continue;
      one.closest('.field').insertAdjacentHTML('beforeend', `<p class="error" role="alert">${message}</p>`);
      first ??= one;
    }
    if (first) return first.focus();
    const { name, gender, email, social, updates } = form.elements;
    const button = $('[type=submit]', form);
    button.disabled = true;
    try {
      await data.join({ invite: invite.code, name: name.value, gender: gender.value, email: email.value, social: social.value, updates: updates.checked, terms: true });
    } catch (error) {
      button.disabled = false;
      $('#join-problem').textContent = {
        full: 'הניסיון התמלא. נשמח לצרף אותך בהמשך.', invite: 'קישור ההזמנה לא תקין. אפשר לבקש קישור חדש מהחברה שהזמינה.',
        email: problems.email, name: problems.name,
      }[error.message] ?? 'ההצטרפות לא הצליחה. אפשר לנסות שוב.';
      $('#join-problem').hidden = false;
      return;
    }
    if (LIVE) { invite.keep(null); location.reload(); return; }
    mayRate(gender.value !== 'male');
    go('app');
    sos.welcome();
  };
}

/* ---------- home: map and list ---------- */
$('#menu').innerHTML = icon('menu');
$('#rate-button').innerHTML = `${icon('plus')}דרגי מקום`;
/** A man sees the map and does not rate. Without a word about it, the site looks broken to him. */
function mayRate(may) {
  canRate = may;
  $('#rate-button').hidden = !may;
  $('.view-only')?.remove();
  if (!may) $('#actions').insertAdjacentHTML('beforeend', '<p class="view-only">כאן רק נשים מדרגות. את המפה אפשר לראות בלי הגבלה.</p>');
}
$('[data-tab=map]').innerHTML = `${icon('map')}מפה`;
$('[data-tab=list]').innerHTML = `${icon('list')}רשימה`;
$('#how-link').innerHTML = `${icon('green')}<span>רק מקומות שנשים המליצו עליהם. <u>איך זה עובד?</u></span>`;
$('#how-link').onclick = () => aboutPage({ how: true });
const map = createMap($('#map'), pick, {
  onMove: (bounds) => { area = bounds; showHome(); },
  onDrag: () => { $('#area-input').value = ''; },
});
$('#map').insertAdjacentHTML('beforeend', '<button class="elsewhere" type="button" data-everywhere hidden>אין כאן עדיין מקומות. להראות את כולם</button>');

/* ---------- where: her location, or an area by name ---------- */
$('#area').innerHTML = `<label class="box">${icon('search')}<input id="area-input" type="search" autocomplete="off" placeholder="עיר, שכונה או רחוב" aria-label="חיפוש עיר, שכונה או רחוב"></label>
  <button class="here" type="button" id="here" aria-label="המיקום שלי">${icon('here')}</button>
  <div class="area-results" id="area-results" aria-live="polite" hidden></div>`;
function setArea(bounds) {
  area = bounds;
  map.fit(bounds);
  showHome();
}
function areaResults(html) {
  $('#area-results').innerHTML = html;
  $('#area-results').hidden = !html;
}
function locate() {
  const button = $('#here');
  button.disabled = true;
  const done = (message) => { button.disabled = false; areaResults(message ? `<p>${message}</p>` : ''); };
  const failed = () => done('לא קיבלנו את המיקום שלך. אפשר לאשר אותו בהגדרות הטלפון, או לחפש עיר, שכונה או רחוב.');
  if (!navigator.geolocation) return failed();
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    me = { lat: coords.latitude, lng: coords.longitude };
    $('#area-input').value = '';
    map.me(me);
    setArea(around(me, 1.2));
    done();
  }, failed, { timeout: 10000, maximumAge: 60000 });
}
$('#here').onclick = locate;
{
  const input = $('#area-input');
  let wait, found = [];
  const find = async () => {
    const asked = input.value;
    const areas = await data.searchAreas(asked).catch(() => null);
    if (asked !== input.value) return;
    found = areas ?? [];
    if (!asked.trim()) return areaResults('');
    areaResults(found.length
      ? found.map((a, i) => `<button type="button" data-area="${i}"><b>${safe(a.name)}</b><small>${safe(a.address)}</small></button>`).join('')
      : `<p>${areas ? 'לא מצאנו עיר, שכונה או רחוב בשם הזה.' : 'החיפוש לא זמין כרגע.'}</p>`);
  };
  const choose = async (choice) => {
    input.value = choice.name;
    input.blur();
    areaResults('');
    try { setArea(await choice.bounds()); } catch { areaResults('<p>החיפוש לא זמין כרגע.</p>'); }
  };
  input.oninput = () => { clearTimeout(wait); wait = setTimeout(find, LIVE ? 250 : 0); };
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && found[0]) choose(found[0]);
    if (e.key === 'Escape') areaResults('');
  };
  $('#area-results').onclick = (e) => {
    const button = e.target.closest('[data-area]');
    if (button) choose(found[button.dataset.area]);
  };
  document.addEventListener('click', (e) => { if (!e.target.closest('#area')) areaResults(''); });
}
main.addEventListener('click', (e) => { if (e.target.closest('[data-everywhere]')) setArea(holding(places.filter((p) => p.lat != null))); });

const PAGE = 10; // Google charges for every name and photo
let turn = 0, drawnList, most = PAGE;
async function showHome() {
  const mine = ++turn; // the map moves faster than names arrive, and only the last call may draw
  $('#filters').innerHTML = Object.entries(TYPES)
    .map(([id, name]) => `<button type="button" data-type="${id}" aria-pressed="${filter === id}">${icon(id)}${name}</button>`)
    .join('');
  const listShown = main.dataset.view === 'list' || matchMedia(WIDE).matches;
  const near = places.filter((p) => inside(p, area));
  const from = me && inside(me, area) ? me : area && middle(area);
  if (from) near.sort((a, b) => distance(a, from) - distance(b, from));
  // Only what she sees. The type is known only from Google, so choosing one asks about all the places in the area.
  if (filter !== 'all') await data.fill(near).catch(() => {});
  else if (listShown) await data.fill(near.slice(0, most)).catch(() => {});
  if (mine !== turn) return;
  const fits = (p) => filter === 'all' || p.type === filter;
  map.show(places.filter(fits), places);
  if (picked && !fits(picked)) pick(null);
  const shown = near.filter(fits);
  const elsewhere = !shown.length && places.some((p) => p.lat != null);
  $('.elsewhere').hidden = !elsewhere;
  $('#list-title').textContent = shown.length === 1 ? 'מקום אחד מומלץ באזור הזה' : `${shown.length} מקומות מומלצים באזור הזה`;
  const html = shown.length
    ? shown.slice(0, most).map((p) => `<li class="card"><button type="button" data-id="${p.id}">${photo(p)}<span class="info"><span><b>${nameOf(p)}</b><small>${where(p)}</small></span><span class="good-tag">${icon('green')}מומלץ</span></span></button>${credit(p)}</li>`).join('')
      + (shown.length > most ? '<li><button class="secondary" type="button" data-more>להציג עוד מקומות</button></li>' : '')
    : `<li class="empty">${elsewhere ? 'אין כאן עדיין מקומות מומלצים. אפשר לחפש אזור אחר.<button class="quiet" type="button" data-everywhere>להראות את כל המקומות</button>' : EMPTY}</li>`;
  if (drawnList !== html) $('#places').innerHTML = html; // the same photos are not asked for again
  drawnList = html;
}
const row = (p) =>
  `<span class="badge">${icon(p.type)}</span><span><b>${nameOf(p)}</b><small>${where(p)}</small></span>`;
// Google may not answer, or not all of it. The place is still recommended.
const nameOf = (p) => safe(p.name ?? 'מקום מומלץ');
const where = (p) => [TYPES[p.type], safe(p.address ?? '')].filter(Boolean).join(' · ');
/** Loaded only when it is about to be seen, because every photo costs. Without one, a drawing of the type. */
const photo = (p) => `<span class="picture">${icon(p.type ?? 'pin')}${p.photo ? `<img src="${safe(p.photo.src)}" alt="" loading="lazy">` : ''}</span>`;
const credit = (p) => (p.photo?.by ? `<a class="credit" href="${safe(p.photo.link ?? '#')}" target="_blank" rel="noopener">צילום: <bdi>${safe(p.photo.by)}</bdi></a>` : '');
document.addEventListener('error', (e) => { if (e.target.matches?.('.picture img')) e.target.remove(); }, true);

/* ---------- the card on the map ---------- */
async function pick(p) {
  $('.map-card')?.remove();
  main.classList.toggle('picked', Boolean(p));
  picked = p;
  map.pick(p);
  if (!p) return;
  await data.fill([p]).catch(() => {});
  if (picked !== p) return;
  $('.map-card')?.remove();
  $('#map').insertAdjacentHTML('beforeend', `<div class="map-card" role="group" aria-label="${nameOf(p)}" tabindex="-1">
    <div class="card-top">${photo(p)}<div><b>${nameOf(p)}</b><small>${where(p)}</small><span class="good-tag">${icon('green')}מומלץ</span></div>
    <button class="round" type="button" data-unpick aria-label="סגירה">${icon('close')}</button></div>
    <button class="primary" type="button" data-details>לפרטי המקום</button>${credit(p)}</div>`);
  $('[data-details]').onclick = () => placePage(p);
  $('[data-unpick]').onclick = () => { pick(null); $(`#map .pin[data-id="${CSS.escape(p.id)}"]`)?.focus(); };
  $('.map-card').focus({ preventScroll: true });
}

async function refresh() {
  places = await data.greenPlaces();
  if (picked) pick(places.find((p) => p.id === picked.id && p.id !== justRated) ?? null);
  const rated = justRated && places.find((p) => p.id === justRated && p.lat != null);
  justRated = null;
  if (rated) setArea(around(rated, 0.8)); // she sees the place she has just added
  else showHome();
}
$('#filters').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const { type } = button.dataset;
  filter = filter === type ? 'all' : type; // a second tap shows everything again
  showHome();
  $(`[data-type=${type}]`).focus();
};
$('#places').onclick = (e) => {
  if (e.target.closest('[data-more]')) { most += PAGE; showHome(); return; }
  const button = e.target.closest('[data-id]');
  if (button) placePage(places.find((p) => p.id === button.dataset.id));
};
$('.tabs').onclick = (e) => {
  const tab = e.target.closest('button')?.dataset.tab;
  if (!tab) return;
  main.dataset.view = tab;
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', b.dataset.tab === tab);
  showHome();
};
matchMedia(WIDE).addEventListener('change', () => { if (document.body.dataset.page === 'app') showHome(); }); // the phone was turned
$('#rate-button').onclick = () => choosePlace();

/* ---------- sheet ---------- */
function open(html, { back, full = true } = {}) {
  sheet.className = full ? 'full' : '';
  sheet.innerHTML = `<div class="sheet waves"><div class="bar">
      ${back ? `<button class="round" type="button" data-back aria-label="חזרה">${icon('back')}</button>` : '<span class="round"></span>'}
      ${full ? '<img class="logo" src="images/logo.png" alt="">' : ''}
      <button class="round" type="button" data-close aria-label="סגירה">${icon('close')}</button></div>${html}</div>`;
  $('[data-close]', sheet).onclick = () => sheet.close();
  if (back) $('[data-back]', sheet).onclick = back;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  const title = $('#sheet-title', sheet);
  title.tabIndex = -1;
  title.focus();
}
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', refresh);

const sos = createSos(open, () => sheet.close());
const helper = createWhere({ open, data, legal: LEGAL, all: () => places, show: (p) => `${photo(p)}<span><b>${nameOf(p)}</b><small>${where(p)}</small></span>`, visit: (p, back) => placePage(p, back), help: async () => contactList(await data.help()) });
$('#where-button').hidden = !WHERE;
$('#where-button').innerHTML = `${icon('answers')}לאן לצאת?`;
$('#where-button').onclick = () => helper.page();

$('#menu').onclick = openMenu;
function openMenu() {
  open(`<h2 id="sheet-title">תפריט</h2><div class="menu">
    ${member?.is_admin ? '<a href="admin.html">ניהול</a>' : ''}
    ${canInvite() ? `<button type="button" id="menu-invite">הזמיני חברה${icon('share')}</button>` : ''}
    <button type="button" id="menu-sos">איך מגדירים SOS בטלפון</button>
    ${member && !phone() ? `<button type="button" id="menu-phone">חיבור טלפון לחשבון${icon('phone')}</button>` : ''}
    <button type="button" id="menu-how">איך זה עובד?</button>
    <button type="button" id="menu-about">קראי עלינו</button>
    <button type="button" id="menu-terms">תקנון ופרטיות</button>
    ${member || !LIVE ? '<button type="button" id="menu-delete">מחיקת חשבון</button>' : ''}
    ${member ? '<button type="button" id="menu-out">יציאה</button>' : '<button type="button" id="menu-start">חזרה למסך הפתיחה</button>'}</div>`, { full: false });
  $('#menu-how').onclick = () => aboutPage({ how: true });
  $('#menu-about').onclick = () => aboutPage();
  $('#menu-terms').onclick = () => termsPage(openMenu);
  $('#menu-sos').onclick = () => sos.phones(openMenu);
  if ($('#menu-phone')) $('#menu-phone').onclick = () => phonePage({ link: true });
  if ($('#menu-delete')) $('#menu-delete').onclick = deletePage;
  if (canInvite()) $('#menu-invite').onclick = share;
  if (member) $('#menu-out').onclick = async () => { member = null; data.forget(); helper.forget(); await signOut(); sheet.close(); go('welcome'); };
  else $('#menu-start').onclick = () => { sheet.close(); go('welcome'); };
}
function deletePage() {
  open(`<h2 id="sheet-title">למחוק את החשבון?</h2>
    <p>השם, המייל ושאר הפרטים שלך יימחקו, ואי אפשר לשחזר אותם.</p>
    <p>הדירוגים שנתת יישארו.</p>
    <p class="error" role="alert" id="problem" hidden>המחיקה לא הצליחה. אפשר לנסות שוב.</p>
    <div><button class="primary" type="button" id="keep">להשאיר את החשבון</button>
    <button class="quiet" type="button" id="delete">כן, למחוק את החשבון</button></div>`, { full: false });
  $('#keep').onclick = () => sheet.close();
  $('#delete').onclick = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    $('#problem').hidden = true;
    try { await data.deleteAccount(); } catch { button.disabled = false; $('#problem').hidden = false; return; }
    member = null;
    data.forget();
    await signOut();
    go('welcome');
    open(`<div class="center"><h2 id="sheet-title">החשבון נמחק</h2><p class="sub">תודה שהיית חלק מהקהילה.</p></div>
      <button class="primary" type="button" id="home">סגירה</button>`, { full: false });
    $('#home').onclick = () => sheet.close();
  };
}
/** The text of terms.html, inside the site. The page itself stays for whoever has its address. */
async function termsPage(back) {
  open('<h2 id="sheet-title">תקנון ופרטיות</h2><div class="terms" id="terms" role="status">רגע...</div>', { back });
  const box = $('#terms');
  try {
    const res = await fetch('terms.html');
    if (!res.ok) throw new Error('terms');
    const text = new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('main');
    text.querySelector('.logo')?.closest('a').remove();
    text.querySelector('h1')?.remove();
    box.innerHTML = text.innerHTML;
  } catch { box.innerHTML = '<p>התקנון לא נטען. <a href="terms.html" target="_blank">לפתיחה בעמוד נפרד</a></p>'; }
  box.removeAttribute('role');
}
function aboutPage({ how = false } = {}) {
  open(`${about(COLORS)}<button class="primary" type="button" id="home">${document.body.dataset.page === 'app' ? 'למקומות' : 'חזרה'}</button>`);
  $('#home').onclick = () => sheet.close();
  if (how) { $('#how').scrollIntoView(); $('#how').focus({ preventScroll: true }); }
}
const canInvite = () => !LIVE || Boolean(member?.is_admin); // for now only the admin invites
async function share(e) {
  const text = data.invitation(member);
  const button = e.currentTarget;
  try {
    await navigator.share({ text });
  } catch (error) {
    if (error.name === 'AbortError') return; // she closed the share window
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'ההזמנה הועתקה';
    } catch { // this browser can neither share nor copy, so the address itself is shown
      if (button.nextElementSibling?.id === 'invite-link') return;
      button.insertAdjacentHTML('afterend', '<p class="sub center" id="invite-link" role="status">אפשר לסמן ולהעתיק:<br><b></b></p>');
      $('#invite-link b').textContent = text;
    }
  }
}

async function placePage(p, back) {
  await data.fill([p]).catch(() => {});
  const text = encodeURIComponent([p.name, p.address].filter(Boolean).join(', '));
  const google = `https://www.google.com/maps/search/?api=1&query=${text}${LIVE ? `&query_place_id=${encodeURIComponent(p.id)}` : ''}`;
  const waze = `https://waze.com/ul?${p.lat == null ? `q=${text}` : `ll=${p.lat},${p.lng}`}&navigate=yes`;
  open(`
    <div class="gallery">${photo(p)}${credit(p)}</div>
    <div><h2 id="sheet-title">${nameOf(p)}</h2><p class="line sub">${icon('pin')}${safe(p.address ?? '')}</p></div>
    <div class="traits">${p.type ? `<span>${icon(p.type)}${TYPES[p.type]}</span>` : ''}${p.vibes.map((v) => `<span>${icon(v)}${VIBES[v]}</span>`).join('')}</div>
    <div class="chips"><a href="${waze}" target="_blank" rel="noopener">${icon('nav')}Waze</a>
      <a href="${google}" target="_blank" rel="noopener">${icon('pin')}Google Maps</a>
      <button type="button" id="share">${icon('share')}<span>שיתוף</span></button></div>
    <p class="line good">${icon('green')}מומלץ על ידי נשים בקהילה</p>
    ${canRate ? `<button class="primary" type="button" id="go">דרגי את המקום</button>` : ''}
    <p class="legal">${LEGAL}</p>`, { back });
  if (canRate) $('#go').onclick = () => chooseColor(p, () => placePage(p, back));
  $('#share').onclick = async () => {
    const place = `${p.name ?? ''}\n${google}`;
    try { await navigator.share({ text: place }); } catch (error) {
      if (error.name === 'AbortError') return;
      const said = await navigator.clipboard.writeText(place).then(() => 'הועתק', () => 'לא הצליח');
      if ($('#share span')) $('#share span').textContent = said;
    }
  };
}

/* ---------- rating ---------- */
function choosePlace(text = '') {
  open(`
    <h2 id="sheet-title">איזה מקום לדרג?</h2>
    <label class="box">${icon('search')}<input id="query" type="search" autocomplete="off" placeholder="שם המקום" aria-label="חיפוש מקום" value="${safe(text)}"></label>
    <div class="results" id="results" aria-live="polite"></div>`);
  const input = $('#query');
  const find = async () => {
    const asked = input.value;
    const found = await data.search(asked, me ?? middle(area)).catch(() => null);
    const box = $('#results');
    if (!box || asked !== input.value) return;
    if (!found) { box.innerHTML = '<p class="sub">החיפוש לא זמין כרגע. אפשר לנסות שוב בעוד רגע.</p>'; return; }
    box.innerHTML = found.length
      ? found.map((p) => `<button class="row" type="button" data-id="${p.id}">${row(p)}</button>`).join('')
      : `<p class="sub">${input.value.trim() ? 'לא מצאנו מקום כזה. אפשר לנסות שם אחר.' : LIVE ? 'מסעדות, בתי קפה וברים בכל הארץ' : 'לדוגמה: קפה, בר, לולה'}</p>`;
    box.onclick = (e) => {
      const button = e.target.closest('[data-id]');
      if (button) chooseColor(found.find((p) => p.id === button.dataset.id), () => choosePlace(input.value));
    };
  };
  let wait;
  input.oninput = () => { clearTimeout(wait); wait = setTimeout(find, LIVE ? 250 : 0); };
  input.focus();
  find();
}

function chooseColor(p, back) {
  open(`
    <div class="center"><h2 id="sheet-title">איך הרגשת ב${nameOf(p)}?</h2><p class="sub">לחיצה אחת, והדירוג נשמר</p></div>
    ${Object.entries(COLORS).map(([id, name]) => `<button class="color ${id}" type="button" data-color="${id}">${icon(id)}<b>${name}</b></button>`).join('')}
    <div id="mine" aria-live="polite"></div>
    <p class="lock">${icon('lock')}הדירוג נשמר בלי השם שלך</p>`,
  { back });
  showMine(p, $('#mine'));
  sheet.querySelectorAll('[data-color]').forEach((button) => {
    button.onclick = async () => {
      const color = button.dataset.color;
      sheet.querySelectorAll('[data-color]').forEach((b) => { b.disabled = true; });
      try { await data.rate(p.id, color); } catch (error) { return notSaved(error, p, back); }
      if (color === 'green') thanksGreen(p);
      else askReason(p, color);
    };
  });
}

/** Her own rating, while it can still be changed. It comes in below the colours, so nothing moves under her finger. */
async function showMine(p, box) {
  const color = await data.myRating(p.id).catch(() => null);
  if (!color || !box.isConnected) return;
  box.innerHTML = `<p class="sub center">הדירוג שלך: <b>${COLORS[color]}</b>. בחירה חדשה תחליף אותו.</p>
    <button class="quiet" type="button">ביטול הדירוג</button>`;
  $('button', box).onclick = (e) => cancelRating(e.currentTarget, p);
}

async function cancelRating(button, p) {
  button.disabled = true;
  let title = 'הדירוג בוטל', text = 'הוא נמחק, וכבר לא משפיע על המקום.';
  try { await data.cancel(p.id); } catch (error) {
    title = 'הדירוג לא בוטל';
    text = error.message === 'no_rating' ? 'אפשר לבטל דירוג עד 24 שעות אחרי שנתת אותו.' : 'משהו השתבש אצלנו. אפשר לנסות שוב.';
  }
  open(`<div class="center" style="margin-top:12dvh"><h2 id="sheet-title">${title}</h2><p class="sub">${text}</p></div>
    <div class="end"><button class="primary" type="button" id="home">חזרה למפה</button>
    <button class="quiet" type="button" id="again">חזרה לדירוג המקום</button></div>`);
  $('#home').onclick = () => sheet.close();
  $('#again').onclick = () => chooseColor(p);
}

function notSaved(error, p, back) {
  const guest = error.message === 'login';
  open(`<div class="center" style="margin-top:12dvh"><h2 id="sheet-title">הדירוג לא נשמר</h2>
    <p class="sub">${guest ? 'רק חברות שנכנסו לחשבון יכולות לדרג.' : 'משהו השתבש אצלנו. אפשר לנסות שוב.'}</p></div>
    <div class="end"><button class="primary" type="button" id="again">${guest ? 'למסך הפתיחה' : 'לנסות שוב'}</button></div>`);
  $('#again').onclick = guest ? () => { sheet.close(); go('welcome'); } : () => chooseColor(p, back);
}

/** A question that can always be skipped. */
function ask({ title, note = '', options, onSend, next, back }) {
  open(`
    <div><h2 id="sheet-title">${title}</h2><p class="sub">${note}</p></div>
    <div class="choices" role="group" aria-labelledby="sheet-title">
      ${Object.entries(options).map(([id, name]) => `<button type="button" data-option="${id}" aria-pressed="false">${name}${icon('check')}</button>`).join('')}</div>
    <div class="end"><button class="primary" type="button" id="send" disabled>שליחה</button>
    <button class="quiet" type="button" id="skip">דילוג</button></div>`, { back });
  const chosen = new Set();
  sheet.querySelectorAll('[data-option]').forEach((button) => {
    button.onclick = () => {
      const id = button.dataset.option;
      if (!chosen.delete(id)) chosen.add(id);
      button.setAttribute('aria-pressed', chosen.has(id));
      $('#send').disabled = !chosen.size;
    };
  });
  $('#send').onclick = async () => { await Promise.resolve(onSend([...chosen])).catch(() => {}); next(); };
  $('#skip').onclick = next;
}
const askReason = (p, color) => ask({
  title: 'מה השפיע על התחושה שלך במקום?',
  note: 'התשובות של כולן יחד עוזרות לנו להבין מה צריך להשתנות במקומות בילוי. התשובה שלך אנונימית, ואינה דיווח על אירוע.',
  options: REASONS, onSend: (list) => data.sendReasons(p.id, color, list), next: () => thanksHelp(p, color),
  back: () => chooseColor(p), // a wrong tap: here she can change or cancel
});

function thanksGreen(p) {
  open(`
    <div class="thanks">${icon('green')}</div>
    <div class="center"><h2 id="sheet-title">תודה ששיתפת!</h2><p>הדירוג שלך עוזר לנשים אחרות לבחור לאן לצאת.</p></div>
    <div class="end">${canInvite() ? `<button class="primary" type="button" id="invite">הזמיני חברה${icon('share')}</button>` : ''}
    <div class="vibes" role="group" aria-label="${VIBE_QUESTION}"><p class="sub" id="vibes-title" role="status">${VIBE_QUESTION}</p>
      ${Object.entries(VIBES).map(([id, name]) => `<button type="button" data-vibe="${id}" aria-pressed="false">${name}</button>`).join('')}</div>
    <div class="links"><button class="quiet" type="button" id="home">חזרה למפה</button><button class="quiet" type="button" id="cancel">ביטול הדירוג</button></div></div>`);
  $('#home').onclick = () => { justRated = p.id; sheet.close(); };
  $('#cancel').onclick = (e) => cancelRating(e.currentTarget, p);
  if (canInvite()) $('#invite').onclick = share;
  vibePicker(p);
}

const VIBE_QUESTION = 'איזו אווירה יש שם? (לא חובה)';
/** Every tap is saved at once, one after the other. A tap that was not saved is undone. */
function vibePicker(p) {
  const buttons = [...sheet.querySelectorAll('[data-vibe]')];
  const chosen = () => buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.vibe);
  const title = $('#vibes-title');
  let saved = [], saving = Promise.resolve();
  for (const button of buttons) {
    button.onclick = () => {
      button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
      const list = chosen();
      saving = saving.then(() => data.sendVibes(p.id, list)).then(() => {
        saved = list;
        title.innerHTML = list.length ? `${icon('check')}תודה, זה נשמר` : VIBE_QUESTION;
        title.classList.toggle('saved', list.length > 0);
      }, () => {
        title.textContent = 'זה לא נשמר. אפשר לנסות שוב.';
        title.classList.remove('saved');
        buttons.forEach((b) => b.setAttribute('aria-pressed', saved.includes(b.dataset.vibe)));
      });
    };
  }
}

async function thanksHelp(p, color) {
  const contacts = await data.help();
  if (color === 'red') contacts.sort((a, b) => (b.id === 'police') - (a.id === 'police'));
  open(`
    <div>${color === 'red'
      ? '<h2 id="sheet-title">אפשר לפנות לעזרה</h2><p>אם את צריכה תמיכה, אלה הגורמים שאפשר לפנות אליהם. המספרים מופיעים כאן גם כטקסט.</p>'
      : '<h2 id="sheet-title">תודה ששיתפת</h2><p>מצטערות לשמוע. הדירוג שלך נכנס לרמזור של המקום, ועוזר לנשים אחרות לבחור מקומות שבהם ירגישו בטוחות ונינוחות יותר.</p><p style="margin-top:.75rem">ואם תרצי להתייעץ או לדבר על מה שקרה, אפשר לפנות לכאן:</p>'}</div>
    ${contactList(contacts)}
    <button class="quiet" type="button" id="help-sos">איך מגדירים SOS בטלפון</button>
    <div class="end"><button class="secondary" type="button" id="home">חזרה למפה</button>
    <button class="quiet" type="button" id="cancel">ביטול הדירוג</button></div>`);
  $('#home').onclick = () => sheet.close();
  $('#help-sos').onclick = () => sos.phones(() => thanksHelp(p, color));
  $('#cancel').onclick = (e) => cancelRating(e.currentTarget, p);
}

const contactList = (contacts) =>
  `<div class="help">${contacts.map((c) => `<a href="tel:${c.number}"><span><b>${safe(c.name)}</b><small>${safe(c.note)}</small></span><span class="number" dir="ltr">${c.number}</span></a>`).join('')}</div>`;

/* ---------- start ---------- */
if (LIVE) {
  let failed = false, stranger = false, joining = false;
  try {
    const arriving = returning();
    await restore();
    const row = await data.me();
    if (row?.status === 'approved') {
      member = row;
      mayRate(row.gender !== 'male');
    } else if (invite.code && (arriving || phone())) {
      joining = true; // signed in, and not a member yet
    } else {
      stranger = arriving;
      await signOut();
    }
  } catch { failed = true; }
  places = await data.greenPlaces().catch(() => []);
  go(member || location.hash === '#map' ? 'app' : 'welcome'); // #map: a look at the real map before joining opens
  if (failed) signInFailed();
  else if (joining) { if (phone()) joinForm(); else phonePage({ link: true, join: true }); }
  else if (stranger) notOpen();
  else if (member) sos.welcome();
} else {
  places = await data.greenPlaces();
  go('welcome');
}

// The logo stays for at least a second and a bit, so that it is seen and does not flash.
setTimeout(() => {
  $('#splash').classList.add('done');
  setTimeout(() => $('#splash').remove(), 400);
}, Math.max(0, 1300 - performance.now()));
