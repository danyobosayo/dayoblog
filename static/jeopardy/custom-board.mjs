export const limits = { rounds: 4, categories: 8, clues: 8, image: 3 * 1024 ** 2, audio: 14 * 1024 ** 2, total: 24 * 1024 ** 2 };
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];

function text(value, length, label) {
  if (typeof value !== "string" || !value.trim() || value.length > length) {
    throw new Error("Enter " + label + ".");
  }
  return value.trim();
}

function count(items, limit, label) {
  if (!Array.isArray(items) || !items.length || items.length > limit) {
    throw new Error("Choose between 1 and " + limit + " " + label + ".");
  }
  return items;
}

export function makeBoard(draft, assetSource) {
  const title = text(draft?.title, 70, "a game name");
  let bytes = 0;
  function asset(attachment, kind) {
    const allowed = kind === "audio" ? ["audio/mpeg"] : imageTypes;
    const matches = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(attachment?.data ?? "");
    if (!matches || !allowed.includes(matches[1]) || matches[2].length % 4) {
      throw new Error("Use MP3 audio or a JPEG, PNG, or WebP image.");
    }
    const size = matches[2].length * 3 / 4 - (matches[2].endsWith("==") ? 2 : +matches[2].endsWith("="));
    bytes += size;
    if (size > limits[kind] || bytes > limits.total) {
      throw new Error("This board exceeds its attachment limit. Use shorter audio or smaller images.");
    }
    return assetSource({ type: matches[1], base64: matches[2], data: attachment.data });
  }

  const rounds = count(draft?.rounds, limits.rounds, "boards").map((round, r) => {
    const name = text(round?.name, 60, "a name for board " + (r + 1));
    const points = round?.points;
    const dailyDoubles = round?.dailyDoubles;
    if (!Number.isInteger(points) || points < 1 || points > 10000) throw new Error("Enter a point increment from 1 to 10,000.");
    const categories = count(round?.categories, limits.categories, "categories").map((category, c) => {
      const title = text(category?.title, 60, "a name for category " + (c + 1));
      const clues = count(category?.clues, limits.clues, "clues per category").map((clue, k) => {
        const label = name + " / " + title + " / " + points * (k + 1);
        if (typeof clue?.q !== "string" || typeof clue?.a !== "string") throw new Error("Enter the clue and answer for " + label + ".");
        const q = clue.q.trim() || (clue.image ? "Identify the image." : clue.audio ? "Listen to the clip." : "");
        const result = { q: text(q, 1200, "a clue for " + label), a: text(clue.a, 800, "an answer for " + label) };
        if (clue.image) {
          result.image = { src: asset(clue.image, "image"), alt: String(clue.image.alt || "").slice(0, 200) || "Clue image" };
        }
        if (clue.audio) {
          const start = clue.audio.start ?? 0;
          const end = clue.audio.end ?? null;
          const duration = Number.isFinite(clue.audio.duration) ? Math.min(3600, clue.audio.duration) : 3600;
          if (!Number.isFinite(start) || start < 0 || start >= duration ||
              (end !== null && (!Number.isFinite(end) || end <= start || end > duration))) {
            throw new Error("Set an audio end time later than its start for " + label + ".");
          }
          result.media = { type: "audio", src: asset(clue.audio, "audio"), start, ...(end === null ? {} : { end }) };
        }
        return result;
      });
      return { id: "board-" + r + "-category-" + c, title, clues };
    });
    if (!Number.isInteger(dailyDoubles) || dailyDoubles < 0 || dailyDoubles > categories.length) {
      throw new Error("Set Daily Doubles between zero and the number of categories on " + name + ".");
    }
    const rows = Math.max(...categories.map(category => category.clues.length));
    return { name, dailyDoubles, categories, values: Array.from({length: rows}, (_, i) => points * (i + 1)) };
  });

  const finals = draft.final ? [{
    category: text(draft.final.category, 80, "a Final Jeopardy category"),
    q: text(draft.final.q, 1200, "a Final Jeopardy clue"),
    a: text(draft.final.a, 800, "a Final Jeopardy answer"),
  }] : [];
  return { title, rounds, finals };
}
