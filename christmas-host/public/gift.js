import { decorate } from './art.js';

const $ = id => document.getElementById(id);
const host = location.pathname === '/host';
let current;
let busy = false;
let cookiesBlocked = false;
let conflictRevision;
let ready = false;
let timer;
let request = 0;
let lastTap = -Infinity;

decorate();
document.body.classList.toggle('host',host);
$('remote').hidden = !host;
$('expand').hidden = host || !document.fullscreenEnabled;
$('expand').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
};

function controls(enabled, message) {
  ready = enabled;
  $('next').disabled = !enabled;
  $('previous').disabled = !enabled || current?.number === 1;
  $('notice').textContent = message;
}

function display(state, message = '') {
  current = state;
  $('gift').textContent = state.number;
  $('gift').classList.toggle('wide', state.number >= 100);
  controls(true, message);
}

async function api(path, data) {
  const options = { cache:'no-store', signal:AbortSignal.timeout(4500) };
  if (data) Object.assign(options, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const response = await fetch('/api/'+path, options);
  if (!response.ok && response.status !== 409) throw new Error('Disconnected');
  return { state:await response.json(), conflict:response.status === 409 };
}

function schedule() {
  clearTimeout(timer);
  if (!cookiesBlocked && !document.hidden && navigator.onLine) timer = setTimeout(refresh, 750);
}

async function refresh() {
  if (busy || cookiesBlocked || document.hidden || !navigator.onLine) return;
  const sequence = ++request;
  try {
    let { state } = await api(host ? 'host' : 'gift');
    if (host && !state) {
      await api('start', {pass:'shared'});
      state = (await api('host')).state;
      if (sequence !== request) return;
      if (!state) {
        cookiesBlocked = true;
        controls(false, 'Allow cookies and reload to use the remote.');
        return;
      }
    }
    if (sequence === request) {
      display(state, conflictRevision === state.revision ? 'Another host changed the number.' : '');
    }
  } catch {
    if (sequence === request) controls(false, 'Reconnecting…');
  } finally {
    if (sequence === request) schedule();
  }
}

async function step(delta) {
  if (!ready || busy || performance.now() - lastTap < 300) return;
  lastTap = performance.now();
  busy = true;
  clearTimeout(timer);
  request++;
  controls(false, 'Saving…');
  try {
    const { state, conflict } = await api('host', {revision:current.revision, delta});
    conflictRevision = conflict ? state.revision : undefined;
    display(state, conflict ? 'Another host changed the number.' : '');
  } catch {
    controls(false, 'Checking the current gift…');
  } finally {
    busy = false;
    schedule();
  }
}

$('next').onclick = () => step(1);
$('previous').onclick = () => step(-1);
window.addEventListener('offline', () => {
  clearTimeout(timer);
  request++;
  controls(false, 'Offline');
});
window.addEventListener('online', refresh);
document.addEventListener('visibilitychange', () => {
  if (cookiesBlocked) return;
  if (document.hidden) {
    clearTimeout(timer);
    controls(false, 'Checking…');
  } else refresh();
});
refresh();
