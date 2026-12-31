// Tests the shipped web/dungeon.wasm. `model` re-states the rules independently in JavaScript, so a
// miscompiled or mistaken Blood core cannot vouch for itself.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createCore, TILE, LAYER, MIN_ROUTE } from "../web/core.js";
import { dailySeed, parseSeed, seedUrl, xPostUrl, formatTime, extendStreak, currentStreak, SITE } from "../web/seed.js";

const bytes = await readFile(new URL("../web/dungeon.wasm", import.meta.url));
const core = await createCore(bytes);
const SEEDS = 60;

const model = {
  // A state is { pos, key, open, gone }, where gone is the set of collapsed positions.
  start: (board) => ({ pos: board.indexOf(TILE.START), key: false, open: false, gone: new Set() }),
  step(board, s, direction) {
    if (board[s.pos] === TILE.EXIT) return null;
    const row = Math.floor(s.pos / 7) + [-1, 0, 1, 0][direction];
    const col = (s.pos % 7) + [0, 1, 0, -1][direction];
    if (row < 0 || row > 6 || col < 0 || col > 6) return null;
    const pos = row * 7 + col;
    if (board[pos] === TILE.WALL || s.gone.has(pos)) return null;
    if (board[pos] === TILE.DOOR && !s.key) return null;
    const gone = board[s.pos] >= TILE.CRACKED ? new Set([...s.gone, s.pos]) : s.gone;
    return { pos, key: s.key || board[pos] === TILE.KEY, open: s.open || board[pos] === TILE.DOOR, gone };
  },
  encode(board, s) {
    const collapsed = [...s.gone].reduce((bits, pos) => bits | (1 << (board[pos] - TILE.CRACKED)), 0);
    return collapsed * LAYER + (s.open ? 2 : s.key ? 1 : 0) * 49 + s.pos;
  },
  /** Every reachable state with its depth and whether the exit can still be reached from it. */
  explore(board, from = model.start(board)) {
    const seen = new Map([[model.encode(board, from), { s: from, depth: 0, next: [], back: [], alive: false }]]);
    for (const node of seen.values()) {
      for (let d = 0; d < 4; d++) {
        const s = model.step(board, node.s, d);
        const code = s === null ? null : model.encode(board, s);
        node.next.push(code);
        if (code === null) continue;
        if (!seen.has(code)) seen.set(code, { s, depth: node.depth + 1, next: [], back: [], alive: false });
        seen.get(code).back.push(node);
      }
    }
    const queue = [...seen.values()].filter((n) => board[n.s.pos] === TILE.EXIT);
    queue.forEach((n) => { n.alive = true; });
    for (const node of queue) for (const b of node.back) if (!b.alive) { b.alive = true; queue.push(b); }
    return seen;
  },
  shortest(board) {
    const wins = [...model.explore(board).values()].filter((n) => board[n.s.pos] === TILE.EXIT).map((n) => n.depth);
    return wins.length ? Math.min(...wins) : null;
  },
};

// Letters are cracked tiles: a is number 0, b is number 1 and so on.
const boardFrom = (rows) => Uint8Array.from(rows.join(""), (c) => ".#SKDEabcdefghijkl".indexOf(c));
const WALLS = "#######";
const padded = (...rows) => boardFrom([...rows, ...Array(7 - rows.length).fill(WALLS)]);
const swap = (board, hit, to) => board.map((t) => (hit(t) ? to : t));

test("the module needs nothing from the host", () => {
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), []);
});

test("a seed always gives the same board, also in a fresh instance", async () => {
  const other = await createCore(bytes);
  for (const seed of [0, 20261231, 0x7fffffff, 0x80000000, 0xffffffff]) {
    const { board } = core.generate(seed);
    core.generate(seed ^ 1);
    assert.deepEqual(core.generate(seed).board, board);
    assert.deepEqual(other.generate(seed).board, board);
  }
});

// Shared links depend on this. If it changes, every existing link opens a different puzzle.
test("seed 20261231 is pinned", () => {
  assert.equal([...core.generate(20261231).board].map((t) => ".#SKDEabcdefghijkl"[t]).join(""), "E#.S..f.#.###.D..c.d.####.#...h..#..#.###..Keb.ga");
});

test(`${SEEDS} seeds: Blood agrees with the model on every reachable state`, () => {
  const boards = new Set();
  for (let i = 0; i < SEEDS; i++) {
    const seed = i < SEEDS / 2 ? i : Math.imul(i, 0x9e3779b1) >>> 0;
    const { board, start } = core.generate(seed);
    boards.add(board.join(""));
    const all = model.explore(board);
    for (const [code, node] of all) {
      node.next.forEach((expected, d) => assert.equal(core.step(board, code, d), expected ?? code, `seed ${seed}: move ${d} from ${code}`));
    }
    const doomed = [...all.values()].filter((n) => !n.alive).length;
    assert.deepEqual(core.survey(board, start), { reachable: all.size, doomed, alive: true }, `seed ${seed}: survey`);
    // The verdict shown to a player, checked from states all over the board.
    [...all].filter((_, n) => n % 7 === 0).forEach(([code, node]) => {
      assert.equal(core.survey(board, code).alive, node.alive, `seed ${seed}: fate of ${code}`);
      assert.equal(core.solve(board, code) !== null, node.alive, `seed ${seed}: solve from ${code}`);
    });
  }
  assert.equal(boards.size, SEEDS);
});

