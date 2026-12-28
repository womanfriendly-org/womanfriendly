import { deleteUser, signedIn } from './_lib/db.js';
import { handler } from './_lib/http.js';

/**
 * Deletes the account of whoever is signed in, and only hers: the id comes from her session, never from the request.
 * Her ratings stay. They hold only a random key, and what linked that key to her is deleted here.
 */
export default handler(async (req) => {
  const user = await signedIn(req);
  if (!user) return { status: 401, error: 'login' };
  if (req.body?.confirm !== true) return { status: 400, error: 'confirm' };
  await deleteUser(user.id);
  return { ok: true };
});
