// The admin page. The server checks on every request that she is the admin; this page only shows.
import { restore } from './auth.js';
import { icon } from './icons.js';
import { call, fill, invitation, me } from './live-data.js';
import { REASONS, TYPES, VIBES, safe } from './words.js';

const $ = (selector, root = document) => root.querySelector(selector);
const PARTS = { overview: ['סקירה', 'home'], ratings: ['דירוגים', 'clipboard'], places: ['מקומות', 'pin'], members: ['חברות', 'friends'] };
const WORD = { green: 'ירוק', orange: 'כתום', red: 'אדום' };
const STATUS = { green: 'על המפה', down: 'ירד מהמפה', none: 'לא על המפה', closed: 'נסגר' };
const RETURN_GOAL = 10;
const PAGE = 10; // Google charges for every name, so only this many places are asked for at a time
const month = (value) => new Date(`${value.slice(0, 7)}-15`).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
const day = (value) => new Date(value).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
const sheet = $('#sheet'), main = $('#part');
let all, member, places, color = 'all', shown = PAGE;

async function load() {
  all = await call('admin', { action: 'overview' });
  places = new Map(all.places.map((p) => [p.id, { id: p.google_place_id ?? p.id, fixedType: p.type_override, ...(p.manual_details ?? {}) }]));
}
/** Names come from Google, only for the places that are on the screen. */
const names = (ids) => fill([...new Set(ids)].map((id) => places.get(id)).filter(Boolean)).catch(() => {});
const nameOf = (id) => safe(places.get(id)?.name ?? 'מקום בלי שם');

