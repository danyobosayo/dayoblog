/* ==========================================================================
   BIBLE STUDY JEOPARDY! — game engine
   ========================================================================== */

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const SAVE_KEY = "potluck-jeopardy-v2";
const LAYOUT_KEY = "potluck-jeopardy-layout-v2";
const versionKey = (base) => selectedVersion === "thanksgiving" ? base : `${base}-${selectedVersion}`;

/* Every category from every round, in one flat pool. The board is just a list
   of pool ids per round, which is what lets you move a Double Jeopardy
   category onto board one mid-game.

   Ids come from the title rather than the position, so reordering categories
   in questions.js doesn't silently repoint a saved layout at the wrong one. */
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

let GAME;
let POOL = [];

const poolById = (id) => POOL.find((p) => p.id === id);

function defaultLayout() {
  const layout = {};
  GAME.rounds.forEach((_, ri) =>
    (layout[ri] = POOL.filter((p) => p.home === ri).map((p) => p.id)));
  return layout;
}

/* The board arrangement is remembered separately from the game, so starting a
   fresh game from the team screen doesn't throw away a layout you set up. */
function saveLayout() {
  try { localStorage.setItem(versionKey(LAYOUT_KEY), JSON.stringify(S.layout)); } catch (e) { /* noop */ }
}

function loadLayout() {
  try {
    const raw = localStorage.getItem(versionKey(LAYOUT_KEY));
    if (!raw) return null;
    const l = JSON.parse(raw);
    // ignore anything referring to categories that no longer exist
    const ok = GAME.rounds.every((_, ri) =>
      Array.isArray(l[ri]) && l[ri].every((id) => poolById(id)));
    if (!ok) return null;
    // Migrate the old default while keeping deliberately customized boards.
    if (selectedVersion === "thanksgiving") {
      const defaults = defaultLayout();
      const oldRound2 = defaults[1].map(id => id === "sing-it-back" ? "pairs-in-scripture" : id);
      if (JSON.stringify(l[0]) === JSON.stringify(defaults[0]) &&
          JSON.stringify(l[1]) === JSON.stringify(oldRound2)) return defaults;
    }
    return l;
  } catch (e) { return null; }
}

function forgetLayout() {
  try { localStorage.removeItem(versionKey(LAYOUT_KEY)); } catch (e) { /* noop */ }
}
const PALETTE = ["#4dd2ff", "#ff6b8a", "#7ee787", "#ffb04d", "#c9a3ff", "#ffe071", "#67e8d2", "#ffa1d4", "#9daaff", "#d5e981"];
const DEFAULT_NAMES = PALETTE.map((_, i) => `Team ${i + 1}`);

/* ==========================================================================
   STATE
   ========================================================================== */

let S = null;          // the live game state
let history = [];      // undo snapshots
let clue = null;       // the clue currently on screen (transient, not persisted)
let timer = null;      // { id, left, total, paused }

function freshState(teams, settings) {
  return {
    teams,
    settings,
    boardRevision: GAME.revision,
    round: 0,
    activeTeam: 0,
    layout: loadLayout() || defaultLayout(),   // round -> [pool id, ...] — the columns on that board
    used: {},          // "catId-row" -> true
    dd: {},            // round -> ["catId-row", ...]
    ddHit: {},         // "catId-row" -> true (already played, for the ★)
    finalIndex: 0,
    final: null,       // { wagers: {}, results: {} }
    phase: "board",    // board | final | results
  };
}

function defaultSettings() {
  return {
    timer: false,
    timerSecs: 20,
    penalty: true,
    dailyDoubles: true,
    sound: true,
    strictTurns: false,
    autoTurn: true,
  };
}

/* ==========================================================================
   PERSISTENCE
   ========================================================================== */

function save() {
  try { localStorage.setItem(versionKey(SAVE_KEY), JSON.stringify(S)); } catch (e) { /* private mode */ }
}
function load() {
  try {
    const raw = localStorage.getItem(versionKey(SAVE_KEY));
    const state = raw ? JSON.parse(raw) : null;
    return state && GAME && state.boardRevision === GAME.revision ? state : null;
  } catch (e) { return null; }
}
function wipe() {
  try { localStorage.removeItem(versionKey(SAVE_KEY)); } catch (e) { /* noop */ }
}

/* ==========================================================================
   UNDO
   ========================================================================== */

function snapshot(label) {
  history.push({ label, state: JSON.parse(JSON.stringify(S)) });
  if (history.length > 60) history.shift();
}

function undo() {
  const prev = history.pop();
  if (!prev) return toast("Nothing left to undo");
  closeClue(true);
  S = prev.state;
  save();
  startFromState();
  toast(prev.label ? `Undid: ${prev.label}` : "Undone");
}

/* ==========================================================================
   HELPERS
   ========================================================================== */

const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString();
const key = (catId, row) => `${catId}-${row}`;
const roundOf = (i) => GAME.rounds[i];
const colsOf = (r) => (S.layout && S.layout[r]) || [];
const hasFinal = () => GAME.finals.length > 0;
const clueRows = (round, id) => Math.min(roundOf(round).values.length, poolById(id)?.clues.length || 0);

function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 300);
  }, 2200);
}

function clueCount(r) {
  return colsOf(r).reduce((total, id) => total + clueRows(r, id), 0);
}
function usedCount(r) {
  let n = 0;
  colsOf(r).forEach((id) => {
    for (let row = 0; row < clueRows(r, id); row++) if (S.used[key(id, row)]) n++;
  });
  return n;
}
function boardExhausted() {
  return usedCount(S.round) >= clueCount(S.round);
}

/* Pick Daily Double squares. Real Jeopardy skews them toward the bottom rows. */
function rollDailyDoubles(r) {
  const round = roundOf(r);
  const ids = colsOf(r);
  let weighted = [];
  ids.forEach((id) => {
    for (let row = 0; row < clueRows(r, id); row++) {
      // row 0 is nearly never a DD; deeper rows are far more likely
      const weight = [1, 3, 5, 6, 5][row] ?? 3;
      for (let w = 0; w < weight; w++) weighted.push({ id, row });
    }
  });

  const picks = [];
  const want = Math.min(round.dailyDoubles || 0, ids.length);
  while (picks.length < want && weighted.length) {
    const pick = weighted[Math.floor(Math.random() * weighted.length)];
    picks.push(key(pick.id, pick.row));
    weighted = weighted.filter(candidate => candidate.id !== pick.id);
  }
  S.dd[r] = picks;
}

function isDD(r, catId, row) {
  return S.settings.dailyDoubles && (S.dd[r] || []).includes(key(catId, row));
}

/* ==========================================================================
   SETUP SCREEN
   ========================================================================== */

let setupTeamCount = 2;

function renderSetupTeams() {
  const wrap = $("#team-inputs");
  const existing = {};
  $$(".team-row input", wrap).forEach((inp, i) => { existing[i] = inp.value; });

  wrap.innerHTML = "";
  for (let i = 0; i < setupTeamCount; i++) {
    const row = document.createElement("div");
    row.className = "team-row";
    row.style.setProperty("--tc", PALETTE[i]);
    row.style.animationDelay = i * 55 + "ms";
    row.innerHTML = `
      <span class="swatch"></span>
      <input type="text" maxlength="22" aria-label="Team ${i + 1} name">
      <span class="captain-seat-status" hidden>Joined</span>
      <span class="captain-seat-move" data-seat="${i}" hidden>
        <span class="captain-seat-number">#${i + 1}</span>
        <button type="button" data-step="-1" aria-label="Swap team ${i + 1} with the previous seat">↑</button>
        <button type="button" data-step="1" aria-label="Swap team ${i + 1} with the next seat">↓</button>
      </span>`;
    const inp = row.querySelector("input");
    inp.placeholder = DEFAULT_NAMES[i];
    inp.value = existing[i] ?? "";
    wrap.appendChild(row);
  }
}

function initSetup() {
  renderSetupTeams();
  initHowToPlay(() => ({
    double: $("#opt-dd").checked && Boolean(GAME?.rounds.some(round => round.dailyDoubles)),
    final: Boolean(GAME?.finals.length),
  }));

  $("#team-count-seg").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-n]");
    if (!btn) return;
    setupTeamCount = +btn.dataset.n;
    $$("#team-count-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    renderSetupTeams();
    SFX.select();
  });

  $("#btn-resume").addEventListener("click", () => {
    const saved = load();
    if (!saved?.teams || captainLobby.active) return;
    S = saved;
    if (!S.settings) S.settings = defaultSettings();
    SFX.setEnabled(S.settings.sound);
    SFX.unlock();
    startFromState();
  });
  $("#btn-start").addEventListener("click", startNewGame);
}

function configureVersion() {
  const version = JEOPARDY_VERSIONS[selectedVersion];
  GAME = version.board;
  POOL = (GAME?.rounds || []).flatMap((round, home) =>
    round.categories.map(category => ({ ...category, id: category.id || slug(category.title), home })));
  for (const category of GAME?.optionalCategories || []) {
    POOL.push({ ...category, id: category.id || slug(category.title) });
  }

  $("#btn-start").disabled = !GAME && selectedVersion !== "custom";
  $("#btn-start").textContent = !GAME && selectedVersion === "custom" ? "Build a board" : "Start Game";
  $("#captain-open").disabled = !GAME || captainLobby.active;
  const saved = load();
  const resume = $("#btn-resume");
  resume.classList.toggle("hidden", !saved?.teams);
  if (saved?.teams) resume.textContent = `Resume saved game (${saved.teams.map(team => team.name).join(" vs ")})`;

  $("#set-round").setOptions((GAME?.rounds || []).map((round, index) => [index, round.name]));
}

