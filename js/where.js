// "לאן לצאת?": a talk with the helper. It lives only while the page is open, and nothing is saved.
import { icon } from './icons.js';
import { safe } from './words.js';

const HELLO = 'היי, לאן תרצי לצאת היום? ספרי לי איפה, עם מי ולאיזה אירוע, ואציע לך מקומות מהמפה.';
const IDEAS = ['מקום מגניב ליומולדת בתל אביב, 8 חברות', 'דייט ראשון במקום שקט', 'ערב עם חברות, מקום שמח'];
const SORRY = 'משהו השתבש ולא הצלחתי לענות. אפשר לנסות שוב.';
const WRONG = {
  too_many: 'שלחת הרבה הודעות בשעה האחרונה. אפשר להמשיך עוד מעט.',
  login: 'צריך להיכנס לחשבון כדי שאוכל לענות.',
};
const MOST = 11; // messages that go with every question. The older ones are forgotten
const LONGEST = 150;

/** The type she names. Google knows the types and the model does not get them, so the code looks for the word. */
const TYPE = [
  ['bar', /(^|[^א-ת])[ובלהמש]{0,2}(בר|ברים|פאב|פאבים)(?![א-ת])/], ['cafe', /קפה/], ['restaurant', /מסעד/],
];
export function typeIn(text) {
  const named = TYPE.filter(([, word]) => word.test(text)).map(([type]) => type);
  return named.length === 1 ? named[0] : null; // "a restaurant or a bar": both are fine
}

/** The hours of the day it is now in Israel. Google gives a line for each day: "יום רביעי: 19:00–23:00". */
export function todayIn(hours, now = new Date()) {
  const day = new Intl.DateTimeFormat('he', { weekday: 'long', timeZone: 'Asia/Jerusalem' }).format(now);
  return hours?.find((line) => line.startsWith(`${day}:`))?.slice(day.length + 1).trim() ?? '';
}

/**
 * all: the places on the map. show: how a place looks in a row. visit: opens its page. help: the list of who to turn to.
 */