const card = (look, title, body) => `<section class="panel"><h2>${icon(look)}${title}</h2>${body}</section>`;
const tag = (c) => `<span class="tag ${c}">${icon(c)}${WORD[c]}</span>`;
const table = (rows) => `<table><thead><tr><th>מקום</th><th>צבע הדירוג</th><th>חודש</th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td>${nameOf(r.place_id)}</td><td>${tag(r.color)}</td><td>${month(r.month)}</td></tr>`).join('')}</tbody></table>`;
const more = (list) => (list.length > shown ? '<button class="secondary more" type="button" data-more>להציג עוד</button>' : '');
const heading = (title, text) => `<h1 tabindex="-1">${title}</h1><p class="sub">${text}</p>`;
function reasons(answers, none) {
  if (!answers) return `<p class="none">${none}</p>`;
  return `<p class="sub">${answers.total} תשובות. אפשר לסמן כמה.</p><dl class="bars">${Object.entries(REASONS)
    .map(([id, name]) => [name, answers.reasons[id] ?? 0]).sort((a, b) => b[1] - a[1])
    .map(([name, n]) => `<div><dt>${name}</dt><dd><i style="--part:${n / answers.total}"></i><b>${n}</b></dd></div>`).join('')}</dl>`;
}

const views = {
  async overview() {
    const { members, most, ratings, greens, returned } = all.numbers;
    const drops = all.places.filter((p) => p.new_drop), latest = all.ratings.slice(0, 5);
    await names([...drops.map((p) => p.id), ...latest.map((r) => r.place_id)]);
    const number = (look, big, title, text) => `<div class="panel number"><span class="badge ${look === 'green' ? 'green' : ''}">${icon(look)}</span><b>${big}</b><h2>${title}</h2><p>${text}</p></div>`;
    return `${heading('סקירה כללית', 'תמונת מצב של הקהילה')}
      <section class="panel news"><h2>השבוע</h2>${drops.length
        ? `<ul>${drops.map((p) => `<li>${nameOf(p.id)} ${STATUS.down}</li>`).join('')}</ul><p class="sub">לידיעתך. המקום יחזור לבד כשהתנאים יתקיימו.</p>`
        : '<p>אין מקומות שירדו מהמפה. אין מה לטפל בו.</p>'}</section>
      <div class="numbers">
        ${number('friends', `<bdi>${members} / ${most}</bdi>`, 'חברות וחברים', `התקרה בניסיון היא ${most}`)}
        ${number('clipboard', ratings, 'דירוגים', 'מתחילת הניסיון')}
        ${number('green', ratings ? `<bdi>${Math.round((greens / ratings) * 100)}%</bdi>` : '0', 'דירוגים ירוקים', `${greens} מתוך ${ratings}`)}
        ${number('again', returned, 'חזרו לדרג', `היעד: ${RETURN_GOAL}, אחרי השבוע הראשון שלהן`)}
      </div>
      <div class="two">
        ${card('clipboard', 'דירוגים אחרונים', latest.length ? table(latest) : '<p class="none">עוד אין דירוגים.</p>')}
        ${card('answers', 'מה השפיע על התחושה?', reasons(all.answers.all, 'הסיכום יופיע אחרי 3 תשובות.'))}
      </div>
      <button class="secondary wide" type="button" data-summary>שלחי לי סיכום במייל</button><p class="sub" role="status" id="mailed"></p>`;
  },
  async ratings() {
    const list = all.ratings.filter((r) => color === 'all' || r.color === color);
    await names(list.slice(0, shown).map((r) => r.place_id));
    return `${heading('דירוגים', 'בלי שמות, ועם חודש בלבד, כדי שאי אפשר יהיה לנחש מי דירגה.')}
      <div class="chips" role="group" aria-label="סינון לפי צבע">${Object.entries({ all: 'הכול', ...WORD }).map(([id, name]) =>
        `<button type="button" data-color="${id}" aria-pressed="${id === color}">${name}</button>`).join('')}</div>
      <section class="panel">${list.length ? table(list.slice(0, shown)) : '<p class="none">אין דירוגים כאלה.</p>'}</section>${more(list)}`;
  },
  async places() {
    const list = [...all.places].sort((a, b) => (b.status === 'down') - (a.status === 'down'));
    await names(list.slice(0, shown).map((p) => p.id));
    return `${heading('מקומות', 'לחיצה על מקום פותחת את הפרטים ואת התיקונים.')}
      <ul class="rows">${list.slice(0, shown).map((p) => `<li><button type="button" data-place="${p.id}"><span class="badge">${icon(places.get(p.id).type ?? 'pin')}</span>
        <span><b>${nameOf(p.id)}</b><small>${safe(places.get(p.id).address ?? '')}</small></span><span class="state ${p.status}">${STATUS[p.status]}</span></button></li>`).join('')}</ul>
      ${list.length ? '' : '<p class="none">עוד אין מקומות.</p>'}${more(list)}`;
  },
  members: () => `${heading('חברות', `${all.numbers.members} מתוך ${all.numbers.most}. כרגע רק את יכולה להזמין.`)}
    <button class="primary wide" type="button" data-share>הזמיני חברה${icon('share')}</button>
    <ul class="rows">${all.members.map((m) => `<li><div><span class="badge">${icon('person')}</span><span><b>${safe(m.name)}</b><small>הצטרפות: ${day(m.joined)}</small></span></div></li>`).join('')}</ul>`,
};

const part = () => (location.hash.slice(1) in PARTS ? location.hash.slice(1) : 'overview');
let turn = 0;
async function show({ focus = false } = {}) {
  const now = part(), mine = ++turn;
  $('#nav').innerHTML = Object.entries(PARTS).map(([id, [name, look]]) => `<a href="#${id}" ${id === now ? 'aria-current="page"' : ''}>${icon(look)}${name}</a>`).join('');
  const html = await views[now]();
  if (mine !== turn) return; // she has moved on while the names were loading
  main.innerHTML = html;
  if (focus) { scrollTo(0, 0); $('h1', main).focus(); }
}
addEventListener('hashchange', () => { shown = PAGE; if (all) show({ focus: true }); });

document.addEventListener('click', async (e) => {
  const on = (name) => e.target.closest(`[data-${name}]`);
  if (on('color')) { color = on('color').dataset.color; shown = PAGE; await show(); $(`[data-color=${color}]`)?.focus(); }
  else if (on('more')) { shown += PAGE; await show(); }
  else if (on('place')) openPlace(all.places.find((p) => p.id === on('place').dataset.place));
  else if (on('summary')) summary(on('summary'));
  else if (on('share')) share(on('share'));
});

async function summary(button) {
  const say = (text) => { $('#mailed').textContent = text; };
  button.disabled = true;
  say('רגע, שולחת');
  try { await call('admin', { action: 'summary' }); say('הסיכום נשלח למייל שלך.'); } catch { say('המייל לא נשלח. אפשר לנסות שוב.'); }
  button.disabled = false;
}

async function share(button) {
  const text = invitation(member);
  try { await navigator.share({ text }); } catch (error) {
    if (error.name === 'AbortError') return;
    try { await navigator.clipboard.writeText(text); button.textContent = 'ההזמנה הועתקה'; } catch {
      sheet.innerHTML = `<div class="sheet"><h2 id="sheet-title">ההזמנה</h2><p>אפשר לסמן ולהעתיק:</p><p><b>${safe(text)}</b></p><button class="secondary" type="button" data-close>סגירה</button></div>`;
      $('[data-close]').onclick = () => sheet.close();
      sheet.showModal();
    }
  }
}

function openPlace(p) {
  const known = places.get(p.id);
  const mine = all.ratings.filter((r) => r.place_id === p.id), greens = mine.filter((r) => r.color === 'green').length;
  const chips = (group, label, options, chosen) => `<div class="chips" role="group" aria-label="${label}">${Object.entries(options).map(([id, name]) =>
    `<button type="button" data-${group}="${id}" aria-pressed="${chosen.includes(id)}">${name}</button>`).join('')}</div>`;
  sheet.innerHTML = `<div class="sheet"><div class="bar"><span class="round"></span><button class="round" type="button" data-close aria-label="סגירה">${icon('close')}</button></div>
    <div><h2 id="sheet-title" tabindex="-1">${nameOf(p.id)}</h2><p class="sub">${safe(known.address ?? '')}</p></div>
    <p><b>${STATUS[p.status]}</b>${p.status === 'down' && p.dropped ? ` מאז ${month(p.dropped)}` : ''}. ${greens} ירוקים מתוך ${mine.length} דירוגים.</p>
    <div><h3>מה השפיע על התחושה?</h3>${reasons(all.answers.places[p.id], 'הסיכום למקום מופיע רק אחרי 3 תשובות.')}</div>
    <div><h3>סוג</h3>${chips('type', 'סוג', TYPES, [known.type])}</div>
    <div><h3>אווירה</h3>${chips('vibe', 'אווירה', VIBES, p.vibe_override ?? p.vibes)}</div>
    <p class="error" role="alert" id="problem" hidden></p>
    <div class="end"><button class="primary" type="button" id="save">שמירת התיקון</button>
    ${p.status === 'down' ? '<button class="secondary" type="button" id="restore">החזירי למפה</button><p class="sub">רק לתיקון טעות. הדירוגים הכתומים והאדומים של המקום יפסיקו להיספר.</p>' : ''}</div></div>`;
  const act = async (button, body) => {
    button.disabled = true;
    try {
      const answer = await call('admin', { place: p.id, ...body });
      await load();
      await show();
      if (answer.on_map === false) throw new Error('no_green');
      sheet.close();
    } catch (error) {
      button.disabled = false;
      $('#problem').textContent = error.message === 'no_green' ? 'הדירוגים האלה כבר לא נספרים, אבל למקום אין דירוג ירוק ולכן הוא עוד לא על המפה.' : 'השמירה לא הצליחה. אפשר לנסות שוב.';
      $('#problem').hidden = false;
    }
  };
  const pressed = (group) => [...sheet.querySelectorAll(`[data-${group}][aria-pressed=true]`)].map((b) => b.dataset[group]);
  for (const b of sheet.querySelectorAll('[data-type]')) b.onclick = () => sheet.querySelectorAll('[data-type]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  for (const b of sheet.querySelectorAll('[data-vibe]')) b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  $('[data-close]').onclick = () => sheet.close();
  // Only what she changed becomes a correction. The rest keeps following Google and the ratings.
  const typeBefore = pressed('type').join(), vibesBefore = pressed('vibe').join();
  $('#save').onclick = (e) => act(e.currentTarget, {
    action: 'fix',
    type: pressed('type').join() === typeBefore ? p.type_override : pressed('type')[0],
    vibes: pressed('vibe').join() === vibesBefore ? p.vibe_override : pressed('vibe'),
  });
  if ($('#restore')) $('#restore').onclick = (e) => act(e.currentTarget, { action: 'restore' });
  sheet.showModal();
  sheet.scrollTop = 0;
  $('#sheet-title').focus();
}
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

try {
  await restore();
  member = await me();
  if (!member?.is_admin) main.innerHTML = '<p class="empty">העמוד הזה פתוח רק למנהלת. <a href="./">חזרה לאתר</a></p>';
  else {
    await load();
    $('.invite').innerHTML = `הזמיני חברה${icon('share')}`;
    $('.invite').hidden = $('#nav').hidden = false;
    await show();
  }
} catch { main.innerHTML = '<p class="empty">הנתונים לא נטענו. אפשר לרענן את העמוד ולנסות שוב.</p>'; }
