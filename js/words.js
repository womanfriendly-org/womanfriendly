// The words that both the site and the admin page use.
export const TYPES = { cafe: 'בית קפה', restaurant: 'מסעדה', bar: 'בר' };
export const VIBES = { friends: 'ערב עם חברים/ות', date: 'דייט', quiet: 'שקט', lively: 'תוסס' };
export const COLORS = { green: 'טוב ובטוח', orange: 'הרגשתי אי נוחות', red: 'לא הרגשתי בטוחה' };
export const REASONS = {
  staff: 'הצוות', security: 'האבטחה', individuals: 'אנשים מסוימים בקהל',
  crowd: 'האווירה הכללית של הקהל במקום', venue: 'המקום עצמו (למשל תאורה)', no_one_to_ask: 'לא הרגשתי שיש למי לפנות',
};
export const safe = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