async function startNewGame() {
  if (!GAME) {
    if (selectedVersion === "custom") await openCustomBoardBuilder();
    return;
  }
  if (captainLobby.active && !(await captainLobby.prepare())) return;
  const names = $$(".team-row input").map((inp, i) => inp.value.trim() || DEFAULT_NAMES[i]);
  const teams = names.map((name, i) => ({ name, color: PALETTE[i], score: 0 }));

  const settings = {
    timer: $("#opt-timer").checked,
    timerSecs: Math.max(5, +$("#opt-timer-secs").value || 20),
    penalty: $("#opt-penalty").checked,
    dailyDoubles: $("#opt-dd").checked,
    sound: $("#opt-sound").checked,
    strictTurns: $("#opt-freeforall").checked,
    autoTurn: true,
  };

  S = freshState(teams, settings);
  history = [];
  GAME.rounds.forEach((_, index) => rollDailyDoubles(index));
  if (hasFinal()) S.finalIndex = Math.floor(Math.random() * GAME.finals.length);

  SFX.setEnabled(settings.sound);
  SFX.unlock();
  save();
  startFromState();
  splashRound(roundOf(0).name, "Pick a square to begin");
}

function startFromState() {
  document.body.dataset.view = S.phase === "results" ? "results"
    : S.phase === "final" ? "final" : "board";
  renderAll();
  if (S.phase === "final") renderFinal();
  if (S.phase === "results") renderResults();
}

/* ==========================================================================
   BOARD
   ========================================================================== */

let lastBoardShown = null;   // which round the cascade last played for

function renderBoard() {
  const round = roundOf(S.round);
  const ids = colsOf(S.round);
  const board = $("#board");
  board.style.setProperty("--cols", Math.max(1, ids.length));
  board.style.setProperty("--rows", round.values.length);
  board.innerHTML = "";

  // Only cascade the tiles in when a board is genuinely new, otherwise the
  // whole grid re-animates after every single clue.
  const intro = lastBoardShown !== S.round;
  board.classList.toggle("intro", intro);
  lastBoardShown = S.round;

  ids.forEach((id, c) => {
    const cat = poolById(id);
    if (!cat) return;
    const el = document.createElement("div");
    el.className = "cat";
    el.style.animationDelay = c * 70 + "ms";
    el.textContent = cat.title;
    el.style.gridColumn = c + 1;
    el.style.gridRow = 1;
    board.appendChild(el);
  });

  ids.forEach((id, c) => {
    round.values.forEach((val, row) => {
      if (row >= clueRows(S.round, id)) return;
      const k = key(id, row);
      const tile = document.createElement("button");
      tile.className = "tile" + (S.used[k] ? " used" : "") + (S.ddHit[k] ? " was-dd" : "");
      tile.style.gridColumn = c + 1;
      tile.style.gridRow = row + 2;
      tile.style.setProperty("--d", 380 + (c * 5 + row) * 26 + "ms");
      tile.dataset.cat = id;
      tile.dataset.c = c;
      tile.dataset.row = row;
      tile.setAttribute("aria-label", `${poolById(id).title}, $${val}`);
      tile.innerHTML = `<span class="amt">$${val}</span>`;
      if (!S.used[k]) tile.addEventListener("click", () => openClue(id, row, tile));
      else {
        tile.tabIndex = -1;
        tile.setAttribute("aria-disabled", "true");
      }
      board.appendChild(tile);
    });
  });

  $("#round-name").textContent = round.name;
  const done = usedCount(S.round);
  const total = clueCount(S.round);
  $("#round-progress").textContent = `${done} of ${total} played`;
  $("#round-meter").max = Math.max(1, total);
  $("#round-meter").value = done;

  const exhausted = boardExhausted();
  const nextBtn = $("#btn-next-round");
  nextBtn.classList.toggle("hidden", !exhausted);
  const next = roundOf(S.round + 1);
  nextBtn.textContent = next ? `On to ${next.name} →` : hasFinal() ? "On to Final Jeopardy! →" : "See the results →";

  renderTurnHint(exhausted);
}

function renderTurnHint(exhausted) {
  const hint = $("#turn-hint");
  if (exhausted) {
    hint.innerHTML = "Board cleared!";
  } else {
    const t = S.teams[S.activeTeam];
    hint.innerHTML = t ? `Board control: <b>${escapeHtml(t.name)}</b>` : "";
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

/* ==========================================================================
   PODIUMS
   ========================================================================== */

function renderPodiums() {
  const wrap = $("#podiums");
  const focusedTeam = wrap.contains(document.activeElement) ? document.activeElement.dataset.team : undefined;
  wrap.innerHTML = "";
  S.teams.forEach((t, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "podium" + (i === S.activeTeam ? " active" : "");
    el.setAttribute("aria-pressed", String(i === S.activeTeam));
    el.style.setProperty("--tc", t.color);
    el.style.setProperty("--d", i * 70 + "ms");
    el.dataset.team = i;
    el.innerHTML = `
      <span class="podium-name">${escapeHtml(t.name)}</span>
      <span class="podium-score${t.score < 0 ? " neg" : ""}">${money(t.score)}</span>`;
    el.addEventListener("click", () => {
      if (clue) return;
      snapshot("turn change");
      S.activeTeam = i;
      save();
      renderPodiums();
      renderTurnHint(boardExhausted());
      SFX.select();
    });
    wrap.appendChild(el);
    if (el.dataset.team === focusedTeam) el.focus({ preventScroll: true });
  });
}

/* Animate a score change: rolling number + floating delta + flash. */
function applyScore(teamIndex, delta, label) {
  const t = S.teams[teamIndex];
  if (!t) return;
  snapshot(label || `${delta > 0 ? "+" : ""}${delta} to ${t.name}`);
  const from = t.score;
  t.score += delta;
  save();

  const podium = $(`.podium[data-team="${teamIndex}"]`);
  if (podium) {
    podium.classList.remove("flash-good", "flash-bad");
    void podium.offsetWidth;
    podium.classList.add(delta >= 0 ? "flash-good" : "flash-bad");

    const d = document.createElement("span");
    d.className = "delta " + (delta >= 0 ? "up" : "down");
    d.textContent = (delta >= 0 ? "+" : "−") + "$" + Math.abs(delta).toLocaleString();
    podium.appendChild(d);
    setTimeout(() => d.remove(), 1200);

    rollNumber(podium.querySelector(".podium-score"), from, t.score);
  }
  renderScoreEditor();
}

function rollNumber(el, from, to) {
  if (!el) return;
  const dur = 620;
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    const v = Math.round(from + (to - from) * eased);
    el.textContent = money(v);
    el.classList.toggle("neg", v < 0);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ==========================================================================
   CLUE — open / animate / resolve
   ========================================================================== */

function openClue(catId, row, tileEl) {
  if (clue) return;
  const round = roundOf(S.round);
  const cat = poolById(catId);
  const k = key(catId, row);
  if (!cat || !cat.clues[row] || S.used[k]) return;

  const data = cat.clues[row];
  const dd = isDD(S.round, catId, row);

  clue = {
    catId, row, k, tileEl,
    cat: cat.title,
    value: round.values[row],
    q: data.q, a: data.a, note: data.note || "",
    image: data.image || null,
    media: data.media || null,
    mediaPending: data.mediaPending ? "Host plays this clip separately." : "",
    seconds: data.seconds || null,
    dd,
    wager: null,
    buzzed: null,
    buzzId: String(Date.now()) + "-" + Math.random().toString(36).slice(2),
    queue: [],
    openForBuzz: false,
    lockedOut: [],
    revealed: false,
    resolved: false,
    awardedTo: null,   // team that answered correctly, if any
    touched: false,    // whether this clue already pushed an undo snapshot
  };

  SFX.select();
  zoomFromTile(tileEl, () => {
    if (dd) showDailyDouble();
    else showClueBody();
  });
}

const clueTravelMs = 220;

function tileTransform(card, tile) {
  const r = tile.getBoundingClientRect();
  if (!r.width || !card.offsetWidth) return null;
  return `translate(${r.left - card.offsetLeft}px, ${r.top - card.offsetTop}px) scale(${r.width / card.offsetWidth}, ${r.height / card.offsetHeight})`;
}

// Lay out the full clue once, then move it from the selected tile.
function zoomFromTile(tileEl, done) {
  const layer = $("#clue-layer");
  const card = $("#clue-card");
  const opening = clue;

  $("#clue-body").classList.remove("show");
  $("#dd-splash").classList.remove("show");
  $("#wager-panel").classList.remove("show");
  $("#answer-box").classList.remove("show");
  $("#timer-strip").style.display = "none";

  card.classList.remove("animating");
  card.style.setProperty("--clue-travel", clueTravelMs + "ms");

  layer.classList.add("open");
  layer.setAttribute("aria-hidden", "false");
  tileEl.classList.add("launching");

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    card.style.transform = "";
    done();
    return;
  }

  card.style.transform = tileTransform(card, tileEl) || "";
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (clue !== opening) return;
      card.classList.add("animating");
      card.style.transform = "";
      setTimeout(() => { if (clue === opening) done(); }, clueTravelMs);
    });
  });
}

let clueFitFrame;

