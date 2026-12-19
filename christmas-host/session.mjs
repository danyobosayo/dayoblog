import { createHash, randomBytes, randomInt } from 'node:crypto';
import { newGame, RequestError } from './game.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const validCode = /^[A-HJ-NP-Z2-9]{6}$/;
const digest = value => createHash('sha256').update(value).digest('hex');

// Only the local operator can create a game. The server stores a verifier,
// never the private URL or the raw key. The six-character code is read-only.
export function provision() {
  const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
  const key = randomBytes(32).toString('hex');
  return { game: newGame(code, digest(key)), pass: code + '.' + key };
}

export function sessions(origin, read) {
  const secure = origin.startsWith('https:');
  const cookie = secure ? '__Host-christmas' : 'christmas';

  function verify(pass) {
    if (typeof pass !== 'string' || !/^[A-HJ-NP-Z2-9]{6}\.[a-f0-9]{64}$/.test(pass)) return null;
    const [code, key] = pass.split('.');
    const game = read(code);
    return game.owner === digest(key) ? game : null;
  }

  function session(req) {
    const pair = (req.headers.cookie || '').split(/;\s*/).find(p => p.startsWith(cookie + '='));
    return pair ? verify(pair.slice(cookie.length + 1)) : null;
  }

  function signIn(res, pass) {
    const game = verify(pass);
    if (!game) throw new RequestError(403, 'Open your private host link to keep score.');
    const flags = secure ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${cookie}=${pass}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict${flags}`);
    return game;
  }

  return { session, signIn };
}
