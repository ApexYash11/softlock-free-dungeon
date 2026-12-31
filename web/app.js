import { createCore, TILE, SIZE, positionOf, hasKey, doorOpen, isCracked, hasCollapsed } from "./core.js";
import { dailySeed, parseSeed, seedUrl, xPostUrl, formatTime, plural, extendStreak, currentStreak } from "./seed.js";
import { createStage } from "./scene.js";
import { drawCard } from "./card.js";
import { play, setMuted } from "./sound.js";

const $ = (id) => document.getElementById(id);
const DELTA = [-SIZE, 1, SIZE, -1];
const NAMES = ["up", "right", "down", "left"];
const KEYS = {
  ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3,
  KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3,
};
// A doomed player who keeps walking is told the truth after this many moves.
const MERCY = 20;

const stage = createStage($("board"));
const saved = loadSaved();
let core;
let puzzle;
let game;

function loadSaved() {
  try { return JSON.parse(localStorage.getItem("softlock-free-dungeon")) ?? {}; } catch { return {}; }
}
function save() {
  // Private windows can refuse storage; the game works without it.
  try { localStorage.setItem("softlock-free-dungeon", JSON.stringify(saved)); } catch { /* not saved */ }
}

/** Search every future from a state, and time it. */
function survey(state) {
  const from = performance.now();
  const result = core.survey(puzzle.board, state);
  return { ...result, ms: performance.now() - from };
}

function newGame() {
  return {
    trail: [{ state: puzzle.start, ...puzzle.survey }],
    facing: 2, undos: 0, checks: 0, runningSince: null, elapsed: 0,
    end: null, // null while playing, then "won" or "doomed"
  };
}

const now = () => game.trail[game.trail.length - 1];
const moves = () => game.trail.length - 1;
/** The move that made the exit unreachable, or 0 while there is still a way out. */
const fatalMove = () => Math.max(0, game.trail.findIndex((step) => !step.alive));
const elapsed = () => game.elapsed + (game.runningSince === null ? 0 : performance.now() - game.runningSince);
const doomedShare = () => Math.round((puzzle.survey.doomed / puzzle.survey.reachable) * 100);

function pause() {
  game.elapsed = elapsed();
  game.runningSince = null;
}

// ── Rendering ───────────────────────────────────────────────────────────────

function sceneOf() {
  const { state } = now();
  const scene = { board: puzzle.board, state, facing: game.facing };
  if (game.end === "doomed") {
    const n = fatalMove();
    scene.fatal = { from: positionOf(game.trail[n - 1].state), to: positionOf(game.trail[n].state) };
  } else if (puzzle.revealed && !game.end) {
    let at = positionOf(state);
    scene.route = (core.solve(puzzle.board, state) ?? []).map((d) => (at += DELTA[d]));
  }
  return scene;
}

function describeBoard() {
  const { state } = now();
  const where = (cell) => `row ${Math.floor(cell / SIZE) + 1}, column ${(cell % SIZE) + 1}`;
  const at = positionOf(state);
  const ways = NAMES.flatMap((name, d) => {
    if (core.step(puzzle.board, state, d) === state) return [];
    return [isCracked(puzzle.board[at + DELTA[d]]) ? `${name} (cracked)` : name];
  });
  return `Dungeon, 7 by 7. You are at ${where(at)}${isCracked(puzzle.board[at]) ? ", on a cracked floor" : ""}. `
    + `Key: ${hasKey(state) ? "collected" : where(puzzle.board.indexOf(TILE.KEY))}. `
    + `Door: ${where(puzzle.board.indexOf(TILE.DOOR))}, ${doorOpen(state) ? "open" : "locked"}. `
    + `Exit: ${where(puzzle.board.indexOf(TILE.EXIT))}. You can move ${ways.join(", ") || "nowhere"}.`;
}

const say = (message) => { $("status").textContent = message; };
const renderTime = () => { $("time").textContent = formatTime(elapsed()); };