function scheduleClueFit() {
  if (clueFitFrame != null) return;
  clueFitFrame = requestAnimationFrame(() => {
    clueFitFrame = null;
    const body = $("#clue-body");
    if (!clue || !body.clientHeight) return;

    const prompt = $("#clue-text");
    const fits = () => body.scrollHeight <= body.clientHeight;
    prompt.style.fontSize = "";
    if (fits()) return;

    // Use the largest size that fits with the host controls and answer in view.
    let largest = parseFloat(getComputedStyle(prompt).fontSize);
    let smallest = Math.min(largest, parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.125);
    prompt.style.fontSize = smallest + "px";
    if (!fits()) return; // The clue stays readable and the card can scroll.

    while (largest - smallest > .5) {
      const size = (smallest + largest) / 2;
      prompt.style.fontSize = size + "px";
      if (fits()) smallest = size;
      else largest = size;
    }
    prompt.style.fontSize = smallest + "px";
  });
}

function showClueBody() {
  const body = $("#clue-body");
  $("#clue-cat").textContent = clue.cat;
  $("#clue-val").textContent = clue.dd
    ? "DAILY DOUBLE · " + money(clue.wager || 0)
    : "$" + clue.value.toLocaleString();
  const prompt = $("#clue-text");
  prompt.style.fontSize = "";
  prompt.textContent = clue.q;
  $("#clue-media-pending").textContent = clue.mediaPending;
  $("#clue-media-pending").classList.toggle("hidden", !clue.mediaPending);
  const image = $("#clue-image");
  image.classList.toggle("hidden", !clue.image);
  if (clue.image) { image.src = clue.image.src; image.alt = clue.image.alt; }
  else { image.removeAttribute("src"); image.alt = ""; }
  $("#answer-text").textContent = clue.a;
  $("#answer-note").textContent = clue.note;
  $("#answer-box").classList.remove("show");

  body.classList.add("show");
  body.scrollTop = 0;
  clue.openForBuzz = !clue.media || Boolean(clue.media.buzzDuringPlayback);
  startMedia(clue.media);
  renderBuzzRow();
  renderClueActions();
  // Start the optional countdown whenever this clue first accepts buzzes.
  if (clue.openForBuzz) startTimer();
}

function showDailyDouble() {
  const splash = $("#dd-splash");
  splash.classList.add("show");
  SFX.dailyDouble();
  S.ddHit[clue.k] = true;

  setTimeout(() => {
    splash.classList.remove("show");
    showWagerPanel();
  }, 2100);
}

function showWagerPanel() {
  const panel = $("#wager-panel");
  const team = S.teams[S.activeTeam];
  const maxBoard = Math.max(...roundOf(S.round).values);
  const max = Math.max(team.score, maxBoard);
  const min = 100;

  panel.style.setProperty("--tc", team.color);
  $("#wager-team").textContent = team.name;
  $("#wager-range").textContent = `Between ${money(min)} and ${money(max)} — current score ${money(team.score)}`;

  const input = $("#wager-input");
  input.min = min; input.max = max;
  input.value = Math.min(max, clue.value);

  const quick = $("#wager-quick");
  quick.innerHTML = "";
  const options = [
    ["$" + clue.value, clue.value],
    ["Half", Math.max(min, Math.round(max / 2 / 100) * 100)],
    ["Max — " + money(max), max],
  ];
  options.forEach(([label, val]) => {
    if (val < min || val > max) return;
    const b = document.createElement("button");
    b.textContent = label;
    b.addEventListener("click", () => { input.value = val; SFX.select(); });
    quick.appendChild(b);
  });

  panel.classList.add("show");
  setTimeout(() => input.select(), 260);

  const go = () => {
    let w = Math.round(+input.value || 0);
    w = Math.max(min, Math.min(max, w));
    clue.wager = w;
    panel.classList.remove("show");
    $("#wager-go").removeEventListener("click", go);
    input.removeEventListener("keydown", onKey);
    showClueBody();
  };
  const onKey = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };

  $("#wager-go").addEventListener("click", go);
  input.addEventListener("keydown", onKey);
}

/* --- buzz row --------------------------------------------------------- */

function renderBuzzRow() {
  renderBuzzStatus();
  const row = $("#buzz-row");
  row.innerHTML = "";

  // Daily Double: only the team that picked it plays.
  if (clue.dd) {
    const t = S.teams[S.activeTeam];
    const b = document.createElement("div");
    b.className = "buzz-btn on";
    b.style.setProperty("--tc", t.color);
    b.innerHTML = `${escapeHtml(t.name)} — wagering ${money(clue.wager || 0)}`;
    row.appendChild(b);
    clue.buzzed = S.activeTeam;
    return;
  }

  S.teams.forEach((t, i) => {
    const allowed = !S.settings.strictTurns || i === S.activeTeam;
    // once the clue is over (time up, or already answered) nobody can buzz,
    // so every button should visibly go dead
    // (but the team that just won it stays lit rather than greying out)
    const dead = (clue.resolved && clue.buzzed !== i)
      || clue.lockedOut.includes(i) || !allowed || !clue.openForBuzz;
    const b = document.createElement("button");
    b.className = "buzz-btn"
      + (clue.buzzed === i ? " on" : "")
      + (dead ? " out" : "");
    b.style.setProperty("--tc", t.color);
    b.innerHTML = `<span class="num">${i + 1}</span>${escapeHtml(t.name)}`;
    b.disabled = Boolean(dead);
    b.addEventListener("click", () => buzzIn(i));
    row.appendChild(b);
  });

  $$(".podium").forEach((p, i) => {
    p.classList.toggle("buzzed", clue.buzzed === i);
    p.classList.toggle("locked-out", clue.lockedOut.includes(i));
  });
}

function renderBuzzStatus() {
  const status = $("#buzz-status");
  const team = S.teams[clue.buzzed];
  if (clue.revealed || clue.resolved || clue.dd || !team) {
    status.replaceChildren();
    delete status.dataset.active;
    return;
  }
  if (status.dataset.active !== String(clue.buzzed)) {
    const label = document.createElement("strong");
    label.textContent = team.name + " is answering";
    const timer = document.createElement("span");
    timer.className = "captain-answer-timer";
    timer.setAttribute("aria-hidden", "true");
    const next = document.createElement("span");
    next.className = "captain-next";
    status.replaceChildren(label, timer, next);
    status.dataset.active = String(clue.buzzed);
  }
  const waiting = clue.queue.map(i => S.teams[i]?.name).filter(Boolean);
  status.querySelector(".captain-next").textContent = waiting.length ? "Up next: " + waiting.join(" → ") : "";
}

function buzzIn(i) {
  if (!clue || !clue.openForBuzz || clue.dd || clue.revealed || clue.resolved || !S.teams[i] || clue.lockedOut.includes(i)) return;
  if (S.settings.strictTurns && i !== S.activeTeam) return;
  if (clue.buzzed === i || clue.queue.includes(i)) return;
  if (clue.buzzed !== null) {
    clue.queue.push(i);
    renderBuzzStatus();
    return;
  }
  clue.buzzed = i;
  pauseMusicForBuzz();
  pauseTimer();
  SFX.buzzIn();
  renderBuzzRow();
  renderClueActions();
}

function renderClueActions() {
  const has = clue && clue.buzzed !== null && !clue.resolved;
  $("#btn-correct").disabled = !has;
  $("#btn-wrong").disabled = !has;
  $("#btn-reveal").classList.toggle("hidden", clue?.revealed);
  $("#btn-skip-clue").textContent = clue?.revealed ? "Back to board" : "Skip clue";
  const held = musicHeldForBuzz();
  const awaitingReveal = clipStopped && !clue?.revealed;
  const play = $("#media-play");
  play.disabled = held || Boolean(curMedia?.buzzDuringPlayback && awaitingReveal);
  play.classList.toggle("awaiting-reveal", Boolean(curMedia?.answerSrc && awaitingReveal));
  $("#media-replay").disabled = held;
  $("#media-seek").disabled = held;
  scheduleClueFit();
}

/* --- resolving -------------------------------------------------------- */

function markCorrect() {
  if (!clue || clue.buzzed === null || clue.resolved) return;
  const amount = clue.dd ? clue.wager : clue.value;
  const team = clue.buzzed;
  stopTimer();
  SFX.correct();
  applyScore(team, amount, `${S.teams[team].name} +${money(amount)}`);
  if (S.settings.autoTurn) S.activeTeam = team;
  clue.resolved = true;
  clue.touched = true;
  clue.awardedTo = team;
  revealAnswer();
}

function markWrong() {
  if (!clue || clue.buzzed === null || clue.resolved) return;
  const amount = clue.dd ? clue.wager : clue.value;
  const team = clue.buzzed;
  SFX.wrong();

  if (S.settings.penalty) {
    applyScore(team, -amount, `${S.teams[team].name} −${money(amount)}`);
  } else {
    snapshot(`${S.teams[team].name} missed`);
  }

  clue.touched = true;
  clue.lockedOut.push(team);
  clue.buzzed = null;

  // Daily Double, strict turns, or everyone has missed it → clue is over.
  const everyoneOut = clue.lockedOut.length >= S.teams.length;
  if (clue.dd || S.settings.strictTurns || everyoneOut) {
    clue.resolved = true;
    clue.openForBuzz = false;
    resumeAfterBuzz = false;
    stopTimer();
    if (curMedia?.buzzDuringPlayback && audioEl?.paused) setPausedUI(true);
    renderBuzzRow();
    renderClueActions();
  } else {
    const next = clue.queue.shift();
    if (next !== undefined) buzzIn(next);
    else {
      renderBuzzRow();
      renderClueActions();
      resumeTimer();
      if (!captainLobby.active) resumeBuzzMusic();
    }
  }
}

