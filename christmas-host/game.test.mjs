import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyAction, snapshot } from './game.mjs';
import { provision, sessions } from './session.mjs';
import { makeServer } from './server.mjs';

const id = () => randomBytes(16).toString('hex');
const action = (game, data) => ({ id: id(), code: game.code, revision: game.revision, ...data });

test('presets, custom scores, undo and reset keep each team attached to its seat', () => {
  const { game } = provision();
  const change = data => applyAction(game, action(game, data));
  assert.deepEqual(game.scores, Array(8).fill(0));
  for (const amount of [5, 10, 15, 20, 127, -4]) change({ type:'award', team:6, amount });
  assert.equal(game.scores[6], 173);
  game.names = Array(8).fill('Previous label');
  change({ type:'reset' });
  assert.deepEqual(game.scores, Array(8).fill(0));
  change({ type:'undo' });
  change({ type:'undo' });
  assert.equal(game.scores[6], 177);
  for (const host of [true, false]) {
    assert.deepEqual(snapshot(game,host).names, Array.from({length:8}, (_,i) => 'Team '+(i+1)));
  }
  assert.equal(snapshot(game,true).scores[6], 177);
  assert.deepEqual(game.scores.filter(Boolean), [177]);
});

test('rejects malformed operations without changing the previous result', () => {
  const { game } = provision();
  const before = structuredClone(game);
  for (const data of [
    { type:'award', team:-1, amount:10 }, { type:'award', team:8, amount:10 },
    ...[0, 1.5, 10000, -10000, null, '20'].map(amount => ({ type:'award', team:1, amount })),
    { type:'undo' }, { type:'reset' }, { type:'rename', names:[] },
    { type:'rename', names:Array.from({length:8}, (_,i) => 'Label '+i) }
  ]) {
    assert.throws(() => applyAction(game, action(game, data)), { status:400 });
    assert.deepEqual(game, before);
  }
});

test('read-only snapshots exclude host data and history', () => {
  const { game } = provision();
  assert.deepEqual(Object.keys(snapshot(game, false)).sort(), ['code','names','revision','scores']);
});

test('host sign-in on HTTPS uses a secure, first-party, browser-only cookie', () => {
  const { game, pass } = provision();
  const auth = sessions('https://example.org', () => game);
  let checked = false;
  auth.signIn({ setHeader(name, value) {
    checked = name === 'Set-Cookie' && value.startsWith('__Host-') && value.includes('; Secure')
      && value.includes('; HttpOnly') && value.includes('; SameSite=Strict') && value.includes('; Path=/');
  } }, pass);
  assert.ok(checked);
});

async function fixture(t, shared = false, gifts = false) {
  const directory = mkdtempSync(join(tmpdir(), 'games-test-'));
  const { game, pass } = provision();
  const { game:other, pass:otherPass } = provision();
  for (const source of [game, other]) writeFileSync(join(directory, source.code+'.json'), JSON.stringify(source));
  const origin = 'https://example.org';
  let server, base;
  async function start() {
    server = makeServer({ directory, origin, gifts, sharedCode:shared ? game.code : undefined });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port;
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => { await stop(); rmSync(directory, { recursive:true }); });
  async function request(path, data, headers = {}) {
    // Only exercise the ephemeral local listener. Send the production Host header.
    const { request } = await import('node:http');
    return new Promise((resolve, reject) => {
      const req = request(base + path, {
        method: data ? 'POST' : 'GET',
        headers: { host:'example.org', origin, 'content-type':'application/json', ...headers }
      }, res => {
        let body = '';
        res.setEncoding('utf8').on('data', chunk => body+=chunk).on('end', () => {
          resolve({ status:res.statusCode, data:JSON.parse(body), cookie:res.headers['set-cookie']?.[0].split(';')[0] });
        });
      });
      req.on('error', reject);
      req.end(data ? JSON.stringify(data) : undefined);
    });
  }
  const { cookie } = await request('/api/start', { pass:gifts ? 'shared' : pass });
  assert.ok(cookie);
  return { game, other, otherPass, request, cookie, retire:() => rmSync(join(directory,game.code+'.json')), restart:async () => { await stop(); await start(); } };
}