function render({ animate = false } = {}) {
  const { reachable, ms } = now();
  stage.show(sceneOf(), { animate });
  $("board").setAttribute("aria-label", describeBoard());
  $("moves").textContent = moves();
  $("searched").textContent = `Searched ${reachable.toLocaleString("en")} ${reachable === 1 ? "position" : "positions"} in ${ms < 0.1 ? "under 0.1" : ms.toFixed(1)} ms`;
  $("undo").disabled = moves() === 0;
  $("restart").disabled = moves() === 0;
  $("reveal").textContent = puzzle.revealed ? "Hide route" : "Show route";
  $("reveal").setAttribute("aria-pressed", String(puzzle.revealed));
  $("reveal").disabled = Boolean(game.end);
  $("controls").hidden = Boolean(game.end);
  $("ending").hidden = !game.end;
  $("post").href = xPostUrl(shareDetails());
  $("post").hidden = false;
  renderTime();
}

function renderStreak() {
  const days = currentStreak(saved.streak, dailySeed());
  $("streak").hidden = days === 0;
  $("streak").textContent = `${plural(days, "day")} in a row`;
}

// ── Play ────────────────────────────────────────────────────────────────────

function move(direction) {
  if (!game || game.end) return;
  const before = now().state;
  const after = core.step(puzzle.board, before, direction);
  game.facing = direction;
  if (after === before) return bump(before, direction);

  game.runningSince ??= performance.now();
  game.trail.push({ state: after, ...survey(after) });
  const left = puzzle.board[positionOf(before)];
  const collapsed = hasCollapsed(after, left);
  if (puzzle.board[positionOf(after)] === TILE.EXIT) return win();
  if (doorOpen(after) && !doorOpen(before)) {
    play("door");
    say("The door opens. Cracked floors still fall on this side.");
  } else if (hasKey(after) && !hasKey(before)) {
    play("key");
    say("You have the key. Is there still a way to the door?");
  } else if (collapsed) {
    play("collapse");
    say("The floor falls away behind you.");
  } else {
    play("step");
    if (isCracked(puzzle.board[positionOf(after)])) say("Cracked floor. It will fall when you step off it.");
  }

  const stuck = [0, 1, 2, 3].every((d) => core.step(puzzle.board, after, d) === after);
  if (stuck || (!now().alive && moves() - fatalMove() >= MERCY)) return doom(stuck ? "There is nowhere left to step." : "You have been walking in a sealed tomb.", { animate: true });
  render({ animate: true });
}

function bump(state, direction) {
  const at = positionOf(state);
  const target = at + DELTA[direction];
  const inside = direction % 2 === 0 ? target >= 0 && target < SIZE * SIZE : Math.floor(target / SIZE) === Math.floor(at / SIZE);
  const tile = inside ? puzzle.board[target] : TILE.WALL;
  play("bump");
  if (tile === TILE.DOOR) say("Locked. You need the key.");
  else if (hasCollapsed(state, tile)) say("That floor is gone.");
  render();
}

function undo() {
  if (!game || moves() === 0) return;
  game.trail.pop();
  game.undos += 1;
  play("undo");
  say("You take that step back.");
  render();
}

function ask() {
  if (!game || game.end) return;
  game.checks += 1;
  const { alive, reachable } = now();
  if (!alive) return doom("You asked. Blood had known all along.");
  play("safe");
  say(`Not yet. Blood searched ${reachable.toLocaleString("en")} positions, and at least one leads out.`);
}

function finish(kind, { title, text, animate }) {
  pause();
  game.end = kind;
  $("ending").dataset.kind = kind;
  $("ending-title").textContent = title;
  $("ending-text").textContent = text;
  $("rewind").hidden = kind === "won";
  $("another").hidden = kind !== "won";
  say("");
  render({ animate });
  $("ending-title").focus({ preventScroll: true });
}

function win() {
  play("win");
  if (puzzle.seed === dailySeed() && !puzzle.assisted) {
    saved.streak = extendStreak(saved.streak, puzzle.seed);
    save();
    renderStreak();
  }
  const extra = moves() - puzzle.route.length;
  finish("won", {
    title: "You got out",
    text: `${plural(moves(), "move")} in ${formatTime(elapsed())}. ${extra ? `The shortest escape is ${puzzle.route.length}.` : "No escape is shorter."}`,
    animate: true,
  });
}

