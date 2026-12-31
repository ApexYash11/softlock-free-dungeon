/** The public address. Everything shared points here, even from a local copy. */
export const SITE = "https://softlock-free-dungeon.vercel.app/";

/** Everyone gets the same dungeon on the same UTC date: 31 Dec 2026 is seed 20261231. */
export function dailySeed(now = new Date()) {
  return now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
}

/** A whole number that fits in 32 bits, or null. */
export function parseSeed(text) {
  if (!/^\d{1,10}$/.test(text ?? "")) return null;
  const seed = Number(text);
  return seed <= 0xffffffff ? seed : null;
}

export function seedUrl(seed, base = SITE) {
  const url = new URL(base);
  url.search = `?seed=${seed}`;
  url.hash = "";
  return url.href;
}

export function formatTime(ms) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "no undos", "2 undos, asked Blood once": what help a run used. */
export function helpUsed({ undos, checks, assisted }) {
  const parts = [undos ? plural(undos, "undo") : "no undos"];
  if (checks) parts.push(`asked Blood ${checks === 1 ? "once" : `${checks} times`}`);
  if (assisted) parts.push("saw the route");
  return parts.join(", ");
}

/**
 * Opens X's composer with a draft. The player still has to press Post.
 * `result` is null before the end, or `{ won, time, moves, undos, checks, assisted, fatal }`.
 */
export function xPostUrl({ seed, shortest, doomedShare, result }) {
  let lead = `${doomedShare}% of the positions in this 7×7 dungeon are already unwinnable. Can you get out?`;
  if (result?.won) {
    lead = `I escaped a dungeon where ${doomedShare}% of positions are unwinnable.\n${result.time}, ${plural(result.moves, "move")} (shortest ${shortest}), ${helpUsed(result)}.`;
  } else if (result) {
    const late = result.moves - result.fatal;
    lead = `Blood says I was doomed on move ${result.fatal}.${late ? ` I kept walking for ${late} more.` : ""}\nCan you get out?`;
  }
  const url = new URL("https://x.com/intent/tweet");
  url.searchParams.set("text", `${lead}\n\nSeed ${seed}, every future searched live by Blood in WASM:`);
  url.searchParams.set("url", seedUrl(seed));
  return url.href;
}

const previousDay = (seed) => dailySeed(new Date(Date.UTC(Math.floor(seed / 10000), (Math.floor(seed / 100) % 100) - 1, (seed % 100) - 1)));

/** The streak after winning `today`'s dungeon. */
export function extendStreak(saved, today) {
  if (saved?.last === today) return saved;
  return { last: today, days: saved?.last === previousDay(today) ? saved.days + 1 : 1 };
}

/** Days in a row that still count: the last win was today or yesterday. */
export function currentStreak(saved, today) {
  return saved && (saved.last === today || saved.last === previousDay(today)) ? saved.days : 0;
}
