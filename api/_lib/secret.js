/** A key from the server settings. A line break that slipped in while pasting is removed. */
export const secret = (name) => (process.env[name] ?? '').replace(/\s/g, '');
