// Draws the dungeon. `drawScene` paints one frame and is shared by the game and the share card;
// `createStage` adds motion.
import { SIZE, TILE, positionOf, hasKey, doorOpen, isCracked, hasCollapsed } from "./core.js";

/** The scene is the 7×7 board plus half a tile of outer wall on every side. */
export const SPAN = SIZE + 1;
const PIT = "#0d0507";
const GOLD = "#f0b840";
const BLOOD = "#e0323a";

const noise = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const shade = (r, g, b, k) => `rgb(${Math.round(r * k)} ${Math.round(g * k)} ${Math.round(b * k)})`;
const ease = (t) => 1 - (1 - t) ** 3;

// Every piece below is drawn in a unit square, scaled to the tile.
const path = (c, points) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
};

function slab(c, i) {
  const k = 0.9 + noise(i) * 0.16;
  c.fillStyle = "#2a1a18";
  c.fillRect(0, 0, 1, 1);
  c.fillStyle = shade(196, 170, 140, k);
  c.fillRect(0.025, 0.025, 0.95, 0.95);
  c.fillStyle = shade(168, 141, 114, k);
  c.fillRect(0.025, 0.9, 0.95, 0.075);
  c.fillStyle = "rgb(60 36 28 / 0.16)";
  for (let n = 0; n < 5; n++) c.fillRect(0.1 + noise(i * 9 + n) * 0.75, 0.1 + noise(i * 7 + n + 50) * 0.7, 0.05, 0.03);
}

/** Four shards around an off-centre point, so a cracked tile reads as broken without relying on colour. */
function shards(i) {
  const m = [0.42 + noise(i + 3) * 0.16, 0.42 + noise(i + 5) * 0.16];
  const top = 0.3 + noise(i + 7) * 0.4, right = 0.3 + noise(i + 11) * 0.4;
  const bottom = 0.3 + noise(i + 13) * 0.4, left = 0.3 + noise(i + 17) * 0.4;
  const a = 0.04, b = 0.96;
  return [
    [[a, a], [top, a], m, [a, left]],
    [[top, a], [b, a], [b, right], m],
    [[b, right], [b, b], [bottom, b], m],
    [[bottom, b], [a, b], [a, left], m],
  ];
}

function hole(c, i) {
  c.fillStyle = PIT;
  c.fillRect(0, 0, 1, 1);
  const lip = c.createLinearGradient(0, 0, 0, 0.4);
  lip.addColorStop(0, "#54352c");
  lip.addColorStop(1, PIT);
  c.fillStyle = lip;
  path(c, [[0, 0], [1, 0], [0.95, 0.24 + noise(i) * 0.1], [0.7, 0.3], [0.52, 0.22 + noise(i + 1) * 0.12], [0.25, 0.32], [0.05, 0.22]]);
  c.fill();
}

/** `fall` is 0 while the tile holds and 1 when it has dropped out of sight. */
function crackedSlab(c, i, fall) {
  hole(c, i);
  if (fall >= 1) return;
  shards(i).forEach((points, n) => {
    const t = Math.min(1, Math.max(0, fall * 1.5 - n * 0.14));
    const cx = points.reduce((s, p) => s + p[0], 0) / 4, cy = points.reduce((s, p) => s + p[1], 0) / 4;
    c.save();
    c.globalAlpha *= 1 - t;
    c.translate(cx, cy + t * 0.12);
    c.rotate((n % 2 ? 1 : -1) * t * 0.9);
    c.scale(0.93 * (1 - t * 0.7), 0.93 * (1 - t * 0.7));
    c.translate(-cx, -cy);
    path(c, points);
    c.fillStyle = shade(170, 128, 98, 0.86 + noise(i * 4 + n) * 0.22);
    c.fill();
    c.lineWidth = 0.02;
    c.strokeStyle = "rgb(255 226 190 / 0.28)";
    c.stroke();
    c.restore();
  });
}

function wall(c, i, showFace) {
  const k = 0.92 + noise(i + 90) * 0.14;
  c.fillStyle = shade(94, 40, 42, k);
  c.fillRect(0, 0, 1.01, 1.01);
  c.fillStyle = shade(116, 52, 52, k);
  c.fillRect(0.04, 0.04, 0.93, showFace ? 0.6 : 0.93);
  if (!showFace) return;
  c.fillStyle = "#3a1518";
  c.fillRect(0, 0.68, 1.01, 0.33);
  c.fillStyle = "#4f1f22";
  for (const [x, y, w] of [[0.02, 0.7, 0.44], [0.5, 0.7, 0.48], [0.02, 0.86, 0.2], [0.26, 0.86, 0.46], [0.76, 0.86, 0.22]]) c.fillRect(x, y, w, 0.125);
}

