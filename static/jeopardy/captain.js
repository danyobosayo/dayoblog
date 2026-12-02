const joinParameters = new URLSearchParams(location.search);
const room = joinParameters.get("room");
const edition = joinParameters.get("edition")?.trim().slice(0, 35);
if (edition) {
  document.querySelector("#captain-edition").textContent = edition;
  document.title = `Team Captain · ${edition} Jeopardy`;
}
const theme = joinParameters.get("theme");
if (theme) document.documentElement.dataset.theme = theme;
const form = document.querySelector("#join-form");
const button = document.querySelector("#phone-buzz");
const status = document.querySelector("#phone-status");
const title = document.querySelector("#captain-title");
const resultsPanel = document.querySelector("#phone-results");
const resultsList = document.querySelector("#phone-standings");
let renderedStandings;
const key = "potluck-captain-" + room;
let identity;
let state;
let pending = false;
try { identity = JSON.parse(sessionStorage.getItem(key)); } catch { /* private browsing */ }

async function request(action, data) {
  const response = await fetch(`${captainApi}${action}?room=${encodeURIComponent(room)}`, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(identity ? { Authorization: identity.token } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

const finalForm = document.querySelector("#final-form");
const finalInput = document.querySelector("#final-response");
const finalSubmit = document.querySelector("#final-submit");
let finalId;
let finalWrites = Promise.resolve();
let finalSubmitted = false;
let finalSubmitting = false;

function renderFinalEntry(final) {
  document.querySelector("#phone-final-clue").textContent = final.question;
  if (finalId !== final.id) {
    finalId = final.id;
    finalSubmitting = false;
    finalSubmitted = Boolean(final.entry?.submitted);
    finalInput.value = final.entry?.text || "";
  }
  finalSubmitted ||= Boolean(final.entry?.submitted);
  finalInput.disabled = final.locked || finalSubmitted || finalSubmitting;
  finalSubmit.disabled = finalInput.disabled;
  status.textContent = final.locked ? "Responses are locked."
    : finalSubmitted ? "Response submitted."
    : "Your draft is saved as you type.";
}

function writeFinal(submitted) {
  const text = finalInput.value;
  const id = finalId;
  if (submitted) {
    finalSubmitting = true;
    finalInput.disabled = true;
    finalSubmit.disabled = true;
  }
  finalWrites = finalWrites.then(async () => {
    try {
      const result = await request("final-write", { id, text, submitted });
      if (id === finalId && result.final?.id === id) {
        if (submitted) finalSubmitting = false;
        renderFinalEntry(result.final);
      }
    } catch (error) {
      if (id === finalId && submitted) finalSubmitting = false;
      status.textContent = error.message;
      if (id === finalId && !state?.final?.locked && !finalSubmitted && !finalSubmitting) {
        finalInput.disabled = false;
        finalSubmit.disabled = false;
      }
    }
  });
}
finalInput.addEventListener("input", () => writeFinal(false));
finalForm.addEventListener("submit", event => {
  event.preventDefault();
  writeFinal(true);
});

const wagerForm = document.querySelector("#wager-form");
const wagerInput = document.querySelector("#phone-wager");
let wagerPending = false;
wagerForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (wagerPending) return;
  wagerPending = true;
  try {
    state = await request("final-wager", { amount: Number(wagerInput.value) });
    render();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    wagerPending = false;
  }
});

function renderStandings(standings) {
  const version = JSON.stringify([identity.slot, standings]);
  if (version === renderedStandings) return;
  renderedStandings = version;

  const winners = standings.filter(team => team.rank === 1);
  document.querySelector("#phone-result-label").textContent = winners.length > 1 ? "Tied for first" : "Winner";
  document.querySelector("#phone-result-label").hidden = !winners.length;
  document.querySelector("#phone-winner").textContent = winners.length
    ? winners.map(team => team.name).join(" & ")
    : "Final scores";
  document.querySelector("#phone-result-fallback").hidden = Boolean(winners.length);

  resultsList.replaceChildren(...standings.map(team => {
    const row = document.createElement("li");
    row.value = team.rank;
    const rank = document.createElement("span");
    const name = document.createElement("span");
    const score = document.createElement("span");
    rank.className = "phone-standing-rank";
    rank.textContent = team.rank;
    name.className = "phone-standing-name";
    name.textContent = team.name;
    score.className = "phone-standing-score";
    score.textContent = (team.score < 0 ? "-$" : "$") + Math.abs(team.score).toLocaleString();
    if (team.seat === identity.slot) {
      row.classList.add("is-your-team");
      const badge = document.createElement("small");
      badge.textContent = "Your team";
      name.append(badge);
    }
    row.append(rank, name, score);
    return row;
  }));
}

function render() {
  if (Number.isInteger(state.slot)) identity.slot = state.slot;
  const finished = Boolean(state.clue?.complete);
  const showingResults = finished && resultsPanel.hidden;
  const heading = finished ? "Game over" : state.teams[identity.slot].name;
  if (title.textContent !== heading) title.textContent = heading;
  finalForm.hidden = finished || !state.final;
  wagerForm.hidden = finished || !state.wager;
  button.hidden = finished || Boolean(state.final || state.wager);
  status.hidden = finished;
  resultsPanel.hidden = !finished;
  if (finished) {
    finalId = null;
    renderStandings(state.clue.standings || []);
    if (showingResults) title.focus();
    return;
  }
  if (state.wager) {
    const { category, max, submitted } = state.wager;
    document.querySelector("#phone-wager-category").textContent = "Final category: " + category;
    document.querySelector("#phone-wager-limit").textContent = "Wager up to " + max.toLocaleString() + " points.";
    wagerInput.max = max;
    wagerInput.disabled = submitted;
    wagerForm.querySelector("button").disabled = submitted;
    status.textContent = submitted ? "Wager locked. Wait for the clue." : "Only your team can see your wager.";
    return;
  }
  if (state.final) {
    renderFinalEntry(state.final);
    return;
  }
  const position = state.queue.indexOf(identity.slot);
  const eligible = state.clue?.eligible.includes(identity.slot);
  const answering = state.clue?.answering === identity.slot;
  button.disabled = pending || answering || !eligible || position >= 0;
  const queued = position >= 0 && eligible;
  button.dataset.state = answering ? "answering" : queued ? "queued" : eligible ? "ready" : "waiting";
  button.textContent = answering ? "Your turn" : queued ? "In the queue" : "Buzz in";
  status.textContent = answering ? "Answer out loud."
    : state.stage === "lobby" ? "Waiting for the host to start."
    : queued ? "Wait for the host to call your team."
    : eligible ? "Buzz when your team is ready."
    : state.clue ? "Your team can’t buzz on this turn." : "Waiting for the next clue.";
}

async function poll() {
  if (!identity) return;
  try {
    state = await request("state");
    render();
  } catch (error) {
    button.disabled = true;
    status.textContent = error.message;
  } finally {
    setTimeout(poll, 350);
  }
}

function enter() {
  form.hidden = true;
  document.querySelector("#phone-game").hidden = false;
  poll();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = form.querySelector("button");
  submit.disabled = true;
  try {
    identity = await request("join", { name: document.querySelector("#team-name").value });
    try { sessionStorage.setItem(key, JSON.stringify(identity)); } catch { /* private browsing */ }
    enter();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

button.addEventListener("click", async () => {
  if (button.disabled || !state?.clue) return;
  pending = true;
  button.disabled = true;
  try {
    state = await request("buzz", { id: state.clue.id });
    render();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    pending = false;
  }
});

if (identity) enter();
