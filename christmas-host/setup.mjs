import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import qrcode from '../static/jeopardy/vendor/qr/qrcode.js';
import { provision } from './session.mjs';

const url = new URL(process.env.GAMES_ORIGIN || 'http://127.0.0.1:7198');
if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) {
  throw new Error('Use HTTPS for public games.');
}
const directory = process.env.GAMES_DIR || join(homedir(), '.local', 'share', 'christmas-games');
const output = process.argv[2];
const shared = output === '--shared';
if (!shared && (!output || !output.endsWith('.html') || existsSync(output))) {
  throw new Error('Provide a new, private .html file outside the site.');
}
const { game, pass } = provision();
const link = url.origin + '/host#' + pass;
const board = url.origin + '/' + game.code;
mkdirSync(directory, { recursive: true, mode: 0o700 });
writeFileSync(join(directory, game.code + '.json'), JSON.stringify(game), { flag:'wx', mode:0o600 });
if (shared) {
  console.log(board);
  process.exit(0);
}
const qr = qrcode(0, 'M');
qr.addData(link);
qr.make();
const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Christmas Games · Private host pass</title>
<style>
body{margin:0;background:#082c2b;color:#fff7de;font:17px/1.4 system-ui;display:grid;place-items:center;min-height:100svh;text-align:center}
main{max-width:420px;padding:24px}h1{font:700 38px Georgia;margin:12px 0}strong{color:#ffdc83}
img{display:block;width:min(75vw,300px);margin:24px auto;border-radius:14px;image-rendering:pixelated}
a{color:#ffe4ae}a:first-of-type{display:inline-block;border-radius:12px;padding:14px 24px;background:#bb3831;color:white;font-weight:bold;text-decoration:none}
</style><main><strong>PRIVATE HOST PASS</strong><h1>Christmas Games</h1>
Scan with the scorekeeper’s phone. Anyone with this pass can change scores. Keep it off the projector.
<img src="${qr.createDataURL(10,40)}" alt="Private sign-in code">
<a href="${link}">Open host controls</a>
<p>Board code <b>${game.code}</b> · <a href="${board}" rel="noreferrer" target="_blank">View standings</a></p>
</main></html>`;
writeFileSync(output, page, { flag:'wx', mode:0o600 });
console.log(board);