function doom(why, { animate = false } = {}) {
  play("doom");
  const n = fatalMove();
  const late = moves() - n;
  $("rewind").textContent = `Rewind to before move ${n}`;
  finish("doomed", {
    title: `Doomed on move ${n}`,
    text: `${why} After move ${n}, no route led out${late ? `, and you walked ${late} more` : ""}. The arrow marks it.`,
    animate,
  });
}

function rewind() {
  game.undos += moves() - fatalMove() + 1;
  game.trail.length = fatalMove();
  game.end = null;
  game.runningSince = performance.now();
  play("undo");
  say("Back to when there was still a way out.");
  render();
  $("board").focus({ preventScroll: true });
}

function restart() {
  game = newGame();
  say("Get the key, open the door, reach the light. Cracked floors fall once you step off them.");
  render();
}

// ── Opening a dungeon ───────────────────────────────────────────────────────

const RATINGS = [[160, "Merciless"], [130, "Cruel"], [0, "Tricky"]];

function openSeed(seed, { push = false } = {}) {
  puzzle = { ...core.generate(seed), revealed: false, assisted: false };
  puzzle.route = core.solve(puzzle.board, puzzle.start);
  puzzle.facts = core.judge(puzzle.board);
  if (!puzzle.route || !puzzle.facts || !core.verify(puzzle.board, puzzle.start, puzzle.route)) {
    throw new Error(`The escape route for seed ${seed} failed verification.`);
  }
  puzzle.survey = survey(puzzle.start);

  const daily = seed === dailySeed();
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  puzzle.rating = RATINGS.find(([least]) => puzzle.facts.score >= least)[1];
  $("edition").textContent = `${daily ? today : `Dungeon ${seed}`}, ${puzzle.rating.toLowerCase()}`;
  $("daily").hidden = daily;
  $("best").textContent = puzzle.route.length;
  $("share").textContent = `${doomedShare()}%`;
  showVerified("ok", "Escape proven", `Blood drew ${puzzle.drawn.toLocaleString("en")} dungeons for this seed and kept the cruellest it could still escape. Its shortest route passes ${plural(puzzle.facts.traps, "step")} where one wrong move dooms you.`);
  $("seed").value = seed;
  seedMessage();
  const url = seedUrl(seed, location.href);
  if (push && url !== location.href) history.pushState(null, "", url);
  for (const id of ["card", "link", "ask"]) $(id).disabled = false;
  restart();
}

function showVerified(state, title, detail) {
  $("verified").dataset.state = state;
  $("verified-title").textContent = title;
  $("verified-detail").textContent = detail;
}

function seedMessage(error) {
  $("seed-help").textContent = error ?? "Any whole number up to 4294967295.";
  $("seed-help").classList.toggle("error", Boolean(error));
}

function fail(error) {
  console.error(error);
  game = undefined;
  $("edition").textContent = "This dungeon could not be opened.";
  showVerified("failed", "Escape not proven", error.message);
  say("Try another seed, or reload the page.");
  for (const id of ["card", "link", "ask", "undo", "reveal", "restart"]) $(id).disabled = true;
  $("post").hidden = true;
}

function attempt(action) {
  try { action(); } catch (error) { fail(error); }
}

function openFromLocation() {
  const text = new URLSearchParams(location.search).get("seed");
  const seed = text === null ? dailySeed() : parseSeed(text);
  openSeed(seed ?? dailySeed());
  if (seed === null) seedMessage("That link had an invalid seed, so this is today’s dungeon.");
}

const openRandom = () => attempt(() => openSeed(crypto.getRandomValues(new Uint32Array(1))[0], { push: true }));

// ── Sharing ─────────────────────────────────────────────────────────────────

function shareDetails() {
  return {
    seed: puzzle.seed,
    shortest: puzzle.route.length,
    doomedShare: doomedShare(),
    result: game.end ? {
      won: game.end === "won", time: formatTime(game.elapsed), moves: moves(), fatal: fatalMove(),
      undos: game.undos, checks: game.checks, assisted: puzzle.assisted,
    } : null,
  };
}