function revealAnswer() {
  if (!clue) return;
  clue.revealed = true;
  clue.resolved = true;
  clue.openForBuzz = false;
  clue.queue = [];
  stopTimer();
  playAnswerClip();
  $("#answer-box").classList.add("show");
  renderBuzzRow();      // grey out the team buttons — the clue is closed to answers
  renderClueActions();
}

function revealAndHold() {
  if (!clue) return;
  if (!clue.revealed) revealAnswer();
  else closeClue();
}

/* --- closing ---------------------------------------------------------- */

function closeClue(instant) {
  if (!clue) return;
  stopTimer();
  stopMedia();

  $("#buzz-status").replaceChildren();
  delete $("#buzz-status").dataset.active;
  const cur = clue;
  clue = null;

  if (!instant) {
    if (!cur.touched) snapshot("skipped clue");
    // If no one answered correctly, pass board control to the next team.
    if (cur.awardedTo === null && S.teams.length > 1) {
      S.activeTeam = (S.activeTeam + 1) % S.teams.length;
    }
    S.used[cur.k] = true;
    save();
  }

  const layer = $("#clue-layer");
  const card = $("#clue-card");
  const finish = () => {
    layer.classList.remove("open");
    layer.setAttribute("aria-hidden", "true");
    card.classList.remove("animating");
    card.style.transform = "";
    $("#clue-body").classList.remove("show");
    $("#dd-splash").classList.remove("show");
    $("#wager-panel").classList.remove("show");
    if (!instant) {
      renderAll();
      if (boardExhausted()) setTimeout(() => SFX.roundStart(), 260);
    }
  };

  if (instant) return finish();

  $("#clue-body").classList.remove("show");
  const transform = cur.tileEl && tileTransform(card, cur.tileEl);
  if (transform && card.classList.contains("animating")) {
    card.style.transform = transform;
    setTimeout(finish, clueTravelMs);
  } else finish();
}

/* ==========================================================================
   CLUE MEDIA — optional audio clip or YouTube snippet
   ========================================================================== */

let audioEl = null;      // the <audio> element for local/URL clips
let curMedia = null;     // the media spec currently loaded
let ytPaused = false;    // youtube has no readable state from out here, so track it
let clipTimer = null;    // fires at the end of a clip window
let clipArmed = false;   // the window timer has been scheduled
let clipStopped = false; // the window already ended — don't stop it a second time
let mediaStarted = false; // the host has pressed play at least once
let resumeAfterBuzz = false;
let scrubbingAudio = false;

function audioSource(path) {
  // The Pages origin doesn't serve MP3 byte ranges. R2 lets browsers seek
  // without downloading earlier parts of the recording again.
  return path.startsWith("clips/")
    ? "https://assets.danielsungsu.kim/jeopardy-audio-v1/" + path.split("/").pop()
    : path;
}

function musicHeldForBuzz() {
  return Boolean(curMedia?.buzzDuringPlayback && clue && !clue.dd && clue.buzzed !== null && !clue.resolved);
}

function pauseMusicForBuzz() {
  if (!musicHeldForBuzz() || !audioEl || audioEl.paused) return;
  if (!clipStopped && curMedia.end != null && audioEl.currentTime >= curMedia.end) {
    finishAudioClip();
    return;
  }
  resumeAfterBuzz = !clipStopped;
  audioEl.pause();
  setPausedUI(true);
}

function resumeBuzzMusic() {
  if (!resumeAfterBuzz || !clue?.openForBuzz || clue.buzzed !== null ||
      clue.queue.length || clipStopped || !audioEl) return;
  resumeAfterBuzz = false;
  const audio = audioEl;
  audio.play().then(() => { if (audio === audioEl && !audio.paused) setPausedUI(false); })
    .catch(() => { if (audio === audioEl && audio.paused) setPausedUI(true); });
}

function finishAudioClip() {
  clearTimeout(clipTimer);
  clipStopped = true;
  resumeAfterBuzz = false;
  audioEl.pause();
  // Some hosted MP3s are served without byte ranges. Seeking after the
  // cutoff can rewind those players. Keep their actual paused position.
  if (!curMedia.buzzDuringPlayback) audioEl.currentTime = curMedia.end;
  renderAudioPosition();
  setPausedUI(true);
  if (!clue.openForBuzz) startTimer();
  renderClueActions();
}

function renderAudioPosition() {
  if (scrubbingAudio) return;
  const limit = curMedia.buzzDuringPlayback && !clue?.revealed ? curMedia.end : null;
  const offset = curMedia.answerSrc && clue?.revealed ? curMedia.end : 0;
  const duration = Number.isFinite(audioEl.duration) ? offset + audioEl.duration : offset;
  const total = curMedia.answerSrc ? limit ?? duration : duration;
  const position = limit == null ? offset + audioEl.currentTime
    : clipStopped ? limit : Math.min(audioEl.currentTime, limit);
  const seek = $("#media-seek");
  seek.min = offset;
  seek.max = limit ?? duration;
  seek.value = position;
  $("#media-clock").textContent = clipTime(position) + " / " + clipTime(total);
}

function armAudioCutoff() {
  clearTimeout(clipTimer);
  if (!audioEl || audioEl.paused || clipStopped || curMedia?.end == null) return;
  const remaining = curMedia.end - audioEl.currentTime;
  if (remaining <= 0) finishAudioClip();
  else clipTimer = setTimeout(armAudioCutoff, Math.max(12, remaining * 1000 / audioEl.playbackRate));
}

const YT_ORIGIN = "https://www.youtube-nocookie.com";

/* Drive the embedded player without touching it — the cover panel sits on top
   of the iframe, so the host can't click the video's own controls. */
function ytCommand(func, args = []) {
  const iframe = $("#media-frame iframe");
  if (!iframe || !iframe.contentWindow) return;
  iframe.contentWindow.postMessage(
    JSON.stringify({ event: "command", func, args }), YT_ORIGIN);
}

/* Ask the player to start reporting state changes back to us. */
function ytListen() {
  const iframe = $("#media-frame iframe");
  if (!iframe || !iframe.contentWindow) return;
  iframe.contentWindow.postMessage(
    JSON.stringify({ event: "listening", id: "clue-player", channel: "widget" }), YT_ORIGIN);
}

/* Stop at the end of the clip window.
   We deliberately do NOT use YouTube's own `end` parameter: it hard-stops the
   video in a state you can't simply resume from, and the whole point of the
   finish-the-lyric clue is being able to carry on from where it stopped. So we
   time the window ourselves, starting the clock only once the video is really
   playing (it can take a second or two to load). */
function armClipWindow() {
  if (clipArmed || !curMedia || curMedia.type !== "youtube" || curMedia.end == null) return;
  clipArmed = true;
  const ms = Math.max(0, (curMedia.end - (curMedia.start || 0)) * 1000);
  clearTimeout(clipTimer);
  clipTimer = setTimeout(() => {
    if (!curMedia) return;
    clipStopped = true;
    if (curMedia.type === "youtube") ytCommand("pauseVideo");
    else if (audioEl) audioEl.pause();
    ytPaused = true;
    setPausedUI(true);
    // the countdown waits for the music to stop, so nobody loses time to the clip
    startTimer();
  }, ms);
}

/* The local mp3 failed. Swap to the YouTube id the clue named, if it has one,
   so a missing file degrades to streaming instead of silence. */
function useFallback(media) {
  if (!media || !media.fallback || !curMedia) return;
  const wasPlaying = mediaStarted;
  toast("Clip file missing — streaming instead");
  startMedia({
    type: "youtube",
    id: media.fallback,
    start: media.fallbackStart ?? media.start,
    end: media.fallbackEnd ?? media.end,
  });
  // if the host had already hit play, don't make them press it twice
  if (wasPlaying) $("#media-play").click();
}

/* Reveal plays the rest of the song, so the room actually hears the answer. */
function playAnswerClip() {
  if (!curMedia) return;
  resumeAfterBuzz = false;
  clearTimeout(clipTimer);
  clipStopped = true;
  mediaStarted = true;
  if (curMedia.type === "youtube") { ytCommand("playVideo"); ytPaused = false; }
  // play() rejects if a pause lands mid-request; swallow it rather than
  // throwing, and reflect whatever state we actually ended up in.
  else if (audioEl) {
    const audio = audioEl;
    if (curMedia.answerSrc) audio.src = audioSource(curMedia.answerSrc);
    if (audio.paused) {
      audio.play().catch(() => { if (audio === audioEl && audio.paused) setPausedUI(true); });
    }
  }
  setPausedUI(false);
  if (audioEl) renderAudioPosition();
}

function onYtMessage(e) {
  if (e.origin !== YT_ORIGIN) return;
  let data;
  try { data = typeof e.data === "string" ? JSON.parse(e.data) : e.data; }
  catch (_) { return; }
  // info === 1 means "playing"
  if (data && data.event === "onStateChange" && data.info === 1) armClipWindow();
}

