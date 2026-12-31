import { drawScene, SPAN } from "./scene.js";
import { helpUsed, plural } from "./seed.js";

const BONE = "#f1e6d3";
const DIM = "#cbb6a3";
const RED = "#f0525a";

/**
 * Draw the 1200×630 share card. `result` is null until the run ends. A null `seed` draws the site's
 * link preview (web/og.png), which has to suit every dungeon.
 */
export async function drawCard({ seed, scene, shortest, doomedShare, url, result }) {
  await Promise.all([document.fonts.load('700 40px "Grenze Gotisch"'), document.fonts.load('500 30px "Grenze"'), document.fonts.load('700 30px "Grenze"')]);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const c = canvas.getContext("2d");
  c.fillStyle = "#1b0c10";
  c.fillRect(0, 0, 1200, 630);
  drawScene(c, 630 / SPAN, { ...scene, dark: 0.45 });

  const x = 680;
  const width = 1200 - x - 48;
  const text = (value, y, size, { weight = 500, color = BONE, face = "Grenze" } = {}) => {
    c.fillStyle = color;
    // Shrink rather than clip: a deployed URL can be any length.
    for (let px = size; px >= 12; px -= 1) {
      c.font = `${weight} ${px}px "${face}", serif`;
      if (c.measureText(value).width <= width) break;
    }
    c.fillText(value, x, y, width);
  };
  const title = (value, y, size, color = BONE) => text(value, y, size, { weight: 700, color, face: "Grenze Gotisch" });

  title("Softlock-Free", 92, 74);
  title("Dungeon", 158, 74);
  text(seed === null ? "A new way to doom yourself every day" : `Seed ${seed}`, 206, 32, { color: DIM });

  if (result?.won) {
    title("Escaped", 326, 96, "#a9ecf5");
    text(`${plural(result.moves, "move")} in ${result.time}, shortest is ${shortest}`, 380, 34);
    text(helpUsed(result).replace(/^./, (l) => l.toUpperCase()), 422, 30, { color: DIM });
  } else if (result) {
    const late = result.moves - result.fatal;
    title(`Doomed on move ${result.fatal}`, 326, 96, RED);
    text(late ? `Kept walking for ${late} more` : "And saw it at once", 380, 34);
    text(`The shortest escape was ${plural(shortest, "move")}`, 422, 30, { color: DIM });
  } else {
    title("Can you get out?", 326, 84, RED);
    text(seed === null ? "Cracked floors fall behind you." : `${doomedShare}% of its positions are unwinnable`, 380, 34);
    text(seed === null ? "One wrong step and there is no way back." : `The shortest escape is ${plural(shortest, "move")}`, 422, 30, { color: DIM });
  }
  text("Every future searched live by Blood in WASM", 532, 28, { weight: 700 });
  text(url.replace(/^https?:\/\/|\/$/g, ""), 572, 28, { color: DIM });
  return canvas;
}
