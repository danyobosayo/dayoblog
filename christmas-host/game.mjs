export const initialNames = ['Reindeer', 'Snowmen', 'Gingerbread', 'Candy Canes',
  'Penguins', 'Jingle Bells', 'Evergreens', 'Stockings'];

export function newGame(code, owner) {
  return { code, owner, revision: 0, names: [...initialNames], scores: initialNames.map(() => 0),
    history: [], recent: [] };
}

export function snapshot(game, host) {
  const { code, revision, names, scores } = game;
  const result = { code, revision, names, scores };
  if (host) {
    const last = game.history.at(-1);
    result.last = last && (last.before ? { reset: true } : last);
    result.recent = game.recent;
  }
  return result;
}

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValid(condition, message) {
  if (!condition) throw new RequestError(400, message);
}

function cleanName(value) {
  requireValid(typeof value === 'string', 'Give every team a name.');
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  requireValid(name && name.length <= 22 && /[\p{L}\p{N}\p{S}\p{P}]/u.test(name)
    && !/[\p{Cc}\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(name),
    'Use 1 to 22 characters per team.');
  return name;
}

export function applyAction(game, action) {
  requireValid(typeof action?.id === 'string' && /^[a-f0-9]{32}$/.test(action.id), 'Invalid request.');
  const { id, revision, type, team, amount } = action;
  if (game.recent.includes(id)) return false;
  if (revision !== game.revision) {
    throw new RequestError(409, 'The scores changed. Check the latest totals and try again.');
  }
  if (type === 'award') {
    requireValid(Number.isInteger(team) && team >= 0 && team < game.names.length, 'Select a team.');
    requireValid(Number.isInteger(amount) && amount !== 0 && Math.abs(amount) <= 9999,
      'Use a whole number between 1 and 9,999.');
    const total = game.scores[team] + amount;
    requireValid(Math.abs(total) <= 99999, 'Team totals cannot exceed 99,999 points.');
    game.scores[team] = total;
    game.history.push({ team, amount });
  } else if (type === 'rename') {
    requireValid(Array.isArray(action.names) && action.names.length === game.names.length,
      'Give every team a name.');
    const names = action.names.map(cleanName);
    requireValid(new Set(names.map(n => n.toLowerCase())).size === names.length,
      'Give each team a different name.');
    game.names = names;
  } else if (type === 'reset') {
    requireValid(game.scores.some(Boolean), 'All scores are already zero.');
    game.history.push({ before: game.scores });
    game.scores = game.names.map(() => 0);
  } else if (type === 'undo') {
    const last = game.history.pop();
    requireValid(last, 'There are no more scores to undo.');
    if (last.before) game.scores = last.before;
    else game.scores[last.team] -= last.amount;
  } else {
    throw new RequestError(400, 'Unknown score change.');
  }
  game.recent = [...game.recent.slice(-15), id];
  game.history = game.history.slice(-500);
  game.revision++;
  return true;
}
