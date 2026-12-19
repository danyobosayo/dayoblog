import { createServer } from 'node:http';
import { validCode, sessions } from './session.mjs';
import { constants, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAction, RequestError, snapshot } from './game.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const assets = {
  'text/html; charset=utf-8': ['index.html', 'gift.html'],
  'text/javascript; charset=utf-8': ['games.js', 'art.js', 'gift.js'],
  'text/css; charset=utf-8': ['games.css', 'identity.css', 'gift.css'],
  'image/svg+xml': ['village.svg'],
  'font/woff2': ['vendor/newsreader/newsreader-latin.woff2']
};
const shared = new Set(['identity.css', 'vendor/newsreader/newsreader-latin.woff2']);
const files = new Map();
for (const [type, paths] of Object.entries(assets)) {
  for (const path of paths) {
    const folder = shared.has(path) ? '../static/jeopardy' : 'public';
    files.set('/' + path, { type, data: readFileSync(join(root, folder, path)) });
  }
}

function respond(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function bodyOf(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new RequestError(415, 'Expected JSON.');
  let data = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 4096) throw new RequestError(413, 'Request too large.');
  }
  try { return JSON.parse(data); }
  catch { throw new RequestError(400, 'Invalid request.'); }
}

// One Node process per installation. Reads, revision checks and atomic replacement
// run together without an await, so two simultaneous writes cannot interleave.
export function makeServer({ directory, origin, sharedCode, gifts = false }) {
  if (gifts && !validCode.test(sharedCode)) throw new Error('Choose a White Elephant game.');
  const base = new URL(origin);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && base.hostname === '127.0.0.1')) {
    throw new Error('Use HTTPS for public games.');
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const { session, signIn } = sessions(origin, read, sharedCode);
  const fileFor = code => join(directory, code + '.json');
  function read(code) {
    if (!validCode.test(code) || !existsSync(fileFor(code))) throw new RequestError(404, 'Check your board code.');
    return JSON.parse(readFileSync(fileFor(code), 'utf8'));
  }
  const giftView = game => ({ number: game.giftNumber ?? 1, revision: game.giftRevision ?? 0 });
  function hostView(game) {
    if (gifts) return giftView(game);
    return { ...snapshot(game, true), shared: game.code === sharedCode };
  }
  function save(game) {
    const dest = fileFor(game.code);
    // The Node permission model disallows a separate fsync call on a file
    // descriptor. Request synchronous writes when opening the approved path.
    const flag = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_SYNC;
    writeFileSync(dest + '.new', JSON.stringify(game), { mode: 0o600, flag });
    renameSync(dest + '.new', dest);
  }
  async function route(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (req.headers.host !== new URL(origin).host) throw new RequestError(403, 'Use the game address.');
    const url = req.url.split('?')[0];
    if (req.method === 'GET') {
      if (url === '/healthz') return respond(res, 200, { ok: true });
      if (gifts && url === '/api/gift') return respond(res, 200, giftView(read(sharedCode)));
      if (url === '/api/host') {
        const game = session(req);
        const allowed = game && (!gifts || game.code === sharedCode);
        return respond(res, 200, allowed ? hostView(game) : null);
      }
      if (!gifts && url.startsWith('/api/board/')) {
        return respond(res, 200, snapshot(read(url.slice('/api/board/'.length)), false));
      }
      const page = url === '/' || url === '/host' || (!gifts && validCode.test(url.slice(1)));
      const asset = files.get(page ? (gifts ? '/gift.html' : '/index.html') : url);
      if (!asset) throw new RequestError(404, 'Not found.');
      res.writeHead(200, { 'Content-Type': asset.type });
      return res.end(asset.data);
    }
    if (req.method !== 'POST') throw new RequestError(405, 'Method not allowed.');
    if (req.headers.origin !== origin) throw new RequestError(403, 'Use the game address.');
    const action = await bodyOf(req);
    if (url === '/api/start') {
      if (gifts && action?.pass !== 'shared') throw new RequestError(403, 'Open the gift remote.');
      return respond(res, 200, hostView(signIn(res, action?.pass)));
    }
    const game = session(req);
    if (url !== '/api/host') throw new RequestError(404, 'Not found.');
    if (gifts) {
      if (!game || game.code !== sharedCode) throw new RequestError(403, 'Reconnect the gift remote.');
      const current = giftView(game);
      if (action?.delta !== 1 && action?.delta !== -1) throw new RequestError(400, 'Move one gift at a time.');
      if (action.revision !== current.revision) return respond(res, 409, current);
      const number = current.number + action.delta;
      if (number < 1 || !Number.isSafeInteger(number)) throw new RequestError(400, 'Invalid gift number.');
      game.giftNumber = number;
      game.giftRevision = current.revision + 1;
      save(game);
      return respond(res, 200, giftView(game));
    }
    if (!game || game.code !== action?.code) throw new RequestError(403, 'Reopen this game on the original host phone.');
    if (applyAction(game, action)) save(game);
    respond(res, 200, hostView(game));
  }
  return createServer({ requestTimeout: 10000 }, (req, res) => {
    route(req, res).catch(error => {
      if (error instanceof RequestError) respond(res, error.status, { error: error.message });
      else respond(res, 500, { error: 'Could not load or save this game. Check the server.' });
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.GAMES_MODE && !['gifts', 'scores'].includes(process.env.GAMES_MODE)) {
    throw new Error('GAMES_MODE must be gifts or scores.');
  }
  const port = Number(process.env.PORT || 7198);
  const origin = new URL(process.env.GAMES_ORIGIN || 'http://127.0.0.1:' + port).origin;
  const directory = process.env.GAMES_DIR || join(homedir(), '.local', 'share', 'christmas-games');
  makeServer({ directory, origin, sharedCode:process.env.GAMES_SHARED_BOARD, gifts:process.env.GAMES_MODE === 'gifts' }).listen(port, '127.0.0.1', () => {
    console.log('Christmas Games · ' + origin + '/host');
  });
}
