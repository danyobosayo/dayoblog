const customSchema = () => import("./custom-board.mjs");
let openCustomBoardBuilder;
const newBuilderClue = () => ({ q: "", a: "" });
const newBuilderCategory = (index, rows = 3) => ({
  title: "Category " + (index + 1),
  clues: Array.from({length: rows}, newBuilderClue),
});
const newBuilderRound = (index) => ({
  name: "Board " + (index + 1), points: 200 * (index + 1), dailyDoubles: 0,
  categories: Array.from({length: 3}, (_, i) => newBuilderCategory(i)),
});

function draftStorage() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("jeopardy-board-builder", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("drafts");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
}

async function boardDraftAccess(draft) {
  const db = await draftStorage();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", draft ? "readwrite" : "readonly");
    const store = tx.objectStore("drafts");
    const result = draft ? store.put(draft, "current") : store.get("current");
    tx.oncomplete = () => { db.close(); resolve(result.result); };
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

function builderElement(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function builderButton(title, action, className = "btn btn-ghost") {
  const button = builderElement("button", className, title);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function builderField(title, value, update, config = {}) {
  const label = builderElement("label", "builder-field", title);
  const input = builderElement(config.multiline ? "textarea" : "input");
  if (config.min !== undefined) {
    input.type = "number";
    input.min = config.min;
    input.max = config.max;
    input.step = config.step ?? 1;
  } else input.maxLength = config.length ?? 1200;
  input.value = value ?? "";
  if (config.live) {
    input.addEventListener("input", () => update(input.value === "" ? null : Number(input.value)));
  }
  input.addEventListener(config.min !== undefined ? "change" : "input", () => {
    if (config.min === undefined) update(input.value);
    else {
      const changed = Number(input.value);
      const next = input.value === "" && config.optional ? null
        : Math.max(config.min, Math.min(Number(input.max), Number.isFinite(changed)
          ? (config.step === .1 ? Math.round(changed * 10) / 10 : Math.floor(changed)) : config.min));
      input.value = next ?? "";
      update(next);
    }
  });
  label.append(input);
  return label;
}

function builderResize(items, count, create) {
  if (items.length > count && !confirm("Remove the extra items and any clues in them?")) return false;
  items.splice(count);
  while (items.length < count) items.push(create(items.length));
  return true;
}

function clipTime(value) {
  if (!Number.isFinite(value)) return "0:00.0";
  const tenths = Math.floor(Math.max(0, value) * 10);
  return Math.floor(tenths / 600) + ":" + ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
}

function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function initBoardBuilder() {
  const view = $("#view-builder");
  const status = $("#builder-status");
  const library = $("#board-library");
  const publish = $("#board-publish");
  const nav = $("#builder-navigation");
  const panel = $("#builder-clue");
  const grid = $("#builder-grid");
  const name = $("#builder-name");
  const rounds = $("#builder-rounds");
  const source = new URL(captainApi, location.href);
  let draft = { title: "My Jeopardy game", rounds: [newBuilderRound(0)], final: null };
  let r = 0, c = 0, k = 0, saveTimer;
  let revision = Date.now();
  let loaded = false;

  function changed() {
    draft.revision = ++revision;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => boardDraftAccess(draft).catch(() => {
      status.textContent = "This browser could not save the draft on this device.";
    }), 250);
  }

  function renderGrid() {
    const round = draft.rounds[r];
    grid.style.setProperty("--builder-cols", round.categories.length);
    grid.replaceChildren(...round.categories.map((category, index) => {
      const column = builderElement("div", "builder-column");
      const heading = builderButton(category.title || "Category " + (index + 1), () => { c = index; k = 0; render(); }, "btn btn-sm");
      heading.setAttribute("aria-pressed", String(c === index));
      column.append(heading);
      category.clues.forEach((clue, row) => {
        const points = round.points * (row + 1);
        const tile = builderButton("$" + points, () => { c = index; k = row; render(); }, "btn builder-tile");
        tile.classList.toggle("is-written", Boolean(clue.a && (clue.q || clue.image || clue.audio)));
        tile.setAttribute("aria-label", (category.title || "Category " + (index + 1)) + ", $" + points);
        tile.setAttribute("aria-pressed", String(c === index && k === row));
        column.append(tile);
      });
      return column;
    }));
  }

  function attachmentSection(clue, kind) {
    const isAudio = kind === "audio";
    const section = builderElement("div", "builder-file");
    const item = clue[kind];
    const input = builderElement("input");
    input.type = "file";
    input.accept = isAudio ? "audio/mpeg,.mp3" : "image/jpeg,image/png,image/webp";
    const inputLabel = builderElement("label", "builder-field", isAudio ? "MP3 clip" : "Clue image");
    inputLabel.append(input);
    section.append(inputLabel);
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return;
      input.disabled = true;
      try {
        const schema = await customSchema();
        if (file.size > schema.limits[kind]) throw new Error(isAudio ? "Choose an MP3 under 14 MiB." : "Choose an image under 3 MiB.");
        const types = isAudio ? ["audio/mpeg", "audio/mp3", ""] : schema.imageTypes;
        if (!types.includes(file.type)) throw new Error(isAudio ? "Choose an MP3 file." : "Choose a JPEG, PNG, or WebP image.");
        const data = await fileData(file);
        const normalized = isAudio ? data.replace(/^data:[^;]*;/, "data:audio/mpeg;") : data;
        clue[kind] = { data: normalized, name: file.name, ...(isAudio ? { start: 0, end: null } : { alt: "" }) };
        status.textContent = "";
        changed();
        render();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        input.disabled = false;
        input.value = "";
      }
    });
    if (!item) return section;
    const description = builderElement("p", "", item.name);
    const remove = builderButton(isAudio ? "Remove MP3" : "Remove image", () => {
      delete clue[kind];
      changed();
      render();
    }, "btn btn-sm btn-ghost");
    section.append(description);
    if (!isAudio) {
      const image = builderElement("img");
      image.src = item.data;
      image.alt = item.alt || "Clue image preview";
      section.append(image, builderField("Image description", item.alt, value => {
        item.alt = value; image.alt = value || "Clue image preview"; changed();
      }, {length: 200}), remove);
      return section;
    }

    const audio = builderElement("audio", "builder-audio");
    audio.controls = true;
    audio.preload = "metadata";
    audio.src = item.data;
    const meter = builderElement("output", "builder-audio-time", "0:00.0");
    const range = builderElement("div", "builder-inline");
    const start = builderField("Start (seconds)", item.start, value => { item.start = value ?? 0; changed(); }, {min: 0, max: 3600, step: .1, live: true});
    const end = builderField("End (seconds)", item.end, value => { item.end = value; changed(); }, {min: 0, max: 3600, step: .1, optional: true, live: true});
    const setPoint = (field, label) => builderButton(label, () => {
      const time = Math.round(audio.currentTime * 10) / 10;
      item[field] = time;
      (field === "start" ? start : end).querySelector("input").value = time;
      changed();
    }, "btn btn-sm btn-ghost");
    let audition = false;
    audio.addEventListener("timeupdate", () => {
      meter.textContent = clipTime(audio.currentTime) + " / " + clipTime(audio.duration);
      if (audition && item.end !== null && audio.currentTime >= item.end) {
        audition = false;
        audio.pause();
        audio.currentTime = item.end;
      }
    });
    audio.addEventListener("pause", () => { audition = false; });
    audio.addEventListener("loadedmetadata", () => {
      item.duration = audio.duration;
      meter.textContent = clipTime(audio.currentTime) + " / " + clipTime(audio.duration);
      for (const field of [start, end]) field.querySelector("input").max = Math.floor(audio.duration * 10) / 10;
    });
    audio.addEventListener("error", () => {
      status.textContent = "This MP3 could not be decoded. Choose another file.";
    });
    const preview = builderButton("Preview clip", () => {
      if (!Number.isFinite(audio.duration) || item.start >= audio.duration ||
          (item.end !== null && (item.end <= item.start || item.end > audio.duration))) {
        return void (status.textContent = "Set a clip range within the recording.");
      }
      status.textContent = "";
      audio.currentTime = item.start;
      audition = true;
      audio.play().catch(() => { status.textContent = "The MP3 could not play."; });
    });
    range.append(start, end);
    const actions = builderElement("div", "builder-inline");
    actions.append(setPoint("start", "Set start here"), setPoint("end", "Set end here"), preview, remove);
    section.append(audio, meter, range, actions);
    return section;
  }

  function render() {
    const round = draft.rounds[r];
    const category = round.categories[c];
    const clue = category.clues[k];
    name.value = draft.title;
    rounds.value = draft.rounds.length;
    nav.replaceChildren(...draft.rounds.map((board, index) => {
      const button = builderButton(board.name || "Board " + (index + 1), () => { r = index; c = k = 0; render(); });
      button.setAttribute("aria-pressed", String(r === index));
      return button;
    }));

    $("#builder-round-settings").replaceChildren(
      builderField("Board name", round.name, value => {
        round.name = value; nav.children[r].textContent = value || "Board " + (r + 1); changed();
      }, {length: 60}),
      builderField("Categories", round.categories.length, value => {
        if (builderResize(round.categories, value, newBuilderCategory)) {
          c = Math.min(c, value - 1); k = 0;
          round.dailyDoubles = Math.min(round.dailyDoubles, value);
          changed();
        }
        render();
      }, {min: 1, max: 8}),
      builderField("Points per step", round.points, value => { round.points = value; changed(); render(); }, {min: 1, max: 10000}),
      builderField("Daily Doubles", round.dailyDoubles, value => { round.dailyDoubles = value; changed(); }, {min: 0, max: round.categories.length}),
      builderField("Category name", category.title, value => { category.title = value; changed(); renderGrid(); }, {length: 60}),
      builderField("Clues in this category", category.clues.length, value => {
        if (builderResize(category.clues, value, newBuilderClue)) { k = Math.min(k, value - 1); changed(); }
        render();
      }, {min: 1, max: 8}),
    );

    const heading = builderElement("h2", "", "Edit $" + round.points * (k + 1) + " clue");
    panel.replaceChildren(heading,
      builderField("Clue", clue.q, value => { clue.q = value; changed(); renderGrid(); }, {multiline: true}),
      builderField("Answer", clue.a, value => { clue.a = value; changed(); renderGrid(); }, {multiline: true, length: 800}),
      attachmentSection(clue, "image"), attachmentSection(clue, "audio"),
    );
    renderGrid();

    const finalBox = $("#builder-final");
    const toggle = builderElement("label", "opt");
    const checkbox = builderElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(draft.final);
    checkbox.addEventListener("change", () => {
      if (!checkbox.checked && draft.final && Object.values(draft.final).some(Boolean) &&
          !confirm("Remove the Final Jeopardy clue?")) { checkbox.checked = true; return; }
      draft.final = checkbox.checked ? { category: "", q: "", a: "" } : null;
      changed();
      render();
    });
    toggle.append(checkbox, " Include Final Jeopardy");
    finalBox.replaceChildren(toggle);
    if (draft.final) {
      for (const [key, label] of [["category", "Final category"], ["q", "Final clue"], ["a", "Final answer"]]) {
        finalBox.append(builderField(label, draft.final[key], value => {
          draft.final[key] = value; changed();
        }, {multiline: key !== "category", length: key === "category" ? 80 : key === "a" ? 800 : 1200}));
      }
    }
  }

  async function open() {
    $("#version-dialog").close();
    if (!loaded) {
      try { draft = await boardDraftAccess() || draft; }
      catch { status.textContent = "Drafts could not be loaded on this browser."; }
      revision = Number(draft.revision) || revision;
      loaded = true;
    }
    document.body.dataset.view = "builder";
    render();
    $("#leave-builder").focus();
  }

  function leave() {
    panel.querySelector("audio")?.pause();
    document.body.dataset.view = "setup";
    $("#version-settings").focus();
  }

  function activate(board) {
    panel.querySelector("audio")?.pause();
    setCustomBoard(board);
    leave();
  }

  async function request(path = "boards", options) {
    const response = await fetch(new URL(path, source), options);
    if (response.status === 503 || !response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Public boards are unavailable on this preview. Open the Air preview to publish or browse.");
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The board could not be saved.");
    return result;
  }

  async function loadPublic(id) {
    const board = await request("boards/" + encodeURIComponent(id));
    for (const round of board.rounds) {
      for (const category of round.categories) {
        for (const clue of category.clues) {
          for (const item of [clue.image, clue.media]) {
            if (item) item.src = new URL(item.src, source).href;
          }
        }
      }
    }
    return board;
  }

  name.addEventListener("input", () => { draft.title = name.value; changed(); });
  rounds.addEventListener("change", () => {
    const value = Math.max(1, Math.min(4, Math.floor(Number(rounds.value) || 1)));
    if (builderResize(draft.rounds, value, newBuilderRound)) {
      r = Math.min(r, value - 1); c = k = 0; changed();
    }
    render();
  });
  $("#open-board-builder").addEventListener("click", open);
  openCustomBoardBuilder = open;
  $("#leave-builder").addEventListener("click", () => { leave(); $("#version-dialog").showModal(); });
  $("#builder-play").addEventListener("click", async () => {
    try {
      const { makeBoard } = await customSchema();
      activate({ ...makeBoard(draft, file => file.data), revision: "draft-" + revision });
    } catch (error) { status.textContent = error.message; }
  });
  $("#builder-public").addEventListener("click", async () => {
    try {
      const { makeBoard } = await customSchema();
      makeBoard(draft, file => file.data);
      $("#publish-status").replaceChildren();
      publish.showModal();
    } catch (error) { status.textContent = error.message; }
  });
  $("#confirm-board-publish").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const message = $("#publish-status");
    button.disabled = true;
    message.textContent = "Publishing…";
    try {
      const { id } = await request("boards", {
        method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(draft),
      });
      const url = new URL(location.pathname, location.origin);
      url.searchParams.set("board", id);
      const link = builderElement("a", "", "Open shared board");
      link.href = url.href;
      const copy = builderButton("Copy link", async () => {
        try { await navigator.clipboard.writeText(url.href); copy.textContent = "Copied"; }
        catch { copy.textContent = "Copy the shared board link"; }
      }, "btn btn-ghost btn-sm");
      message.replaceChildren(link, " ", copy);
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  });
  $("#open-board-library").addEventListener("click", async () => {
    const message = $("#library-status");
    const results = $("#library-results");
    $("#version-dialog").close();
    library.showModal();
    results.replaceChildren();
    message.textContent = "Loading boards…";
    try {
      const boards = await request();
      message.textContent = boards.length ? "" : "Published boards will appear here.";
      for (const board of boards) {
        const row = builderElement("div", "library-row");
        const play = builderButton("Use board", async () => {
          play.disabled = true;
          try { const selected = await loadPublic(board.id); library.close(); activate(selected); }
          catch (error) { message.textContent = error.message; play.disabled = false; }
        }, "btn btn-ghost btn-sm");
        row.append(builderElement("p", "", board.title), play);
        results.append(row);
      }
    } catch (error) { message.textContent = error.message; }
  });
  library.addEventListener("close", () => $("#version-settings").focus());

  const boardId = new URLSearchParams(location.search).get("board");
  if (boardId) loadPublic(boardId).then(activate).catch(error => toast(error.message));
  else if (selectedVersion === "custom") {
    Promise.all([boardDraftAccess(), customSchema()]).then(([saved, { makeBoard }]) => {
      if (saved && !loaded && selectedVersion === "custom") {
        try {
          const board = makeBoard(saved, file => file.data);
          setCustomBoard({ ...board, revision: "draft-" + (Number(saved.revision) || revision) });
        } catch { /* An unfinished draft remains available in the builder. */ }
      }
    }).catch(() => {});
  }
  view.addEventListener("keydown", event => {
    if (event.key === "Escape" && !publish.open) event.stopPropagation();
  });
}