function startMedia(media) {
  const wrap = $("#clue-media");
  const frame = $("#media-frame");

  stopMedia();

  if (!media) { wrap.classList.remove("show"); return; }

  curMedia = media;
  ytPaused = true;         // nothing plays until the host presses play
  clipArmed = false;
  clipStopped = false;
  mediaStarted = false;
  wrap.classList.add("show");
  frame.innerHTML = "";

  if (media.type === "youtube") {
    const p = new URLSearchParams({
      autoplay: "0", rel: "0", modestbranding: "1", playsinline: "1",
      controls: "0", iv_load_policy: "3",
      enablejsapi: "1", origin: location.origin,
    });
    if (media.start != null) p.set("start", Math.floor(media.start));
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(media.id)}?${p}`;
    iframe.allow = "autoplay; encrypted-media";
    iframe.title = "Clue clip";
    iframe.addEventListener("load", ytListen);
    frame.appendChild(iframe);
  } else {
    audioEl = new Audio();
    audioEl.preload = "metadata";
    audioEl.src = audioSource(media.src);
    $("#media-timing").classList.remove("hidden");
    const update = () => {
      if (!audioEl || curMedia !== media) return;
      renderAudioPosition();
      if (!audioEl.paused && !clipStopped && media.end != null && audioEl.currentTime >= media.end) {
        finishAudioClip();
      }
    };
    audioEl.addEventListener("loadedmetadata", update);
    audioEl.addEventListener("timeupdate", update);
    for (const event of ["playing", "seeked", "ratechange"]) {
      audioEl.addEventListener(event, () => { if (curMedia === media) armAudioCutoff(); });
    }
    audioEl.addEventListener("pause", () => { if (curMedia === media) clearTimeout(clipTimer); });
    audioEl.addEventListener("ended", () => {
      if (curMedia !== media) return;
      if (media.answerSrc && !clipStopped && !clue?.revealed) {
        finishAudioClip();
        return;
      }
      setPausedUI(true);
      if (clue && !clue.openForBuzz && !clue.revealed) startTimer();
    });
    // A seek set before the file has metadata can be discarded, which would
    // start the clip in the wrong place — so re-apply it once it loads.
    const seekTo = media.start || 0;
    audioEl.currentTime = seekTo;
    if (seekTo) {
      audioEl.addEventListener("loadedmetadata", () => {
        if (audioEl && Math.abs(audioEl.currentTime - seekTo) > 0.05) {
          audioEl.currentTime = seekTo;
        }
      }, { once: true });
    }
    // If the mp3 is missing or won't decode, quietly stream from YouTube
    // instead of leaving the host with a dead clue.
    audioEl.addEventListener("error", () => {
      if (curMedia !== media) return;
      if (media.fallback) useFallback(media);
      else $("#media-label").textContent = "This recording could not be loaded.";
    }, { once: true });
  }

  // Nothing plays on its own — the host presses play when the room is ready,
  // and only then does any countdown begin.
  setPausedUI(true);
}

function stopMedia() {
  clearTimeout(clipTimer);
  clipTimer = null;
  clipArmed = clipStopped = mediaStarted = false;
  resumeAfterBuzz = false;
  scrubbingAudio = false;
  if (audioEl) { audioEl.pause(); audioEl.removeAttribute("src"); audioEl.load(); audioEl = null; }
  $("#media-frame").innerHTML = "";   // unloading the iframe stops YouTube
  $("#clue-media").classList.remove("show", "paused");
  $("#media-timing").classList.add("hidden");
  $("#media-seek").min = 0;
  $("#media-seek").max = 0;
  $("#media-seek").value = 0;
  $("#media-clock").textContent = "0:00.0 / 0:00.0";
  curMedia = null;
}

function setPausedUI(paused) {
  $("#clue-media").classList.toggle("paused", paused);
  const btn = $("#media-play");
  const text = $("#media-play-text");
  btn.dataset.action = paused ? "play" : "pause";
  const label = $("#media-label");
  const primary = (on) => {
    btn.classList.toggle("btn-gold", on);
    btn.classList.toggle("btn-ghost", !on);
  };

  if (!paused) {
    text.textContent = curMedia?.manualCutoff && !clue?.openForBuzz && !clue?.revealed ? "Pause for guesses" : "Pause";
    primary(true);
    if (label) label.textContent = "Now playing";
  } else if (!mediaStarted) {
    // the clip is loaded and waiting — make this the obvious thing to click
    text.textContent = "Play clip";
    primary(true);
    if (label) label.textContent = "Ready to play";
  } else {
    // after a clip window ends, the button's job is to carry the song on
    const ended = clipStopped && curMedia?.buzzDuringPlayback && !clue?.revealed;
    text.textContent = ended ? "Clip ended" : clipStopped ? "Continue" : "Play";
    primary(true);
    if (label) label.textContent = ended ? (clue?.openForBuzz && !clue.dd ? "Buzzers open" : "")
      : musicHeldForBuzz() ? "Paused for an answer" : clipStopped ? "" : "Paused";
  }
}

function initMedia() {
  const seek = $("#media-seek");
  seek.addEventListener("input", () => {
    if (!audioEl) return;
    scrubbingAudio = true;
    $("#media-clock").textContent = clipTime(Number(seek.value)) + " / " + clipTime(Number(seek.max));
  });
  seek.addEventListener("change", () => {
    scrubbingAudio = false;
    if (!audioEl || !Number.isFinite(audioEl.duration)) return;
    const position = Number(seek.value);
    if (!seek.disabled) {
      audioEl.currentTime = position - Number(seek.min);
      if (curMedia.answerSrc && !clue?.revealed && clipStopped && position < curMedia.end) {
        clipStopped = false;
        setPausedUI(true);
        renderClueActions();
      }
    }
    renderAudioPosition();
  });
  seek.addEventListener("pointercancel", () => {
    if (!scrubbingAudio || !audioEl) return;
    scrubbingAudio = false;
    renderAudioPosition();
  });
  // Works for both kinds. For YouTube this doubles as the rescue button when
  // the browser refuses to autoplay the iframe.
  $("#media-play").addEventListener("click", () => {
    if (!curMedia) return;
    const isYT = curMedia.type === "youtube";
    const paused = isYT ? ytPaused : !audioEl || audioEl.paused;

    if (paused) {
      const firstStart = !mediaStarted;
      mediaStarted = true;
      // A later press means the host is driving, so the clip window is done.
      // The very first press is just "start the clip" and must not cancel it.
      if (!firstStart && !curMedia.buzzDuringPlayback) { clipStopped = true; clearTimeout(clipTimer); }

      if (isYT) { ytCommand("playVideo"); ytPaused = false; }
      else if (audioEl) audioEl.play().catch(() => setPausedUI(true));
      setPausedUI(false);

      if (firstStart) {
        if (curMedia.end != null) {
          // windowed clue ($800): the countdown waits for the clip to cut out,
          // which armClipWindow handles. This is just a backstop in case the
          // player never reports that it started.
          if (isYT) setTimeout(armClipWindow, 2500);
        } else if (!curMedia.manualCutoff && !curMedia.buzzDuringPlayback) {
          // guessing clue: the countdown runs alongside the music
          startTimer();
        }
      }
    } else {
      clearTimeout(clipTimer);
      if (!curMedia.buzzDuringPlayback) clipStopped = true;
      if (isYT) { ytCommand("pauseVideo"); ytPaused = true; }
      else if (audioEl) audioEl.pause();
      setPausedUI(true);
      if ((curMedia.manualCutoff || curMedia.end != null) && clue && !clue.openForBuzz && !clue.revealed) startTimer();
    }
  });

  $("#media-replay").addEventListener("click", () => {
    if (!curMedia) return;
    const firstStart = !mediaStarted;
    clearTimeout(clipTimer);
    clipArmed = false;
    clipStopped = Boolean(curMedia.answerSrc && clue?.revealed);
    mediaStarted = true;

    if (curMedia.type === "youtube") {
      ytCommand("seekTo", [curMedia.start || 0, true]);
      ytCommand("playVideo");
      ytPaused = false;
    } else if (audioEl) {
      audioEl.currentTime = curMedia.start || 0;
      audioEl.play().catch(() => setPausedUI(true));
    }
    setPausedUI(false);
    renderClueActions();
    if (firstStart && curMedia.end == null && !curMedia.manualCutoff && !curMedia.buzzDuringPlayback) startTimer();
    armClipWindow();   // re-arm the cut so a replay stops in the same place
  });

  window.addEventListener("message", onYtMessage);
}

/* ==========================================================================
   TIMER
   ========================================================================== */

function buildTimerStrip(el, segments) {
  el.innerHTML = "";
  for (let i = 0; i < segments; i++) el.appendChild(document.createElement("i"));
}

function startTimer() {
  if (clue?.media && !clue.revealed && !clue.resolved) {
    clue.openForBuzz = true;
    renderBuzzRow();
  }
  const strip = $("#timer-strip");
  if (!S.settings.timer) { strip.style.display = "none"; return; }
  strip.style.display = "flex";
  strip.classList.remove("warn", "done");

  // a clue can ask for more time than the default — song clips need to finish
  const total = clue?.seconds || S.settings.timerSecs;
  const segments = Math.min(30, Math.max(5, total));
  buildTimerStrip(strip, segments);

  timer = { left: total, total, segments, paused: false, strip, onEnd: onTimeUp };
  timer.id = setInterval(tick, 1000 * (total / segments));
}

function tick() {
  if (!timer || timer.paused) return;
  timer.left -= timer.total / timer.segments;
  const lit = Math.max(0, Math.ceil((timer.left / timer.total) * timer.segments));
  const bulbs = $$("i", timer.strip);
  bulbs.forEach((b, i) => b.classList.toggle("out", i >= lit));
  timer.strip.classList.toggle("warn", lit <= timer.segments * 0.3);
  if (timer.left <= 0.01) {
    const end = timer.onEnd;
    stopTimer();
    timer = null;
    end && end();
  }
}

function pauseTimer()  { if (timer) timer.paused = true; }
function resumeTimer() { if (timer) timer.paused = false; }
function stopTimer() {
  if (timer?.id) clearInterval(timer.id);
  if (timer?.strip) timer.strip.classList.add("done");
  timer = null;   // don't leave a dead timer around to be mistaken for a live one
}

function onTimeUp() {
  if (!clue || clue.resolved) return;
  SFX.timeUp();
}

/* ==========================================================================
   ROUND TRANSITIONS
   ========================================================================== */

function splashRound(text, sub) {
  const el = $("#round-splash");
  $("#round-splash-text").textContent = text;
  $("#round-splash-sub").textContent = sub || "";
  el.classList.add("show");
  el.setAttribute("aria-hidden", "false");
  SFX.roundStart();
  setTimeout(() => {
    el.classList.remove("show");
    el.setAttribute("aria-hidden", "true");
    SFX.boardFill();
  }, 2300);
}

function nextRound() {
  const next = roundOf(S.round + 1);
  if (next) {
    snapshot("advance round");
    S.round++;
    save();
    renderAll();
    splashRound(next.name, "Pick a square to begin");
  } else if (hasFinal()) {
    goToFinal();
  } else {
    snapshot("finish the board");
    showResults();
  }
}

/* ==========================================================================
   FINAL JEOPARDY
   ========================================================================== */

async function goToFinal() {
  if (!hasFinal()) return;
  let phoneTeams = [];
  if (captainLobby.active) {
    try {
      const f = GAME.finals[S.finalIndex] || GAME.finals[0];
      const state = await captainLobby.openWagers(f.category, S.teams.map(t => Math.max(0, Math.floor(t.score))));
      phoneTeams = state.teams;
    } catch {
      toast("Could not open private wagers. Try again.");
      return;
    }
  }
  snapshot("go to Final Jeopardy");
  S.phase = "final";
  S.final = { wagers: {}, results: {}, phoneTeams };
  save();
  document.body.dataset.view = "final";
  renderFinal();
  SFX.roundStart();
}

function renderFinal() {
  const f = GAME.finals[S.finalIndex] || GAME.finals[0];
  $("#final-category").textContent = f.category;
  $("#final-clue-text").textContent = f.q;
  $("#final-answer-text").textContent = f.a;
  $("#final-answer-note").textContent = f.note || "";

  showFinalStep("final-wagers");

  const list = $("#final-wager-list");
  list.innerHTML = "";
  S.teams.forEach((t, i) => {
    const max = Math.max(0, t.score);
    const row = document.createElement("div");
    row.className = "final-wager-row";
    row.style.setProperty("--tc", t.color);
    row.innerHTML = `
      <span class="fw-name">${escapeHtml(t.name)}</span>
      <span class="fw-score">${money(t.score)}</span>
      <input type="number" min="0" max="${max}" step="100" value="${S.final.wagers[i] ?? 0}"
             aria-label="${escapeHtml(t.name)} wager">`;
    if (captainLobby.active && S.final.phoneTeams?.[i]) {
      const input = row.querySelector("input");
      const label = document.createElement("span");
      label.textContent = "Private wager";
      input.replaceWith(label);
      list.appendChild(row);
      return;
    }
    row.querySelector("input").addEventListener("input", (e) => {
      const v = Math.max(0, Math.min(max, Math.round(+e.target.value || 0)));
      S.final.wagers[i] = v;
    });
    list.appendChild(row);
  });
}

function showFinalStep(id) {
  $$(".final-step").forEach((s) => s.classList.toggle("show", s.id === id));
}

async function lockFinalWagers() {
  const lock = $("#final-lock");
  if (lock.disabled) return;
  if (captainLobby.active) {
    lock.disabled = true;
    try {
      const { wagers } = await captainLobby.openFinal($("#final-clue-text").textContent);
      wagers.forEach((wager, i) => {
        if (wager !== null) S.final.wagers[i] = wager;
      });
    } catch {
      toast("Could not open Final on phones. Try again.");
      return;
    } finally {
      lock.disabled = false;
    }
  }
  S.teams.forEach((t, i) => {
    const max = Math.max(0, t.score);
    S.final.wagers[i] = Math.max(0, Math.min(max, Math.round(S.final.wagers[i] || 0)));
  });
  save();
  showFinalStep("final-clue");

  const strip = $("#final-timer");
  if (S.settings.timer) {
    strip.style.display = "flex";
    const total = 30;
    buildTimerStrip(strip, 30);
    timer = { left: total, total, segments: 30, paused: false, strip, onEnd: () => { SFX.stopTicking(); SFX.timeUp(); } };
    timer.id = setInterval(tick, 1000);
    SFX.startTicking(total);
  } else {
    strip.style.display = "none";
  }
}

async function revealFinal() {
  const reveal = $("#final-reveal");
  if (reveal.disabled) return;
  let entries = [];
  if (captainLobby.active) {
    reveal.disabled = true;
    try {
      ({ entries } = await captainLobby.revealFinal());
    } catch {
      toast("Could not lock Final responses. Try Reveal again.");
      return;
    } finally {
      reveal.disabled = false;
    }
  }
  stopTimer();
  timer = null;
  SFX.stopTicking();
  showFinalStep("final-judge");

  const list = $("#final-judge-list");
  list.innerHTML = "";
  S.teams.forEach((t, i) => {
    const row = document.createElement("div");
    row.className = "final-judge-row";
    row.style.setProperty("--tc", t.color);
    row.innerHTML = `
      <span class="fj-name">${escapeHtml(t.name)}</span>
      <span class="fj-wager">wagered ${money(S.final.wagers[i] || 0)}</span>
      <span class="fj-toggle">
        <button data-v="1">Right</button>
        <button data-v="0">Wrong</button>
      </span>`;
    if (captainLobby.active) {
      const response = document.createElement("p");
      response.className = "fj-response";
      response.textContent = entries[i]?.text.trim() || "No response";
      row.append(response);
    }
    row.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        const right = b.dataset.v === "1";
        S.final.results[i] = right;
        row.querySelectorAll("button").forEach((x) => {
          x.classList.remove("on-good", "on-bad");
        });
        b.classList.add(right ? "on-good" : "on-bad");
        right ? SFX.correct() : SFX.wrong();
      });
    });
    list.appendChild(row);
  });
}

function finishFinal() {
  snapshot("final scoring");
  S.teams.forEach((t, i) => {
    const w = S.final.wagers[i] || 0;
    const right = S.final.results[i];
    if (right === true) t.score += w;
    else if (right === false) t.score -= w;
  });
  showResults();
}

function showResults() {
  S.phase = "results";
  save();
  document.body.dataset.view = "results";
  renderResults();
}

/* ==========================================================================
   RESULTS
   ========================================================================== */

function resultStandings() {
  const sorted = S.teams.map((team, seat) => ({ ...team, seat })).sort((a, b) => b.score - a.score);
  let rank = 0;
  return sorted.map((team, index) => {
    if (team.score !== sorted[index - 1]?.score) rank = index + 1;
    return { ...team, rank };
  });
}

function renderResults() {
  const ranked = resultStandings();
  const winners = ranked.filter(team => team.rank === 1);

  $("#winner-line").textContent = winners.length > 1
    ? `It's a tie — ${winners.map(team => team.name).join(" & ")}!`
    : `Winner: ${winners[0].name}`;

  const list = $("#results-list");
  list.innerHTML = "";
  ranked.forEach((t, idx) => {
    const li = document.createElement("li");
    li.style.setProperty("--tc", t.color);
    li.style.setProperty("--d", idx * 110 + "ms");
    li.innerHTML = `
      <span class="rank">${t.rank}</span>
      <span class="rname">${escapeHtml(t.name)}</span>
      <span class="rscore${t.score < 0 ? " neg" : ""}">${money(t.score)}</span>`;
    list.appendChild(li);
  });

  SFX.fanfare();
  runConfetti(S.teams.map((t) => t.color));
}