function key(c, bob) {
  c.save();
  c.translate(0, bob);
  const glow = c.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.5);
  glow.addColorStop(0, "rgb(255 205 90 / 0.65)");
  glow.addColorStop(1, "rgb(255 205 90 / 0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, 1, 1);
  for (const [width, colour] of [[0.17, "#4a2608"], [0.095, GOLD]]) {
    c.lineWidth = width;
    c.strokeStyle = colour;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    c.arc(0.3, 0.5, 0.13, 0, Math.PI * 2);
    c.moveTo(0.44, 0.5);
    c.lineTo(0.8, 0.5);
    c.lineTo(0.8, 0.64);
    c.moveTo(0.66, 0.5);
    c.lineTo(0.66, 0.61);
    c.stroke();
  }
  c.restore();
}

function door(c, open) {
  c.fillStyle = "#2b1210";
  c.fillRect(0.02, 0.02, 0.96, 0.96);
  const leaf = (x, w) => {
    c.fillStyle = "#7d4a22";
    c.fillRect(x, 0.08, w, 0.84);
    c.fillStyle = "#5c3316";
    for (let p = x + 0.13; p < x + w - 0.02; p += 0.15) c.fillRect(p, 0.08, 0.02, 0.84);
    c.fillStyle = "#26201f";
    c.fillRect(x, 0.2, w, 0.09);
    c.fillRect(x, 0.71, w, 0.09);
  };
  if (open) {
    c.fillStyle = "#b79a78";
    c.fillRect(0.16, 0.06, 0.68, 0.88);
    leaf(0.06, 0.1);
    leaf(0.84, 0.1);
    return;
  }
  leaf(0.08, 0.84);
  c.fillStyle = GOLD;
  c.fillRect(0.36, 0.34, 0.28, 0.32);
  c.fillStyle = "#26100c";
  c.beginPath();
  c.arc(0.5, 0.46, 0.055, 0, Math.PI * 2);
  c.fill();
  c.fillRect(0.475, 0.47, 0.05, 0.12);
}

function exit(c, pulse) {
  for (let s = 0; s < 5; s++) {
    c.fillStyle = shade(150, 214, 232, 0.42 + s * 0.14);
    c.fillRect(0.1 + s * 0.045, 0.78 - s * 0.165, 0.8 - s * 0.09, 0.165);
    c.fillStyle = "rgb(12 40 52 / 0.45)";
    c.fillRect(0.1 + s * 0.045, 0.91 - s * 0.165, 0.8 - s * 0.09, 0.035);
  }
  const beam = c.createRadialGradient(0.5, 0.2, 0, 0.5, 0.3, 0.75);
  beam.addColorStop(0, `rgb(215 248 255 / ${0.6 + pulse * 0.15})`);
  beam.addColorStop(1, "rgb(170 230 250 / 0)");
  c.fillStyle = beam;
  c.fillRect(-0.2, -0.2, 1.4, 1.3);
}

function startMark(c) {
  c.strokeStyle = "rgb(70 38 30 / 0.5)";
  c.lineWidth = 0.04;
  c.beginPath();
  c.arc(0.5, 0.5, 0.3, 0, Math.PI * 2);
  c.moveTo(0.5, 0.2);
  c.lineTo(0.76, 0.65);
  c.lineTo(0.24, 0.65);
  c.closePath();
  c.stroke();
}