export function createWhere({ open, data, legal, all, show, visit, help }) {
  const $ = (selector) => document.querySelector(`#sheet ${selector}`);
  let talk = [], busy = false, turn = 0;

  const link = (url, name, text) => (/^https?:/.test(url ?? '') ? `<a href="${safe(url)}" target="_blank" rel="noopener">${icon(name)}${text}</a>` : '');
  function offer(pick) {
    const p = all().find((x) => x.id === pick.id);
    if (!p) return '';
    const today = todayIn(p.hours);
    const links = link(p.site, 'link', 'לאתר המקום') + link(p.google, 'pin', 'תמונות ותפריט בגוגל');
    return `<div class="offer"><button class="pick" type="button" data-visit="${safe(p.id)}">${show(p)}${pick.why ? `<span class="why">${safe(pick.why)}</span>` : ''}</button>
      ${today ? `<details class="hours"><summary>היום: <bdi>${safe(today)}</bdi></summary><ul>${p.hours.map((line) => { const [day, ...rest] = line.split(': '); return `<li>${safe(day)}: <bdi>${safe(rest.join(': '))}</bdi></li>`; }).join('')}</ul></details>` : ''}
      ${links && `<p class="links">${links}</p>`}</div>`;
  }
  const bubble = (m) => (m.from === 'her'
    ? `<p class="said her"><span class="unseen">את: </span>${safe(m.text)}</p>`
    : `<div class="said guide"><p><span class="unseen">העוזרת: </span>${safe(m.text)}</p>${m.help ?? ''}</div>
      ${(m.picks ?? []).map(offer).join('')}`);

  function draw() {
    if (!$('#talk')) return; // she has closed it, or gone to a place
    $('#talk').innerHTML = `${bubble({ from: 'guide', text: HELLO })}${talk.map(bubble).join('')}${busy ? '<p class="said guide wait" aria-label="רגע, חושבת"><i></i><i></i><i></i></p>' : ''}`;
    $('#ideas').hidden = talk.length > 0;
    $('#again').hidden = !talk.length || busy;
    $('#ask button').disabled = busy;
    const last = $('#talk').querySelectorAll('.said');
    last[last.length - 1].scrollIntoView({ block: talk.at(-1)?.picks?.length ? 'start' : 'nearest' });
  }

  async function answer() {
    const words = talk.filter((m) => m.from === 'her').map((m) => m.text);
    const type = words.map(typeIn).findLast(Boolean);
    let only;
    if (type) {
      await data.fill(all()).catch(() => {});
      only = all().filter((p) => p.type === type).map((p) => p.id);
    }
    const messages = talk.filter((m) => !m.failed).slice(-MOST).map(({ from, text, picks }) => ({ from, text, ...(picks?.length && { picks: picks.map((p) => p.id) }) }));
    const { reply, picks, needs_help } = await data.where(messages, only);
    const known = picks.filter((pick) => all().some((p) => p.id === pick.id));
    const rows = known.map((pick) => all().find((p) => p.id === pick.id));
    await Promise.all([data.fill(rows), data.visitInfo?.(rows)].map((job) => job?.catch(() => {})));
    if (rows.some((p) => !p.name)) { // Google did not answer, usually a weak connection. One more try
      await new Promise((done) => setTimeout(done, 1500));
      await data.fill(rows).catch(() => {});
    }
    return {
      from: 'guide', picks: known, help: needs_help ? await help() : undefined,
      text: reply || (known.length ? 'הנה כמה רעיונות מהמפה.' : 'אני מכירה רק את האזור והאווירה של המקומות, ולא יכולה להבטיח איך יהיה שם. לאיזה אזור או אווירה בא לך?'),
    };
  }

  async function send(text) {
    const words = text.trim().slice(0, LONGEST);
    if (!words || busy) return;
    const mine = ++turn;
    talk.push({ from: 'her', text: words });
    busy = true;
    draw();
    let said;
    try { said = await answer(); } catch (error) {
      said = { from: 'guide', text: WRONG[error.message] ?? SORRY, failed: true };
      talk.at(-1).failed = true; // the next question goes without the one that got no answer
    }
    if (mine !== turn) return; // she has started a new talk
    talk.push(said);
    busy = false;
    draw();
  }

  function page() {
    open(`<h2 id="sheet-title">לאן לצאת?</h2>
      <div class="talk" id="talk" role="log" aria-live="polite"></div>
      <div class="chips" id="ideas">${IDEAS.map((idea) => `<button type="button" data-idea>${idea}</button>`).join('')}</div>
      <form class="ask" id="ask"><label class="box"><input id="ask-text" type="text" maxlength="${LONGEST}" autocomplete="off" enterkeyhint="send" placeholder="מה בא לך?" aria-label="מה בא לך?"></label>
        <button class="send" type="submit" aria-label="שליחה">${icon('send')}</button></form>
      <button class="quiet" type="button" id="again">שיחה חדשה</button>
      <p class="legal">ההודעות לא נשמרות אצלנו. הן נשלחות לשירות בינה מלאכותית של Google כדי לענות לך, אז עדיף בלי שמות ופרטים אישיים. העוזרת יכולה לטעות.<br>${legal}</p>`);
    $('#ask').onsubmit = (e) => { e.preventDefault(); const input = $('#ask-text'); const text = input.value; if (busy) return; input.value = ''; send(text); };
    $('#ideas').onclick = (e) => { const idea = e.target.closest('[data-idea]'); if (idea) send(idea.textContent); };
    $('#again').onclick = () => { talk = []; turn += 1; busy = false; draw(); $('#ask-text').focus(); };
    $('#talk').onclick = (e) => {
      const button = e.target.closest('[data-visit]');
      const p = button && all().find((x) => x.id === button.dataset.visit);
      if (p) visit(p, page);
    };
    draw();
  }
  return { page, forget: () => { talk = []; turn += 1; busy = false; } };
}