/* --- confetti --------------------------------------------------------- */

let confettiRAF = null;
function runConfetti(colors) {
  const cv = $("#confetti");
  const ctx = cv.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    cv.width = window.innerWidth * dpr;
    cv.height = window.innerHeight * dpr;
    cv.style.width = window.innerWidth + "px";
    cv.style.height = window.innerHeight + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener("resize", resize);

  const W = () => window.innerWidth, H = () => window.innerHeight;
  const palette = [...colors, "#ffd479", "#ffffff", "#d8a04a"];
  const bits = Array.from({ length: 170 }, () => ({
    x: Math.random() * W(),
    y: -20 - Math.random() * H() * 0.9,
    w: 6 + Math.random() * 7,
    h: 9 + Math.random() * 12,
    vy: 1.8 + Math.random() * 3.4,
    vx: -1.2 + Math.random() * 2.4,
    rot: Math.random() * Math.PI * 2,
    vr: -0.12 + Math.random() * 0.24,
    color: palette[Math.floor(Math.random() * palette.length)],
    sway: Math.random() * Math.PI * 2,
  }));

  let frames = 0;
  const draw = () => {
    ctx.clearRect(0, 0, W(), H());
    bits.forEach((b) => {
      b.sway += 0.05;
      b.y += b.vy;
      b.x += b.vx + Math.sin(b.sway) * 0.9;
      b.rot += b.vr;
      if (b.y > H() + 30 && frames < 460) {
        b.y = -25; b.x = Math.random() * W();
      }
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      ctx.globalAlpha = frames > 460 ? Math.max(0, 1 - (frames - 460) / 130) : 1;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.restore();
    });
    frames++;
    if (frames < 600) confettiRAF = requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, W(), H());
  };
  cancelAnimationFrame(confettiRAF);
  draw();
}