test('viewers, other rooms and foreign origins cannot change a score', async t => {
  const { game, request, other, cookie } = await fixture(t);
  const award = action(game, { type:'award', team:1, amount:10 });
  assert.equal((await request('/api/start', { pass:game.code })).status, 403);
  assert.equal((await request('/api/host', award)).status, 403);
  assert.equal((await request('/api/host', { ...award, code:other.code }, {cookie})).status, 403);
  assert.equal((await request('/api/host', award, {cookie,origin:'https://elsewhere.example'})).status, 403);
  assert.equal((await request('/api/host', award, {cookie,host:'elsewhere.example'})).status, 403);
  assert.equal((await request('/api/host', award, {cookie,'content-type':'text/plain'})).status, 415);
  assert.equal((await request('/api/host', { data:'x'.repeat(5000) }, {cookie})).status, 413);
  assert.equal((await request('/server.mjs')).status, 404);
  assert.equal((await request('/api/board/'+game.code)).data.revision, 0);
});

test('racing tabs, lost replies, restart and undo do not double count', async t => {
  const { game, request, cookie, restart } = await fixture(t);
  const post = change => request('/api/host', change, {cookie});
  const first = action(game, { type:'award', team:4, amount:20 });
  const second = { ...first, id:id() };
  const results = await Promise.all([post(first), post(second)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
  const saved = results[0].status === 200 ? first : second;
  await restart();
  assert.equal((await post(saved)).data.revision, 1);
  const view = (await request('/api/board/'+game.code)).data;
  assert.equal(view.scores[4], 20);
  assert.equal((await post(action(view, {type:'undo'}))).data.scores[4], 0);
  assert.equal((await post(saved)).data.scores[4], 0);
});

test('a retired game no longer grants a session', async t => {
  const { game, request, cookie, retire } = await fixture(t);
  retire();
  assert.equal((await request('/api/host', null, {cookie})).data, null);
  assert.equal((await request('/api/host', action(game, {type:'reset'}), {cookie})).status, 403);
  assert.equal((await request('/api/start', {pass:game.code+'.'+'0'.repeat(64)})).status, 403);
  assert.equal((await request('/api/start', {pass:'shared'})).status, 403);
});

test('shared phone entry is opt-in, limited to one board and resumable after restart', async t => {
  const { game, other, request, restart } = await fixture(t, true);
  const join = async () => {
    const result = await request('/api/start', {pass:'shared'}, {'content-type':'application/json; charset=utf-8'});
    assert.equal(result.data.shared, true);
    return result.cookie;
  };
  assert.equal((await request('/api/board/'+game.code+'?ref=game')).data.code, game.code);
  const cookie = await join();
  assert.ok(cookie);
  const add = { type:'award', team:0, amount:5 };
  assert.equal((await request('/api/host', action(other, add), {cookie})).status, 403);
  assert.equal((await request('/api/host', action(game, add), {cookie})).status, 200);
  await restart();
  assert.equal((await request('/api/host', action(game, add), {cookie})).status, 403);
  assert.equal((await request('/api/host', null, {cookie})).data, null);
  const resumed = (await request('/api/host', null, {cookie:await join()})).data;
  assert.equal(resumed.scores[0], 5);
  assert.equal(resumed.shared, true);
});

test('White Elephant starts at one, rejects skips and saves one change per revision', async t => {
  const { request, cookie, restart, game, otherPass } = await fixture(t, true, true);
  const oldCookie = '__Host-christmas=' + otherPass;
  const wrong = await request('/api/host', null, {cookie:oldCookie});
  assert.ok(wrong.status === 200 && wrong.data === null);
  assert.equal((await request('/api/host', {delta:1, revision:0}, {cookie:oldCookie})).status, 403);
  const read = async () => (await request('/api/gift')).data;
  const post = (delta, revision=0, grant=cookie) => request('/api/host', {delta, revision}, {cookie:grant});
  assert.deepEqual(await read(), {number:1, revision:0});
  assert.equal((await request('/api/board/'+game.code)).status, 404);
  assert.equal((await request('/api/host', {delta:1, revision:0})).status, 403);
  assert.equal((await post(-1)).status, 400);
  assert.equal((await post(2)).status, 400);
  const updates = await Promise.all([post(1), post(1)]);
  assert.deepEqual(updates.map(r=>r.status).sort(), [200,409]);
  await restart();
  assert.deepEqual(await read(), {number:2, revision:1});
  const joined = await request('/api/start', {pass:'shared'});
  assert.equal((await post(-1, 1, joined.cookie)).data.number, 1);
});