async function copyLink() {
  const url = seedUrl(puzzle.seed);
  try {
    await navigator.clipboard.writeText(url);
    shared("Puzzle link copied.");
  } catch {
    window.prompt("Copy this puzzle link:", url);
  }
}

const shared = (message) => { $("share-status").textContent = message; };

async function downloadCard() {
  // A win shows the untouched board, so the card never gives the route away.
  const scene = game.end === "doomed" ? sceneOf() : { board: puzzle.board, state: puzzle.start };
  const canvas = await drawCard({ ...shareDetails(), scene, url: seedUrl(puzzle.seed) });
  canvas.toBlob((blob) => {
    if (!blob) return shared("The share card could not be created.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `softlock-free-dungeon-${puzzle.seed}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    shared("Share card downloaded.");
  }, "image/png");
}

// ── Input ───────────────────────────────────────────────────────────────────

addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
  const direction = KEYS[event.code];
  if (direction !== undefined) {
    event.preventDefault();
    move(direction);
  } else if (!event.repeat && !game?.end && (event.code === "KeyZ" || event.code === "Backspace")) {
    event.preventDefault();
    undo();
  }
});

$("controls").addEventListener("click", (event) => {
  const button = event.target.closest("[data-dir]");
  if (button) move(Number(button.dataset.dir));
});

// On the board, a swipe moves one tile that way and a tap moves toward an adjacent tile.
let touch = null;
$("board").addEventListener("pointerdown", (event) => {
  touch = { x: event.clientX, y: event.clientY, id: event.pointerId };
  $("board").setPointerCapture(event.pointerId);
});
$("board").addEventListener("pointercancel", () => { touch = null; });
$("board").addEventListener("pointerup", (event) => {
  if (!game || !touch || touch.id !== event.pointerId) return;
  const dx = event.clientX - touch.x;
  const dy = event.clientY - touch.y;
  touch = null;
  if (Math.hypot(dx, dy) > 24) {
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
    return;
  }
  const { col, row } = stage.tileAt(event);
  const at = positionOf(now().state);
  const right = col - (at % SIZE);
  const down = row - Math.floor(at / SIZE);
  if (Math.abs(right) + Math.abs(down) !== 1) return;
  move(right === 1 ? 1 : right === -1 ? 3 : down === 1 ? 2 : 0);
});

$("undo").addEventListener("click", undo);
$("ask").addEventListener("click", ask);
$("rewind").addEventListener("click", rewind);
$("another").addEventListener("click", openRandom);
$("again").addEventListener("click", restart);
$("restart").addEventListener("click", restart);
$("reveal").addEventListener("click", () => {
  puzzle.assisted = true;
  if (!now().alive) return doom("There is no route left to show.");
  puzzle.revealed = !puzzle.revealed;
  render();
});
$("link").addEventListener("click", copyLink);
$("card").addEventListener("click", downloadCard);
$("random").addEventListener("click", openRandom);
$("seed-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const seed = parseSeed($("seed").value.trim());
  if (seed === null) return seedMessage("Enter a whole number from 0 to 4294967295.");
  $("seed").blur();
  attempt(() => openSeed(seed, { push: true }));
});
$("mute").addEventListener("click", () => {
  saved.muted = !saved.muted;
  save();
  renderMute();
});
function renderMute() {
  setMuted(Boolean(saved.muted));
  $("mute").textContent = saved.muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(!saved.muted));
}
addEventListener("popstate", () => attempt(openFromLocation));

// ── Start ───────────────────────────────────────────────────────────────────

renderMute();
renderStreak();
try {
  const response = await fetch(new URL("dungeon.wasm", import.meta.url));
  if (!response.ok) throw new Error(`The puzzle core did not load (HTTP ${response.status}).`);
  core = await createCore(await response.arrayBuffer());
  openFromLocation();
  setInterval(() => { if (game && game.runningSince !== null) renderTime(); }, 250);
} catch (error) {
  fail(error);
}
