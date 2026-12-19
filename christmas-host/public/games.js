import { decorate } from './art.js';

const $ = id => document.getElementById(id);
const isHost = location.pathname.endsWith('/host');
const seatOrder = [0,1,2,3,4,5,6,7];
const medals = ['#f6b842','#d5dde1','#e2a16a'];
const mark = id => `<svg aria-hidden="true" class="mark"><use href="marks.svg#m${id}"/></svg>`;
let selected = null;
let game;
decorate();
document.body.classList.toggle('controller', isHost);
const code = location.pathname.slice(1);
let invite = isHost && location.hash.slice(1);
if (isHost && invite) history.replaceState(null, '', '/host');
let connected = false;
let pending = null;
let timer;
let requestNumber = 0;
let formRevision;
let busy = false;

function show(screen) {
  for (const main of document.querySelectorAll('main')) main.hidden = main.id !== screen;
}

const tiles = seatOrder.map(id => {
  const element = document.createElement(isHost ? 'button' : 'li');
  if (isHost) {
    element.className = 'seat';
    element.innerHTML = `<div>${mark(id)}<span class="points"></span></div><span class="name"></span>`;
    element.onclick = () => { selected=id; render(); };
    $('seats').append(element);
  } else {
    element.innerHTML = `<span class="rank"></span>${mark(id)}<span class="name"></span><span class="points"></span>`;
    $('standings').append(element);
  }
  return element;
});

function render() {
  const sorted = [...seatOrder].sort((a,b)=>game.scores[b]-game.scores[a]);
  const hasPoints = game.scores.some(Boolean);
  for (const id of seatOrder) {
    const tile = tiles[id];
    const name = tile.querySelector('.name');
    name.textContent = game.names[id];
    name.classList.toggle('long', game.names[id].length > 14);
    const points = tile.querySelector('.points');
    points.textContent = game.scores[id];
    points.classList.toggle('large', points.textContent.length > 4);
    if (isHost) {
      tile.setAttribute('aria-pressed', selected===id);
    } else {
      const rank = sorted.findIndex(other => game.scores[id]===game.scores[other])+1;
      const badge = tile.querySelector('.rank');
      badge.textContent = hasPoints ? rank : '–';
      badge.classList.toggle('medal',hasPoints && rank<=3);
      badge.style.setProperty('--coin',medals[rank-1]||'');
      tile.classList.toggle('lead',hasPoints && rank===1);
      tile.value = rank;
    }
  }
  if (isHost) {
    $('target').textContent = selected===null ? 'Choose a team' : 'Points for '+game.names[selected];
    $('boardCode').textContent = game.code;
    $('linkHelp').textContent = game.shared ?
      'Send the display link to viewers. Anyone who opens the scorekeeper link can edit scores.' :
      'This link is view-only. Keep the host pass private so only your scorekeepers can make changes.';
    toggleControls();
  } else {
    $('standings').append(...sorted.map(id => tiles[id]));
  }
}

function toggleControls() {
  const locked = !connected || busy || !!pending;
  for (const button of document.querySelectorAll('#awards button, #custom')) {
    button.disabled = locked || selected === null;
  }
  $('undo').disabled = locked || !game?.last;
  $('manage').disabled = locked;
  $('reset').disabled = locked || !game?.scores.some(Boolean);
  for (const button of document.querySelectorAll('dialog form button[type="submit"], dialog form .primary')) {
    button.disabled = locked;
  }
}

function status(online, text) {
  connected = online;
  const label = $(isHost ? 'connection' : 'status');
  label.textContent = text || (online ? (isHost ? 'Live' : 'Live standings') : 'Reconnecting…');
  label.classList.toggle('warning', !online);
  toggleControls();
}

function message(text, warning = false) {
  const target = !$('setup').hidden ? $('message') : $('panel').open ? $('problem') : $('receipt');
  target.textContent = text;
  target.classList.toggle('warning', warning);
}

