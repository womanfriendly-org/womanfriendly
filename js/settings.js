// Public values only. They are meant to be in the browser.
// The map key works only from womanfriendly.org, and Supabase is protected by table permissions.
export const MAPS_KEY = 'AIzaSyCYfraLrgkBkPTf4Vy_o2QkJISfuQYNAYA';
export const SUPABASE_URL = 'https://okejmceyztzvovdlutnc.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_U1v6kLg0I3RB3IdYjQ3eXA_IoiQfDdu';
export const GOOGLE_CLIENT = '740984495501-bkmt2c7vhoint818ts54ukq4p9mkp8h8.apps.googleusercontent.com'; // sign-in
export const API = 'https://api.womanfriendly.org'; // the server functions
export const LIVE = location.hostname.endsWith('womanfriendly.org') || location.hostname.endsWith('github.io');
/** "לאן לצאת?" can be switched off here and in config.json (where_to_go), and the rest of the site stays as it is. */
export const WHERE = true;

/** Room for the list beside the map: a computer, a tablet, or a phone on its side. The same condition is in css/style.css. */
export const WIDE = '(min-width: 740px), (min-width: 560px) and (max-height: 500px)';
