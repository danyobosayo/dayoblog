const JEOPARDY_THEMES = {
  original: "Original",
  thanksgiving: "Thanksgiving",
  ignite: "Ignite",
  christmas: "Christmas",
  jungle: "Jungle",
  neo: "Black & White Neo",
};

const JEOPARDY_VERSIONS = {
  college: { name: "College Group", theme: "original", board: COLLEGE_BOARD, maxColumns: 6 },
  thanksgiving: { name: "Thanksgiving Potluck", theme: "thanksgiving", board: THANKSGIVING_BOARD, maxColumns: 6 },
  ignite: { name: "Ignite", theme: "ignite", maxColumns: 8, importBoard: true },
};

function readPreference(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

function writePreference(name, value) {
  try { localStorage.setItem(name, value); } catch { /* private browsing */ }
}

const VERSION_KEY = "jeopardy-version-v1";
const IGNITE_BOARD_KEY = "jeopardy-ignite-board-v1";
const savedVersion = readPreference(VERSION_KEY);
let selectedVersion = Object.hasOwn(JEOPARDY_VERSIONS, savedVersion) ? savedVersion : "thanksgiving";

function parseIgniteBoard(text) {
  const board = JSON.parse(text);
  if (board?.version !== 1 || typeof board.revision !== "string" ||
      !/^[a-z0-9-]{1,64}$/.test(board.revision) || !Array.isArray(board.categories) ||
      board.categories.length !== 8 ||
      !Array.isArray(board.values) || board.values.length !== 5 ||
      !board.values.every((value, index) => value === 200 * (index + 1))) {
    throw new Error("Use an Ignite board file with eight categories and five clue rows.");
  }
  const titles = new Set();
  const categories = board.categories.map(category => {
    if (typeof category?.title !== "string" || !/^[a-z0-9][a-z0-9 ’'&/-]{0,40}$/i.test(category.title) ||
        !Array.isArray(category.clues) || category.clues.length !== board.values.length) {
      throw new Error("Every category needs a title and one clue for each dollar value.");
    }
    const id = category.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
    if (titles.has(id)) throw new Error("Category names need to be unique.");
    titles.add(id);
    const clues = category.clues.map(clue => {
      if (typeof clue?.q !== "string" || !clue.q.trim() || clue.q.length > 1000 ||
          typeof clue.a !== "string" || clue.a.length > 400 ||
          (clue.note !== undefined && (typeof clue.note !== "string" || clue.note.length > 500))) {
        throw new Error("Every clue needs a prompt and a valid answer field.");
      }
      const { q, a, note } = clue;
      const mediaPending = clue.mediaPending === true;
      const media = clue.media;
      if (media && (media.type !== "audio" || typeof media.src !== "string" ||
          !/^clips\/ignite\/[a-z0-9][a-z0-9_.-]*\.mp3$/i.test(media.src) ||
          (media.start != null && (!Number.isFinite(media.start) || media.start < 0)) ||
          (media.end != null && (!Number.isFinite(media.end) || media.end <= (media.start || 0))))) {
        throw new Error("Use an Ignite MP3 path and valid start and end times.");
      }
      return { q, a, note, mediaPending, media: media ? {
        type: "audio", src: media.src, start: media.start, end: media.end,
        manualCutoff: media.manualCutoff === true,
      } : null };
    });
    return { id, title: category.title, clues };
  });
  return {
    revision: board.revision,
    rounds: [{ name: "Ignite Jeopardy!", values: board.values, dailyDoubles: 5, categories }],
    finals: [],
  };
}

try {
  const previousBoard = readPreference(IGNITE_BOARD_KEY);
  if (previousBoard) JEOPARDY_VERSIONS.ignite.board = parseIgniteBoard(previousBoard);
} catch { /* The host can load a replacement board. */ }

function themeForVersion() {
  const theme = readPreference(`jeopardy-theme-${selectedVersion}`);
  return Object.hasOwn(JEOPARDY_THEMES, theme) ? theme : JEOPARDY_VERSIONS[selectedVersion].theme;
}

function initVersions(onVersionChange) {
  const dialog = document.querySelector("#version-dialog");
  const versionList = document.querySelector("#game-versions");
  const setupTheme = document.querySelector("#setup-theme");
  const importField = document.querySelector("#ignite-board-import");
  const input = document.querySelector("#ignite-board-file");
  const status = document.querySelector("#ignite-board-status");
  const inGameTheme = document.querySelector("#set-theme");

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    setupTheme.value = theme;
    inGameTheme.value = theme;
  }

  function selectVersion() {
    const version = JEOPARDY_VERSIONS[selectedVersion];
    document.querySelector("#game-version-label").textContent = version.name;
    document.title = `${version.name} Jeopardy`;
    importField.classList.toggle("hidden", !version.importBoard);
    status.textContent = version.board ? "Ignite board loaded on this browser." : "Choose the host’s Ignite board file.";
    applyTheme(themeForVersion());
    onVersionChange();
  }

  for (const [id, name] of Object.entries(JEOPARDY_THEMES)) {
    setupTheme.add(new Option(name, id));
    inGameTheme.add(new Option(name, id));
  }
  for (const [id, version] of Object.entries(JEOPARDY_VERSIONS)) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "game-version";
    radio.value = id;
    radio.checked = id === selectedVersion;
    label.append(radio, version.name);
    versionList.append(label);
  }

  versionList.addEventListener("change", ({ target }) => {
    selectedVersion = target.value;
    writePreference(VERSION_KEY, selectedVersion);
    selectVersion();
  });
  for (const select of [setupTheme, inGameTheme]) {
    select.addEventListener("change", () => {
      writePreference(`jeopardy-theme-${selectedVersion}`, select.value);
      applyTheme(select.value);
    });
  }
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 128000) throw new Error("Choose an Ignite board JSON file under 128 KB.");
      const text = await file.text();
      JEOPARDY_VERSIONS.ignite.board = parseIgniteBoard(text);
      writePreference(IGNITE_BOARD_KEY, text);
      if (selectedVersion === "ignite") selectVersion();
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? "Choose a valid Ignite board JSON file." : error.message;
    } finally {
      input.value = "";
    }
  });
  document.querySelector("#version-settings").addEventListener("click", () => dialog.showModal());
  selectVersion();
}
