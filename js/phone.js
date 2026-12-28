/** 050-1234567, +972 50 123 4567 and the like, as +972501234567. Null when it is not an Israeli mobile number. */
export function israeliMobile(text) {
  const digits = text.replace(/[\s().-]/g, '').replace(/^(\+|00)?972/, '').replace(/^0/, '');
  return /^5\d{8}$/.test(digits) ? `+972${digits}` : null;
}