test(`${SEEDS} seeds: every board can be escaped, and only with care`, () => {
  for (let seed = 1000; seed < 1000 + SEEDS; seed++) {
    const { board, start } = core.generate(seed);
    for (const tile of [TILE.START, TILE.KEY, TILE.DOOR, TILE.EXIT]) assert.equal(board.filter((t) => t === tile).length, 1);
    const route = core.solve(board, start);
    assert.ok(core.verify(board, start, route), `seed ${seed}: route verifies`);
    assert.equal(route.length, model.shortest(board), `seed ${seed}: route is shortest`);
    assert.ok(route.length >= MIN_ROUTE);
    const solid = swap(board, (t) => t >= TILE.CRACKED, TILE.FLOOR);
    assert.ok(model.shortest(solid) < route.length, `seed ${seed}: the obvious route works`);
    assert.equal(model.shortest(swap(solid, (t) => t === TILE.DOOR, TILE.WALL)), null, `seed ${seed}: door can be skipped`);

    const all = model.explore(board);
    let state = start;
    let traps = 0;
    for (const d of route) {
      if (all.get(state).next.some((n) => n !== null && !all.get(n).alive)) traps++;
      state = all.get(state).next[d];
    }
    assert.ok(traps >= 3, `seed ${seed}: only ${traps} traps`);
    assert.equal(core.judge(board).traps, traps);
  }
});

test("boards that are unfair, trivial or malformed are rejected", () => {
  const bad = {
    "no cracks": padded("SKDE###"),
    "key traps you": padded("KaSDE##"),
    "exit walled off": padded("SKD#E##"),
    "no key": padded("S.DE###"),
    "two exits": padded("SKDEE##"),
    "cracks not numbered from zero": padded("SKDb.E#"),
  };
  for (const [name, board] of Object.entries(bad)) assert.equal(core.judge(board, 1), null, name);
  assert.equal(core.solve(bad["key traps you"], 2), null);
  assert.deepEqual(core.survey(bad["key traps you"], 2), { reachable: 4, doomed: 4, alive: false });
});

test("a tampered route does not verify", () => {
  const { board, start } = core.generate(20261231);
  const route = core.solve(board, start);
  assert.ok(!core.verify(board, start, route.slice(0, -1)));
  assert.ok(!core.verify(board, start, []));
  assert.ok(!core.verify(board, start, [...route, 0]));
});

test("seeds, links, times and streaks", () => {
  assert.equal(dailySeed(new Date("2026-12-31T23:59:59Z")), 20261231);
  assert.equal(dailySeed(new Date("2027-01-01T00:00:00Z")), 20270101);
  assert.equal(parseSeed("4294967295"), 4294967295);
  for (const text of ["4294967296", "-1", "1.5", "abc", "", null]) assert.equal(parseSeed(text), null);
  assert.equal(seedUrl(7, "https://example.com/play/?seed=1&x=2#top"), "https://example.com/play/?seed=7");
  assert.equal(formatTime(65_900), "1:05");

  const first = extendStreak(undefined, 20261231);
  assert.deepEqual(first, { last: 20261231, days: 1 });
  assert.equal(extendStreak(first, 20261231), first);
  const second = extendStreak(first, 20270101);
  assert.deepEqual(second, { last: 20270101, days: 2 });
  assert.equal(currentStreak(second, 20270102), 2);
  assert.equal(currentStreak(second, 20270103), 0);
  assert.equal(extendStreak(second, 20270103).days, 1);
});

test("the X draft carries the live link, the seed and the result", () => {
  const read = (details) => {
    const url = new URL(xPostUrl({ seed: 4294967295, shortest: 27, doomedShare: 71, ...details }));
    assert.equal(url.origin + url.pathname, "https://x.com/intent/tweet");
    assert.equal(url.searchParams.get("url"), "https://softlock-free-dungeon.vercel.app/?seed=4294967295");
    // X counts any link as 23 characters, plus the space before it.
    assert.ok(url.searchParams.get("text").length + 24 <= 280, `${url.searchParams.get("text").length} characters`);
    return url.searchParams.get("text");
  };
  const run = { time: "12:34", moves: 131, undos: 118, checks: 12, assisted: true, fatal: 9 };
  assert.match(read({ result: null }), /^71% of the positions .*\n\nSeed 4294967295,/);
  assert.match(read({ result: { ...run, won: true } }), /12:34, 131 moves \(shortest 27\), 118 undos, asked Blood 12 times, saw the route\./);
  assert.match(read({ result: { ...run, won: false, moves: 17 } }), /doomed on move 9\. I kept walking for 8 more\./);
  assert.doesNotMatch(read({ result: { ...run, won: false, moves: 9 } }), /kept walking/);
});

test("link preview metadata points at a real 1200×630 PNG on the live site", async () => {
  const html = await readFile(new URL("../web/index.html", import.meta.url), "utf8");
  const image = html.match(/property="og:image" content="([^"]+)"/)[1];
  assert.ok(image.startsWith(SITE));
  assert.ok(html.includes(`name="twitter:image" content="${image}"`));
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
  const png = await readFile(new URL(`../web/${image.slice(SITE.length)}`, import.meta.url));
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});