function hero(c, { facing, lift, carrying }) {
  c.fillStyle = "rgb(20 6 8 / 0.42)";
  c.beginPath();
  c.ellipse(0.5, 0.84, 0.27 - lift * 0.3, 0.09, 0, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.translate(0.5, 0.84 - lift);
  c.scale(facing === 3 ? -1 : 1, 1 + lift * 0.25);
  c.translate(-0.5, -0.84);
  c.beginPath();
  c.moveTo(0.5, 0.08);
  c.bezierCurveTo(0.72, 0.1, 0.74, 0.36, 0.72, 0.46);
  c.lineTo(0.8, 0.82);
  c.quadraticCurveTo(0.5, 0.92, 0.2, 0.82);
  c.lineTo(0.28, 0.46);
  c.bezierCurveTo(0.26, 0.36, 0.28, 0.1, 0.5, 0.08);
  c.closePath();
  c.fillStyle = "#17646c";
  c.fill();
  c.lineWidth = 0.05;
  c.strokeStyle = "#06262b";
  c.stroke();
  c.fillStyle = "#2b8a92";
  path(c, [[0.36, 0.5], [0.46, 0.56], [0.42, 0.84], [0.28, 0.81]]);
  c.fill();
  if (facing !== 0) {
    c.fillStyle = "#0a1416";
    c.beginPath();
    c.ellipse(0.53, 0.35, 0.15, 0.15, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#ffe3a0";
    c.fillRect(0.47, 0.32, 0.045, 0.07);
    c.fillRect(0.58, 0.32, 0.045, 0.07);
  }
  const lamp = c.createRadialGradient(0.8, 0.62, 0, 0.8, 0.62, 0.3);
  lamp.addColorStop(0, "rgb(255 214 120 / 0.95)");
  lamp.addColorStop(1, "rgb(255 180 70 / 0)");
  c.fillStyle = lamp;
  c.fillRect(0.5, 0.32, 0.6, 0.6);
  c.fillStyle = "#fff2c4";
  c.fillRect(0.76, 0.57, 0.09, 0.12);
  if (carrying) {
    c.save();
    c.translate(0.26, 0.52);
    c.scale(0.38, 0.38);
    key(c, 0);
    c.restore();
  }
  c.restore();
}

/**
 * Paint one frame with the origin at the scene's top left and `cell` pixels per tile.
 * scene: { board, state, player?: {x, y, facing, lift}, falling?: Map(cell → 0..1), route?: cells,
 *          fatal?: {from, to}, dark?: 0..1, time?: seconds }
 */
export function drawScene(c, cell, scene) {
  const { board, state, falling = new Map(), route = [], fatal, dark = 0.62, time = 0 } = scene;
  const player = scene.player === undefined
    ? { x: positionOf(state) % SIZE, y: Math.floor(positionOf(state) / SIZE), facing: 2, lift: 0 }
    : scene.player;
  c.save();
  c.scale(cell, cell);
  c.fillStyle = "#4a1c20";
  c.fillRect(0, 0, SPAN, SPAN);
  c.fillStyle = "#6a2c2e";
  c.fillRect(0.08, 0.08, SPAN - 0.16, SPAN - 0.16);
  c.fillStyle = "#2c0f12";
  c.fillRect(0.4, 0.3, SIZE + 0.2, SIZE + 0.3);
  c.translate(0.5, 0.5);

  board.forEach((tile, i) => {
    const x = i % SIZE, y = Math.floor(i / SIZE);
    c.save();
    c.translate(x, y);
    if (tile === TILE.WALL) {
      wall(c, i, y === SIZE - 1 || board[i + SIZE] !== TILE.WALL);
    } else {
      const collapsed = hasCollapsed(state, tile);
      if (isCracked(tile)) crackedSlab(c, i, collapsed ? (falling.get(i) ?? 1) : 0);
      else slab(c, i);
      if (y === 0 || board[i - SIZE] === TILE.WALL) {
        const shadow = c.createLinearGradient(0, 0, 0, 0.34);
        shadow.addColorStop(0, "rgb(18 4 6 / 0.55)");
        shadow.addColorStop(1, "rgb(18 4 6 / 0)");
        c.fillStyle = shadow;
        c.fillRect(0, 0, 1, 0.34);
      }
      if (tile === TILE.START) startMark(c);
      if (tile === TILE.DOOR) door(c, doorOpen(state));
      if (tile === TILE.EXIT) exit(c, Math.sin(time * 2));
      if (tile === TILE.KEY && !hasKey(state)) key(c, Math.sin(time * 2.4) * 0.035);
    }
    c.restore();
  });

  if (player) {
    // Torchlight. The far corners stay readable: the map is never hidden, only dimmed.
    const x = player.x + 0.5, y = player.y + 0.5;
    const reach = 5.6 + Math.sin(time * 7) * 0.06 + Math.sin(time * 11.3) * 0.05;
    const light = c.createRadialGradient(x, y, 0.4, x, y, reach);
    light.addColorStop(0, "rgb(255 190 100 / 0.12)");
    light.addColorStop(0.3, "rgb(60 12 14 / 0.05)");
    light.addColorStop(1, `rgb(20 4 9 / ${dark})`);
    c.fillStyle = light;
    c.fillRect(-0.5, -0.5, SPAN, SPAN);
  }

  route.forEach((i, n) => {
    c.fillStyle = "#07343a";
    const x = (i % SIZE) + 0.5, y = Math.floor(i / SIZE) + 0.5;
    c.beginPath();
    c.arc(x, y, 0.15, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = n === route.length - 1 ? "#ffffff" : "#8df0ee";
    c.beginPath();
    c.arc(x, y, 0.1, 0, Math.PI * 2);
    c.fill();
  });

  if (player) {
    c.save();
    c.translate(player.x, player.y);
    hero(c, { ...player, carrying: hasKey(state) && !doorOpen(state) });
    c.restore();
  }

  if (fatal) {
    const at = (i) => [(i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5];
    const [x1, y1] = at(fatal.from), [x2, y2] = at(fatal.to);
    const dx = x2 - x1, dy = y2 - y1;
    for (const [width, colour] of [[0.2, "#22060a"], [0.11, BLOOD]]) {
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      c.rect(x1 - 0.4, y1 - 0.4, 0.8, 0.8);
      c.moveTo(x1 + dx * 0.4, y1 + dy * 0.4);
      c.lineTo(x2, y2);
      c.moveTo(x2 - dx * 0.24 - dy * 0.22, y2 - dy * 0.24 - dx * 0.22);
      c.lineTo(x2, y2);
      c.lineTo(x2 - dx * 0.24 + dy * 0.22, y2 - dy * 0.24 + dx * 0.22);
      c.stroke();
    }
  }
  c.restore();
}

/** The live board: owns the canvas, its size and everything that moves. */
export function createStage(canvas) {
  const c = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let scene = null;
  let hop = null;
  let falls = new Map();
  let dust = [];
  let shake = 0;
  let last = 0;

  const where = (state) => ({ x: positionOf(state) % SIZE, y: Math.floor(positionOf(state) / SIZE) });

  function paint(now) {
    if (!scene || !canvas.width) return;
    const cell = canvas.width / SPAN;
    const target = where(scene.state);
    let player = { ...target, facing: scene.facing, lift: 0 };
    if (hop) {
      const t = Math.min(1, (now - hop.at) / 130);
      const k = ease(t);
      player = { x: hop.x + (target.x - hop.x) * k, y: hop.y + (target.y - hop.y) * k, facing: scene.facing, lift: Math.sin(t * Math.PI) * 0.17 };
      if (t === 1) hop = null;
    }
    const falling = new Map();
    for (const [i, at] of falls) {
      const t = (now - at) / 520;
      if (t >= 1) falls.delete(i);
      else falling.set(i, Math.max(0, t));
    }
    const jolt = Math.max(0, 1 - (now - shake) / 240);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#4a1c20";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.translate(Math.sin(now / 13) * jolt * cell * 0.06, Math.cos(now / 17) * jolt * cell * 0.05);
    drawScene(c, cell, { ...scene, player, falling, time: still.matches ? 0 : now / 1000 });
    dust = dust.filter((d) => now - d.at < d.life);
    for (const d of dust) {
      const t = (now - d.at) / d.life;
      if (t < 0) continue;
      c.fillStyle = `rgb(214 178 140 / ${0.6 * (1 - t)})`;
      const size = cell * d.size * (1 + t);
      c.fillRect((d.x + d.vx * t + 0.5) * cell - size / 2, (d.y + d.vy * t + 0.5) * cell - size / 2, size, size);
    }
  }

  function frame(now) {
    // Idle flicker needs no more than 30 frames a second; motion gets every frame.
    const busy = hop || falls.size || dust.length || now - shake < 260;
    if (!still.matches && (busy || now - last > 32)) {
      last = now;
      paint(now);
    }
    requestAnimationFrame(frame);
  }

  function resize() {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2.5));
    if (size && size !== canvas.width) {
      canvas.width = size;
      canvas.height = size;
      paint(performance.now());
    }
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  requestAnimationFrame(frame);

  return {
    /** Show `next` at once, or animate from the scene on display when `animate` is set. */
    show(next, { animate = false } = {}) {
      const now = performance.now();
      const before = scene;
      scene = next;
      hop = null;
      if (!animate) {
        falls = new Map();
        dust = [];
      } else if (before && !still.matches) {
        const from = where(before.state);
        hop = { ...from, at: now };
        const left = positionOf(before.state);
        const tile = next.board[left];
        if (hasCollapsed(next.state, tile) && !hasCollapsed(before.state, tile)) {
          falls.set(left, now + 60);
          shake = now + 60;
          for (let n = 0; n < 16; n++) {
            const angle = Math.random() * Math.PI * 2;
            dust.push({ at: now + 60, life: 350 + Math.random() * 450, x: from.x + 0.5, y: from.y + 0.5, vx: Math.cos(angle) * 0.8, vy: Math.sin(angle) * 0.6 - 0.3, size: 0.03 + Math.random() * 0.05 });
          }
        }
      }
      paint(now);
    },
    /** The tile under a pointer event as { col, row }. */
    tileAt(event) {
      const box = canvas.getBoundingClientRect();
      return {
        col: Math.floor(((event.clientX - box.left) / box.width) * SPAN - 0.5),
        row: Math.floor(((event.clientY - box.top) / box.height) * SPAN - 0.5),
      };
    },
  };
}
