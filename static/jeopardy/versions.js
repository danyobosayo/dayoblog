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
  ignite: { name: "Ignite", theme: "ignite", board: IGNITE_BOARD, maxColumns: 8 },
  custom: { name: "Custom", theme: "original", maxColumns: 8 },
};

function readPreference(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

function writePreference(name, value) {
  try { localStorage.setItem(name, value); } catch { /* private browsing */ }
}

const VERSION_KEY = "jeopardy-version-v1";
const savedVersion = readPreference(VERSION_KEY);
let selectedVersion = Object.hasOwn(JEOPARDY_VERSIONS, savedVersion) ? savedVersion : "thanksgiving";
let refreshVersion;

function setCustomBoard(board) {
  JEOPARDY_VERSIONS.custom.board = board;
  selectedVersion = "custom";
  writePreference(VERSION_KEY, selectedVersion);
  refreshVersion();
}

function themeForVersion() {
  const theme = readPreference(`jeopardy-theme-${selectedVersion}`);
  return Object.hasOwn(JEOPARDY_THEMES, theme) ? theme : JEOPARDY_VERSIONS[selectedVersion].theme;
}

function initVersions(onVersionChange) {
  const dialog = document.querySelector("#version-dialog");
  const versionList = document.querySelector("#game-versions");
  const setupTheme = document.querySelector("#setup-theme");
  const inGameTheme = document.querySelector("#set-theme");

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    setupTheme.value = theme;
    inGameTheme.value = theme;
  }

  function selectVersion() {
    const version = JEOPARDY_VERSIONS[selectedVersion];
    document.querySelector("#game-version-label").textContent = version.board?.title || version.name;
    document.title = version.board?.title || `${version.name} Jeopardy`;
    document.querySelector("#custom-entry").classList.toggle("hidden", selectedVersion !== "custom");
    versionList.querySelectorAll("input").forEach(input => { input.checked = input.value === selectedVersion; });
    applyTheme(themeForVersion());
    onVersionChange();
  }

  const themes = Object.entries(JEOPARDY_THEMES);
  setupTheme.setOptions(themes);
  inGameTheme.setOptions(themes);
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
  document.querySelector("#version-settings").addEventListener("click", () => dialog.showModal());
  refreshVersion = selectVersion;
  selectVersion();
}