async function api(path, data) {
  const options = { cache: 'no-store', signal: AbortSignal.timeout(4500) };
  if (data) Object.assign(options, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await fetch('/api/' + path, options);
  const value = await result.json();
  if (!result.ok) throw Object.assign(new Error(value.error), { status: result.status });
  return value;
}

function schedule(delay = 1100) {
  clearTimeout(timer);
  if (!document.hidden) timer = setTimeout(refresh, delay);
}

function accept(next) {
  const changed = !game || game.revision !== next.revision;
  if (game && game.code !== next.code) return deny();
  game = next;
  show(isHost ? 'host' : 'board');
  status(true);
  if (pending) {
    const saved = game.recent.includes(pending.id);
    const receipt = pending.receipt;
    pending = null;
    if (saved) $('panel').close();
    message(saved ? receipt : 'Could not confirm that change. Check the totals.', !saved);
  } else if (isHost && changed && !busy) {
    if (!$('receipt').classList.contains('warning')) $('receipt').textContent = lastAward();
  }
  if (changed) render();
  toggleControls();
  schedule();
}

function lastAward() {
  if (!game.last) return '';
  if (game.last.reset) return 'Scores reset';
  const { team, amount } = game.last;
  return game.names[team] + ' ' + (amount > 0 ? '+' : '') + amount + ' · ' + game.scores[team] + ' total';
}

function deny() {
  clearTimeout(timer);
  $('panel').close();
  status(false, 'Locked');
  message('Host access lost. Reopen the scorekeeper link.', true);
}

async function refresh() {
  if (busy || document.hidden) return;
  const current = ++requestNumber;
  try {
    if (invite) {
      await api('start', { pass:invite });
      invite = null;
    }
    const next = await api(isHost ? 'host' : 'board/' + code);
    if (current !== requestNumber) return;
    if (next) return accept(next);
    if (isHost) {
      await api('start', {pass:'shared'});
      const shared = await api('host');
      if (current !== requestNumber) return;
      if (shared) return accept(shared);
    }
    if (game) return deny();
    $('start').hidden = false;
    message('');
  } catch (error) {
    if (current !== requestNumber) return;
    if (isHost && (error.status === 403 || error.status === 404)) {
      if (game) return deny();
      show('setup');
      $('start').hidden = false;
      return message(invite ? 'Invalid host pass. Scan the correct pass to retry.' : '', !!invite);
    }
    if (!game && error.status === 404) return join(error.message);
    if (!game) message('Cannot reach the game. Retrying…', true);
    status(false);
    schedule(1600);
  }
}

async function submit(change, receipt, revision = game.revision) {
  if (!connected || busy || pending) return;
  busy = true;
  ++requestNumber;
  clearTimeout(timer);
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
  pending = { id, receipt };
  status(true, 'Saving…');
  message('');
  try {
    const next = await api('host', { ...change, id, revision, code: game.code });
    accept(next);
  } catch (error) {
    if (error.status && error.status < 500) {
      pending = null;
      if (error.status === 403) {
        if (!game.shared) return deny();
        $('panel').close();
        status(false, 'Reconnecting…');
        message('Score not saved. Check the totals, then try again.', true);
        schedule(100);
        return;
      }
      if (error.status === 409) $('panel').close();
      message(error.message, true);
    } else {
      message('Checking whether your change was saved…', true);
    }
    status(false, 'Checking…');
    schedule(100);
  } finally {
    busy = false;
    toggleControls();
  }
}

function join(error = '') {
  show('setup');
  $('join').hidden = false;
  $('start').hidden = true;
  message(error, !!error);
}

$('joinForm').onsubmit = event => {
  event.preventDefault();
  const entered = $('code').value.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(entered)) return message('Enter the six characters from the host’s phone.', true);
  location.assign('/' + entered);
};


function openPanel(id, title) {
  formRevision = game.revision;
  $('dialogTitle').textContent = title;
  $('problem').textContent = '';
  for (const section of $('panel').querySelectorAll('section,form')) section.hidden = section.id !== id;
  if (!$('panel').open) $('panel').showModal();
  $('panel').scrollTop = 0;
}

$('close').onclick = () => $('panel').close();
$('share').onclick = () => {
  $('address').textContent = location.host;
  $('bigCode').textContent = game.code;
  $('view').href = '/' + game.code;
  $('copy').textContent = 'Copy display link';
  openPanel('displayLink', 'Connect a display');
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('view').href);
    $('copy').textContent = 'Link copied';
  } catch {
    message($('view').href);
  }
};

$('manage').onclick = () => {
  $('fields').replaceChildren(...game.names.map((name,id) => {
    const label = document.createElement('label');
    label.innerHTML = mark(id);
    const input = document.createElement('input');
    input.value = name;
    input.setAttribute('aria-label', 'Team '+(id+1));
    input.maxLength = 22;
    input.required = true;
    label.append(input);
    return label;
  }));
  openPanel('names', 'Team names');
};
$('names').onsubmit = event => {
  event.preventDefault();
  const names = [...$('fields').querySelectorAll('input')].map(input => input.value);
  submit({type:'rename', names}, 'Team names saved', formRevision);
};
$('reset').onclick = () => openPanel('confirmReset', 'Reset all scores?');
$('confirmReset').onsubmit = event => {
  event.preventDefault();
  submit({type:'reset'}, 'Scores reset · Undo to restore', formRevision);
};

function award(amount, revision) {
  if (selected === null) return;
  const delta = amount > 0 ? '+' + amount : String(amount);
  const receipt = game.names[selected] + ' ' + delta + ' · ' + (game.scores[selected] + amount) + ' total';
  submit({type:'award', team:selected, amount}, receipt, revision);
}
for (const button of $('awards').children) {
  button.onclick = event => { if (event.detail < 2) award(Number(button.textContent)); };
}
$('custom').onclick = () => {
  $('value').value = '';
  openPanel('amount', 'Points for ' + game.names[selected]);
  $('value').focus();
};
$('amount').onsubmit = event => {
  event.preventDefault();
  const amount = Number($('value').value);
  if (!amount) return message('Enter at least 1 point.', true);
  award(event.submitter === $('subtract') ? -amount : amount, formRevision);
};
$('undo').onclick = event => {
  if (event.detail > 1) return;
  const { team, amount, reset } = game.last;
  submit({type:'undo'}, reset ? 'Scores restored' :
    'Undid ' + (amount > 0 ? '+' : '') + amount + ' for ' + game.names[team]);
};

$('expand').hidden = !document.fullscreenEnabled;
$('expand').onclick = async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch { $('expand').hidden = true; }
};
document.onfullscreenchange = () => {
  const title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  $('expand').title = title;
  $('expand').setAttribute('aria-label', title);
};

show('setup');
if (!code) join();
else {
  refresh();
  window.addEventListener('offline', () => status(false, 'Offline'));
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(timer);
      status(false, 'Checking…');
    } else refresh();
  });
}
