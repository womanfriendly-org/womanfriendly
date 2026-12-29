// How to set up the SOS of the phone itself. The site has no distress button of its own.
// Checked on 28.12.2026 against the guides that each phone links to. Menu names as Apple, Samsung and Google write them in Hebrew.
import { icon } from './icons.js';

const PHONES = {
  iphone: {
    name: 'iPhone', note: 'אייפון', title: 'הגדרת SOS באייפון', company: 'Apple', guide: 'https://support.apple.com/he-il/102262',
    steps: [
      ['gear', 'פתחי את <b>ההגדרות</b>', 'Settings'],
      ['siren', 'היכנסי ל<b>חירום SOS</b>', 'Emergency SOS'],
      ['toggle', 'הפעילי את החיוג <b>ב-5 לחיצות</b>', 'Call with 5 Presses'],
    ],
    screen: ['הגדרות', 'חירום SOS'],
    contacts: 'באייפון זה באפליקציית <b>בריאות</b> (Health): תמונת הפרופיל, ואז <b>כרטיס רפואי</b> (Medical ID).',
    use: '5 לחיצות מהירות על כפתור הצד. הטלפון סופר לאחור, ואז מתקשר לשירותי החירום.',
  },
  samsung: {
    name: 'Samsung', note: 'סמסונג גלקסי', title: 'הגדרת SOS בסמסונג גלקסי', company: 'Samsung', guide: 'https://www.samsung.com/ae/support/mobile-devices/setting-up-safety-and-emergency-on-your-galaxy-device/',
    steps: [
      ['gear', 'פתחי את <b>ההגדרות</b>', 'Settings'],
      ['siren', 'היכנסי ל<b>בטיחות וחירום</b>', 'Safety and emergency'],
      ['phone', 'בחרי ב-<b>Emergency SOS</b>', 'שם קובעים לאיזה מספר הטלפון יתקשר, את הספירה לאחור, ולמי תישלח הודעה'],
    ],
    screen: ['בטיחות וחירום', 'Emergency SOS'],
    contacts: 'בסמסונג זה באותו מקום: <b>בטיחות וחירום</b>, ואז <b>אנשי קשר לשעת חירום</b>.',
    use: '5 לחיצות מהירות על כפתור הצד. הטלפון סופר לאחור, ואז מתקשר למספר שבחרת.',
  },
  android: {
    name: 'Android', note: 'מכשירים נוספים', title: 'הגדרת SOS באנדרואיד', company: 'Google', guide: 'https://support.google.com/android/answer/9319337?hl=iw',
    steps: [
      ['gear', 'פתחי את <b>ההגדרות</b>', 'Settings'],
      ['siren', 'היכנסי ל<b>בטיחות ומצבי חירום</b>', 'Safety & emergency'],
      ['phone', 'בחרי ב<b>מצב חירום</b>, ואז <b>התחלת ההגדרה</b>', 'Emergency SOS, Start setup'],
    ],
    screen: ['בטיחות ומצבי חירום', 'מצב חירום'],
    contacts: 'באנדרואיד מוסיפים אותם תוך כדי ההגדרה.',
    use: '5 לחיצות מהירות על כפתור ההפעלה. לפי מה שבחרת, הטלפון סופר לאחור, או מבקש לחיצה ארוכה על העיגול האדום. לא עובד במצב טיסה או בחיסכון בסוללה.',
  },
};

const SEEN = 'wf-sos'; // 'done', or when it was last shown
const DAY = 86_400_000;
const seen = () => { try { return localStorage.getItem(SEEN); } catch { return 'done'; } };
const keep = (value) => { try { localStorage.setItem(SEEN, value); } catch { /* private window */ } };

/** open: shows a page in the sheet. close: closes it. */
export function createSos(open, close) {
  const $ = (selector) => document.querySelector(`#sheet ${selector}`);

  /** Before the map, at most once a day, until she sets it up or asks not to see it again. */
  function welcome() {
    const last = seen();
    if (last === 'done' || Date.now() - Number(last) < DAY) return;
    keep(String(Date.now()));
    intro();
  }
  function intro() {
    open(`<div class="sos center">
      <div class="sos-badge">${icon('safe')}</div>
      <h2 id="sheet-title">רגע לפני שמתחילות</h2>
      <p class="lead">רוצה להגדיר את אפשרות ה-SOS בטלפון שלך?</p>
      <p>נלווה אותך בצעדים פשוטים להגדרת פיצ'ר חירום מובנה במכשיר, שיכול להיות שימושי במצבים שונים.</p></div>
      <div class="end sos-end"><button class="primary" type="button" id="sos-start">בואי נתחיל</button>
        <button class="secondary" type="button" id="sos-skip">דלגי לעת עתה</button>
        <label class="check sos-never"><input type="checkbox" id="sos-never">אל תציגי לי את ההודעה הזאת שוב</label>
        <p class="note">${icon('info')}<span>ההגדרה מתבצעת בטלפון שלך, דרך מערכת ההפעלה.</span></p></div>`);
    $('#sos-start').onclick = () => { keep('done'); phones(intro); };
    $('#sos-skip').onclick = close;
    $('#sos-never').onchange = (e) => keep(e.currentTarget.checked ? 'done' : String(Date.now()));
  }
  function phones(back) {
    open(`<div class="center"><h2 id="sheet-title">באיזה טלפון את משתמשת?</h2><p class="sub">נציג עבורך הוראות מותאמות.</p></div>
      <div class="sos-phones">${Object.entries(PHONES).map(([id, p]) =>
        `<button type="button" data-phone="${id}"><span class="badge">${icon('phone')}</span><span><b>${p.name}</b><small>${p.note}</small></span>${icon('next')}</button>`).join('')}</div>`, { back });
    for (const button of document.querySelectorAll('#sheet [data-phone]')) button.onclick = () => steps(PHONES[button.dataset.phone], () => phones(back));
  }
  function steps(p, back) {
    open(`<h2 id="sheet-title" class="center">${p.title}</h2>
      <ol class="sos-steps">${p.steps.map(([look, text, small]) => `<li><span><span>${text}</span><small>${small}</small></span>
        ${look === 'toggle' ? '<i class="switch" aria-hidden="true"></i>' : `<span class="look ${look}">${icon(look)}</span>`}</li>`).join('')}</ol>
      <div class="sos-screen" aria-hidden="true"><b>${p.screen[0]}</b><i></i><span>${icon('siren')}${p.screen[1]}${icon('next')}</span><i></i></div>
      <div class="sos-tip"><b>איך מפעילים בשעת הצורך?</b><p>${p.use}</p><p>זו שיחה אמיתית, אז לא מנסים סתם.</p></div>
      <div class="sos-tip rose">${icon('friends')}<div><b>רוצה לעדכן אנשי קשר לחירום?</b><p>${p.contacts}</p></div></div>
      <p class="note">${icon('info')}<span>השמות והמיקום של האפשרויות עשויים להשתנות לפי דגם וגרסת מערכת.
        <a href="${p.guide}" target="_blank" rel="noopener">למדריך הרשמי של ${p.company}</a></span></p>
      <div class="end"><button class="primary" type="button" id="sos-done">סיימתי</button></div>`, { back });
    $('#sos-done').onclick = close;
  }
  return { welcome, phones };
}