/* ==========================================================================
   SETTINGS DRAWER
   ========================================================================== */

function openSettings() {
  $("#settings").classList.add("open");
  $("#settings").setAttribute("aria-hidden", "false");
  $("#settings-scrim").classList.add("open");
  renderSettings();
}
function closeSettings() {
  $("#settings").classList.remove("open");
  $("#settings").setAttribute("aria-hidden", "true");
  $("#settings-scrim").classList.remove("open");
}

function renderSettings() {
  renderScoreEditor();
  renderTeamEditor();
  const multipleRounds = GAME.rounds.length > 1;
  $("#multi-round-settings").classList.toggle("hidden", !multipleRounds);
  const moveCategories = multipleRounds && selectedVersion !== "custom";
  $("#layout-editor").classList.toggle("hidden", !moveCategories);
  $("#layout-count").classList.toggle("hidden", !moveCategories);
  $("#layout-move-hint").classList.toggle("hidden", !moveCategories);
  if (moveCategories) renderLayoutEditor();
  $("#set-goto-final").classList.toggle("hidden", !hasFinal());
  $("#final-settings").classList.toggle("hidden", !hasFinal());
  renderBoardEditor();

  $("#set-timer").checked   = S.settings.timer;
  $("#set-timer-secs").value = S.settings.timerSecs;
  $("#set-penalty").checked = S.settings.penalty;
  $("#set-dd-on").checked   = S.settings.dailyDoubles;
  $("#set-sound").checked   = S.settings.sound;
  $("#set-ffa").checked     = S.settings.strictTurns;
  $("#set-autoturn").checked = S.settings.autoTurn;
  $("#set-round").value     = S.round;

  const turn = $("#set-turn");
  turn.setOptions(S.teams.map((team, index) => [index, team.name]));
  turn.value = S.activeTeam;

  const fp = $("#set-final-pick");
  fp.setOptions(GAME.finals.map((final, index) => [index, `${final.category} — ${final.q.slice(0, 40)}…`]));
  fp.value = S.finalIndex;
}

function renderScoreEditor() {
  const wrap = $("#score-editor");
  if (!wrap) return;
  wrap.innerHTML = "";
  S.teams.forEach((t, i) => {
    const row = document.createElement("div");
    row.className = "score-row";
    row.style.setProperty("--tc", t.color);
    row.innerHTML = `
      <span class="sname">${escapeHtml(t.name)}</span>
      <button class="nudge" data-d="-100" aria-label="minus 100">−</button>
      <input type="number" step="100" value="${t.score}" aria-label="${escapeHtml(t.name)} score">
      <button class="nudge" data-d="100" aria-label="plus 100">+</button>`;

    row.querySelectorAll(".nudge").forEach((b) => {
      b.addEventListener("click", () => {
        applyScore(i, +b.dataset.d, "manual adjust");
        renderPodiums();
      });
    });
    row.querySelector("input").addEventListener("change", (e) => {
      const v = Math.round(+e.target.value || 0);
      snapshot("set score");
      S.teams[i].score = v;
      save();
      renderPodiums();
    });
    wrap.appendChild(row);
  });
}

function renderTeamEditor() {
  const wrap = $("#team-editor");
  wrap.innerHTML = "";
  S.teams.forEach((t, i) => {
    const row = document.createElement("div");
    row.className = "team-edit-row";
    row.style.setProperty("--tc", t.color);
    row.innerHTML = `
      <input type="color" value="${t.color}" aria-label="${escapeHtml(t.name)} colour">
      <input type="text" maxlength="22" value="${escapeHtml(t.name)}" aria-label="Team ${i + 1} name">`;
    const [colorIn, nameIn] = row.querySelectorAll("input");
    colorIn.addEventListener("input", (e) => {
      S.teams[i].color = e.target.value;
      row.style.setProperty("--tc", e.target.value);
      save(); renderPodiums();
    });
    nameIn.addEventListener("input", (e) => {
      S.teams[i].name = e.target.value || `Team ${i + 1}`;
      save(); renderPodiums(); renderTurnHint(boardExhausted());
    });
    wrap.appendChild(row);
  });
}

function renderBoardEditor() {
  const wrap = $("#board-editor");
  const round = roundOf(S.round);
  const ids = colsOf(S.round);
  wrap.innerHTML = "";
  wrap.style.gridTemplateColumns = `repeat(${Math.max(1, ids.length)}, 1fr)`;

  ids.forEach((id) => {
    const h = document.createElement("div");
    h.className = "be-head";
    h.textContent = poolById(id)?.title || "?";
    wrap.appendChild(h);
  });

  round.values.forEach((val, row) => {
    ids.forEach((id) => {
      if (row >= clueRows(S.round, id)) {
        wrap.appendChild(document.createElement("span"));
        return;
      }
      const cat = poolById(id);
      const k = key(id, row);
      const isDaily = isDD(S.round, id, row);
      const cell = document.createElement("button");
      cell.className = "be-cell" + (S.used[k] ? " used" : "") + (isDaily ? " dd" : "");
      cell.textContent = "$" + val;
      cell.title = `${cat?.title} — $${val}${isDaily ? " (Daily Double)" : ""}`;
      cell.addEventListener("click", () => {
        snapshot("toggle clue");
        if (S.used[k]) delete S.used[k]; else S.used[k] = true;
        save();
        renderBoardEditor();
        renderBoard();
        SFX.select();
      });
      wrap.appendChild(cell);
    });
  });
}

/* ---- which categories sit on which board -------------------------------- */

function renderLayoutEditor() {
  const wrap = $("#layout-editor");
  if (!wrap) return;
  wrap.innerHTML = "";

  POOL.forEach((cat) => {
    const inR1 = colsOf(0).includes(cat.id);
    const inR2 = colsOf(1).includes(cat.id);
    const played = roundOf(inR2 ? 1 : 0).values
      .filter((_, row) => S.used[key(cat.id, row)]).length;

    const row = document.createElement("div");
    row.className = "layout-row";
    row.innerHTML = `
      <span class="lay-name">${escapeHtml(cat.title)}</span>
      <span class="lay-played">${played ? played + " played" : ""}</span>
      <span class="lay-btns">
        <button data-to="0" class="${inR1 ? "on" : ""}">R1</button>
        <button data-to="1" class="${inR2 ? "on" : ""}">R2</button>
        <button data-to="off" class="${!inR1 && !inR2 ? "on" : ""}">Off</button>
      </span>`;

    row.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => moveCategory(cat.id, b.dataset.to));
    });
    wrap.appendChild(row);
  });

  const n = colsOf(S.round).length;
  $("#layout-count").textContent =
    `${n} ${n === 1 ? "column" : "columns"} on this board · ${n * roundOf(S.round).values.length} clues`;
}

function moveCategory(catId, to) {
  const target = to === "off" ? null : +to;
  const maxColumns = JEOPARDY_VERSIONS[selectedVersion].maxColumns;
  if (target !== null && !colsOf(target).includes(catId) && colsOf(target).length >= maxColumns) {
    return toast(`A board holds at most ${maxColumns} categories`);
  }
  snapshot("move category");

  // pull it off both boards, then put it where it was asked for
  GAME.rounds.forEach((_, r) => { S.layout[r] = colsOf(r).filter((id) => id !== catId); });
  if (target !== null) S.layout[target].push(catId);

  // a Daily Double belongs to a board, so re-hide them wherever the columns moved
  GAME.rounds.forEach((_, index) => rollDailyDoubles(index));

  lastBoardShown = null;   // let the new board cascade in
  save();
  saveLayout();            // remember it for the next game too
  renderAll();
  renderLayoutEditor();
  renderBoardEditor();
  SFX.select();
}

