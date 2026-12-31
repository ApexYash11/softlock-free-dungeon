// Loads dungeon.wasm (built from core/*.blood). Every rule lives there; this only moves bytes.

export const SIZE = 7;
export const CELLS = SIZE * SIZE;
export const LAYER = CELLS * 3;
export const TILE = { FLOOR: 0, WALL: 1, START: 2, KEY: 3, DOOR: 4, EXIT: 5, CRACKED: 6 };
export const MIN_ROUTE = 18;

const MAX_ROUTE = 255;
const NO_ROUTE = 0xffffffff;

export const positionOf = (state) => state % CELLS;
export const hasKey = (state) => state % LAYER >= CELLS;
export const doorOpen = (state) => state % LAYER >= CELLS * 2;
export const isCracked = (tile) => tile >= TILE.CRACKED;
export const hasCollapsed = (state, tile) => isCracked(tile) && ((Math.floor(state / LAYER) >> (tile - TILE.CRACKED)) & 1) === 1;

export async function createCore(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  const boardPtr = wasm.blood_alloc(CELLS, 16) >>> 0;
  const routePtr = wasm.blood_alloc(MAX_ROUTE, 16) >>> 0;
  const reportPtr = wasm.blood_alloc(16, 16) >>> 0;
  if (!boardPtr || !routePtr || !reportPtr) throw new Error("The puzzle core could not allocate memory.");

  // Take a fresh view every time: a memory grow detaches old ones.
  const view = (ptr, length) => new Uint8Array(wasm.memory.buffer, ptr, length);
  const load = (board) => view(boardPtr, CELLS).set(board);
  const report = () => new Uint32Array(wasm.memory.buffer, reportPtr, 4);

  return {
    generate(seed) {
      const drawn = wasm.dungeon_generate(seed, boardPtr, CELLS) >>> 0;
      if (!drawn) throw new Error(`No dungeon worth playing was found for seed ${seed}.`);
      const board = view(boardPtr, CELLS).slice();
      return { seed, drawn, board, start: board.indexOf(TILE.START) };
    },
    step(board, state, direction) {
      load(board);
      return wasm.dungeon_step(boardPtr, CELLS, state, direction) >>> 0;
    },
    /** Shortest list of directions to the exit, or null when there is none. */
    solve(board, state) {
      load(board);
      const length = wasm.dungeon_solve(boardPtr, CELLS, state, routePtr, MAX_ROUTE) >>> 0;
      return length === NO_ROUTE ? null : [...view(routePtr, length)];
    },
    /** Search every future from `state`: how many positions remain, how many are doomed, and is this one? */
    survey(board, state) {
      load(board);
      wasm.dungeon_survey(boardPtr, CELLS, state, reportPtr, 3);
      const [reachable, doomed, alive] = report();
      return { reachable, doomed, alive: alive === 1 };
    },
    verify(board, state, route) {
      load(board);
      if (route.length > MAX_ROUTE) return false;
      view(routePtr, route.length).set(route);
      return wasm.dungeon_verify(boardPtr, CELLS, state, routePtr, route.length) === 1;
    },
    /** Quality facts for a board, or null when the generator would reject it. */
    judge(board, minRoute = MIN_ROUTE) {
      load(board);
      const score = wasm.dungeon_judge(boardPtr, CELLS, minRoute, reportPtr, 4) >>> 0;
      if (!score) return null;
      const [length, traps, reachable, doomed] = report();
      return { score, length, traps, reachable, doomed };
    },
  };
}