function initSettings() {
  $("#btn-settings").addEventListener("click", openSettings);
  $("#btn-close-settings").addEventListener("click", closeSettings);
  $("#settings-scrim").addEventListener("click", closeSettings);

  $("#set-undo").addEventListener("click", () => { undo(); renderSettings(); });
  $("#set-zero").addEventListener("click", () => {
    snapshot("reset scores");
    S.teams.forEach((t) => (t.score = 0));
    save(); renderAll(); renderSettings();
    toast("Scores reset");
  });

  $("#bonus-all-go").addEventListener("click", () => {
    const v = Math.round(+$("#bonus-all").value || 0);
    if (!v) return;
    snapshot("bonus for all");
    S.teams.forEach((t, i) => {
      t.score += v;
      const p = $(`.podium[data-team="${i}"]`);
      if (p) {
        p.classList.remove("flash-good", "flash-bad");
        void p.offsetWidth;
        p.classList.add(v >= 0 ? "flash-good" : "flash-bad");
      }
    });
    save(); renderPodiums(); renderScoreEditor();
    toast(`${v >= 0 ? "+" : ""}${money(v)} to everyone`);
  });

  $("#set-add-team").addEventListener("click", () => {
    if (captainLobby.active) return toast("Team seats are fixed in captain mode");
    if (S.teams.length >= DEFAULT_NAMES.length) return toast("Ten teams is the max");
    snapshot("add team");
    const i = S.teams.length;
    S.teams.push({ name: DEFAULT_NAMES[i], color: PALETTE[i], score: 0 });
    save(); renderAll(); renderSettings();
  });
  $("#set-remove-team").addEventListener("click", () => {
    if (captainLobby.active) return toast("Team seats are fixed in captain mode");
    if (S.teams.length <= 1) return toast("Need at least one team");
    snapshot("remove team");
    S.teams.pop();
    if (S.activeTeam >= S.teams.length) S.activeTeam = 0;
    save(); renderAll(); renderSettings();
  });

  $("#set-turn").addEventListener("change", (e) => {
    snapshot("turn change");
    S.activeTeam = +e.target.value;
    save(); renderPodiums(); renderTurnHint(boardExhausted());
  });

  $("#set-round").addEventListener("change", (e) => {
    snapshot("switch round");
    S.round = +e.target.value;
    S.phase = "board";
    document.body.dataset.view = "board";
    save(); renderAll(); renderBoardEditor();
  });

  $("#set-open-all").addEventListener("click", () => {
    snapshot("reopen board");
    colsOf(S.round).forEach((id) => {
      for (let row = 0; row < clueRows(S.round, id); row++) delete S.used[key(id, row)];
    });
    save(); renderAll(); renderBoardEditor();
    toast("Every clue is available again");
  });
  $("#set-close-all").addEventListener("click", () => {
    snapshot("clear board");
    colsOf(S.round).forEach((id) => {
      for (let row = 0; row < clueRows(S.round, id); row++) S.used[key(id, row)] = true;
    });
    save(); renderAll(); renderBoardEditor();
  });

  $("#set-reroll-dd").addEventListener("click", () => {
    snapshot("reshuffle Daily Doubles");
    rollDailyDoubles(S.round);
    save(); renderBoardEditor(); renderBoard();
    toast("Daily Doubles moved");
  });

  $("#set-goto-final").addEventListener("click", () => { closeSettings(); goToFinal(); });

  const bindToggle = (id, prop, after) => {
    $(id).addEventListener("change", (e) => {
      S.settings[prop] = e.target.checked;
      save();
      after && after();
    });
  };
  bindToggle("#set-timer", "timer");
  bindToggle("#set-penalty", "penalty");
  bindToggle("#set-dd-on", "dailyDoubles", () => { renderBoardEditor(); renderBoard(); });
  bindToggle("#set-sound", "sound", () => SFX.setEnabled(S.settings.sound));
  bindToggle("#set-ffa", "strictTurns");
  bindToggle("#set-autoturn", "autoTurn");

  $("#set-timer-secs").addEventListener("change", (e) => {
    S.settings.timerSecs = Math.max(5, Math.min(120, +e.target.value || 20));
    e.target.value = S.settings.timerSecs;
    save();
  });

  $("#set-final-pick").addEventListener("change", (e) => {
    S.finalIndex = +e.target.value;
    save();
    if (S.phase === "final") renderFinal();
  });

  $("#set-reset-board").addEventListener("click", () => {
    snapshot("reset board");
    S.used = {};
    S.ddHit = {};
    forgetLayout();              // an explicit reset really does reset
    S.layout = defaultLayout();
    GAME.rounds.forEach((_, index) => rollDailyDoubles(index));
    S.round = 0;
    S.phase = "board";
    lastBoardShown = null;   // let the tiles cascade back in
    document.body.dataset.view = "board";
    save(); renderAll(); renderSettings();
    toast("Board reset — scores kept");
  });

  $("#set-new-game").addEventListener("click", () => {
    if (!confirm("Wipe this game and go back to the setup screen?")) return;
    wipe();
    forgetLayout();
    location.reload();
  });
}

/* ==========================================================================
   RENDER ALL
   ========================================================================== */

function renderAll() {
  if (!S) return;
  if (document.body.dataset.view === "board") {
    renderBoard();
    renderPodiums();
  }
  if ($("#settings").classList.contains("open")) renderSettings();
}

/* ==========================================================================
   KEYBOARD + CHROME
   ========================================================================== */

function initChrome() {
  $("#btn-undo").addEventListener("click", undo);
  $("#btn-next-round").addEventListener("click", nextRound);

  $("#btn-correct").addEventListener("click", markCorrect);
  $("#btn-wrong").addEventListener("click", markWrong);
  $("#btn-reveal").addEventListener("click", revealAndHold);
  $("#btn-skip-clue").addEventListener("click", () => closeClue());
  $("#btn-clue-x").addEventListener("click", () => closeClue());

  $("#final-lock").addEventListener("click", lockFinalWagers);
  $("#final-reveal").addEventListener("click", revealFinal);
  $("#final-done").addEventListener("click", finishFinal);

  $("#btn-back-board").addEventListener("click", () => {
    S.phase = "board";
    save();
    document.body.dataset.view = "board";
    renderAll();
  });
  $("#btn-play-again").addEventListener("click", () => {
    if (!confirm("Start a brand new game?")) return;
    wipe();
    location.reload();
  });

  $("#btn-fullscreen").addEventListener("click", toggleFullscreen);

  const help = $("#help"), helpScrim = $("#help-scrim");
  let helpOpener;
  const showHelp = () => {
    if (help.classList.contains("open")) return;
    helpOpener = document.activeElement;
    help.classList.add("open");
    helpScrim.classList.add("open");
    help.setAttribute("aria-hidden", "false");
    $("#help-close").focus();
  };
  const hideHelp = () => {
    help.classList.remove("open");
    helpScrim.classList.remove("open");
    help.setAttribute("aria-hidden", "true");
    helpOpener?.focus();
  };
  $("#open-shortcuts").addEventListener("click", showHelp);
  $("#help-close").addEventListener("click", hideHelp);
  helpScrim.addEventListener("click", hideHelp);

  document.addEventListener("keydown", (e) => {
    if ($("#version-dialog").open || $("#play-guide").open || document.body.dataset.view === "builder" || $("#board-library").open) return;
    if (e.target.closest("game-picker") && e.key !== "Escape") return;
    if (help.classList.contains("open")) {
      if (e.key === "Escape") hideHelp();
      if (e.key === "Tab") e.preventDefault();
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const k = e.key.toLowerCase();

    if (k === "escape") {
      if ($("#settings").classList.contains("open")) return closeSettings();
      if (clue) {
        if (!clue.revealed) revealAnswer();
        else closeClue();
      }
      return;
    }
    if (typing) return;

    if (k === "?" || (e.shiftKey && k === "/")) { e.preventDefault(); showHelp(); return; }
    if (k === "s" && S) { e.preventDefault(); $("#settings").classList.contains("open") ? closeSettings() : openSettings(); return; }
    if (k === "f") { e.preventDefault(); toggleFullscreen(); return; }
    if (k === "z") { e.preventDefault(); undo(); return; }
    if (k === "+" || k === "=") { e.preventDefault(); applyZoom(uiZoom + ZOOM_STEP); return; }
    if (k === "-" || k === "_") { e.preventDefault(); applyZoom(uiZoom - ZOOM_STEP); return; }
    if (k === "0" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); applyZoom(100, true); return; }

    if (!clue) return;
    if ((k === "enter" || k === " ") && e.target.closest("#clue-layer button")) return;
    if (/^[0-9]$/.test(k)) {
      const seat = k === "0" ? 9 : Number(k) - 1;
      e.preventDefault();
      buzzIn(seat);
      return;
    }
    if (k === "enter") { e.preventDefault(); markCorrect(); return; }
    if (k === "x") { e.preventDefault(); markWrong(); return; }
    if (k === " ") { e.preventDefault(); revealAndHold(); return; }
  });

  const clueLayout = new ResizeObserver(scheduleClueFit);
  for (const el of $$("#clue-body, #clue-image, #clue-media, #answer-box, .clue-controls")) {
    clueLayout.observe(el);
  }
  document.fonts?.ready.then(scheduleClueFit);

  // any first interaction unlocks audio
  document.addEventListener("pointerdown", () => SFX.unlock(), { once: true });
}

/* ==========================================================================
   UI SCALE — the zoom dial
   ========================================================================== */

const ZOOM_KEY = "bs-jeopardy-zoom";
const ZOOM_MIN = 80, ZOOM_MAX = 220, ZOOM_STEP = 10;
let uiZoom = 100;

function applyZoom(pct, announce) {
  uiZoom = Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, pct)));
  document.documentElement.style.setProperty("--ui-scale", uiZoom / 100);
  const label = uiZoom + "%";
  const val = $("#zoom-val"), read = $("#zoom-readout"), range = $("#zoom-range");
  if (val) val.textContent = label;
  if (read) read.textContent = label;
  if (range) range.value = uiZoom;
  try { localStorage.setItem(ZOOM_KEY, uiZoom); } catch (e) { /* private mode */ }

  scheduleClueFit();
  if (announce) toast(`Interface size ${label}`);
}

function initZoom() {
  let saved = 100;
  try { saved = +localStorage.getItem(ZOOM_KEY) || 100; } catch (e) { /* noop */ }
  applyZoom(saved);

  $("#zoom-up").addEventListener("click", () => applyZoom(uiZoom + ZOOM_STEP));
  $("#zoom-down").addEventListener("click", () => applyZoom(uiZoom - ZOOM_STEP));
  $("#zoom-val").addEventListener("click", () => applyZoom(100, true));
  $("#zoom-range").addEventListener("input", (e) => applyZoom(+e.target.value));
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => toast("Fullscreen blocked"));
  } else {
    document.exitFullscreen?.();
  }
}

/* ==========================================================================
   BOOT
   ========================================================================== */

initSetup();
initVersions(configureVersion);
initBoardBuilder();
initSettings();
initChrome();
initMedia();
initZoom();
