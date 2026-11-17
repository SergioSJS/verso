// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A dungeon to photograph (board-vtt-shots.spec.mjs): its rooms and corridors in cells of the grid, the walls and
// doors that follow them, and the picture drawn on a canvas at test time. Not a spec: nothing here is run alone.

export const CELL = 70;
export const W = 20 * CELL;
export const H = 14 * CELL;
export const GRID = { type: "square", size: CELL, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };

/** Rooms and corridors, in cells: x1, y1, x2, y2 (the far edge excluded). */
export const ROOMS = [
  [1, 1, 7, 6],
  [10, 1, 18, 5],
  [1, 8, 8, 13],
  [10, 8, 16, 13],
];
export const CORRIDORS = [
  [7, 2, 10, 3],
  [3, 6, 4, 8],
  [12, 5, 13, 8],
  [8, 10, 10, 11],
];
/** The doors, in cells: [x1, y1, x2, y2] of one cell's width, and whether it is locked. */
const DOORS = [
  [[7, 2, 7, 3], false],
  [[10, 2, 10, 3], false],
  [[3, 6, 4, 6], false],
  [[12, 8, 13, 8], true],
  [[8, 10, 8, 11], false],
];

// The walls: each room's outline and each corridor's two sides, with a gap where a door or an opening is.
const segs = [];
const hline = (y, x1, x2) => segs.push([x1, y, x2, y]);
const vline = (x, y1, y2) => segs.push([x, y1, x, y2]);
// room A
hline(1, 1, 7); vline(1, 1, 6); vline(7, 1, 2); vline(7, 3, 6); hline(6, 1, 3); hline(6, 4, 7);
// corridor A-B
hline(2, 7, 10); hline(3, 7, 10);
// room B
hline(1, 10, 18); vline(18, 1, 5); vline(10, 1, 2); vline(10, 3, 5); hline(5, 10, 12); hline(5, 13, 18);
// corridor A-D
vline(3, 6, 8); vline(4, 6, 8);
// room D
hline(8, 1, 3); hline(8, 4, 8); vline(1, 8, 13); hline(13, 1, 8); vline(8, 8, 10); vline(8, 11, 13);
// corridor B-C
vline(12, 5, 8); vline(13, 5, 8);
// corridor D-C
hline(10, 8, 10); hline(11, 8, 10);
// room C
vline(10, 8, 10); vline(10, 11, 13); hline(8, 10, 12); hline(8, 13, 16); vline(16, 8, 13); hline(13, 10, 16);

export const WALLS = {
  version: 1,
  segments: [
    ...segs.map((l, i) => ({ id: `p${i}`, line: l.map((n) => n * CELL) })),
    ...DOORS.map(([l, locked], i) => ({ id: `d${i}`, line: l.map((n) => n * CELL), door: locked ? { locked: true } : {} })),
  ],
};

/** A board in Obsidian's own layout (a board in another is kept out of its room until saved); a missing value is left out. */
export function layout(value, depth = 0) {
  const clean = (v) => JSON.parse(JSON.stringify(v));
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  const v0 = depth === 0 ? clean(value) : value;
  if (Array.isArray(v0)) {
    if (v0.every(scalar)) return `[${v0.map((v) => layout(v, depth + 1)).join(",")}]`;
    return `[\n${v0.map((v) => tab(depth + 1) + layout(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (v0 !== null && typeof v0 === "object") {
    const entries = Object.entries(v0);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(v0);
}

/** Draw the dungeon on a canvas in the page and put it in the harness's folder at `path` as a PNG. */
export async function drawDungeon(page, path) {
  await page.evaluate(
    ([path, rooms, corridors, doors, cell, w, h]) => {
      let seed = 1337;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      // Dark stone all round, speckled.
      g.fillStyle = "#1d1c24";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const v = 20 + Math.floor(rnd() * 24);
        g.fillStyle = `rgb(${v},${v - 1},${v + 6})`;
        g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 4);
      }
      const floor = ([x1, y1, x2, y2], tone) => {
        const X = x1 * cell, Y = y1 * cell, Wd = (x2 - x1) * cell, Ht = (y2 - y1) * cell;
        g.fillStyle = tone;
        g.fillRect(X, Y, Wd, Ht);
        // Flagstones: cells split in two, a little uneven.
        for (let y = Y; y < Y + Ht; y += cell / 2) {
          for (let x = X + ((y / (cell / 2)) % 2 ? cell / 2 : 0); x < X + Wd; x += cell) {
            const v = rnd() * 22 - 11;
            g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 244 : 0},${v > 0 ? 220 : 0},${Math.abs(v) / 90})`;
            g.fillRect(x, y, Math.min(cell, X + Wd - x), cell / 2);
            g.strokeStyle = "rgba(30,26,22,.55)";
            g.lineWidth = 1.5;
            g.strokeRect(x + 0.5, y + 0.5, Math.min(cell, X + Wd - x) - 1, cell / 2 - 1);
          }
        }
        // A soft shade along the walls.
        const grd = g.createLinearGradient(X, Y, X + 14, Y);
        g.save();
        g.beginPath();
        g.rect(X, Y, Wd, Ht);
        g.clip();
        g.lineWidth = 26;
        g.strokeStyle = "rgba(10,8,12,.45)";
        g.strokeRect(X, Y, Wd, Ht);
        g.restore();
        void grd;
      };
      // The walls first, thick and dark round every room and corridor; the floors over them leave the openings clear.
      g.fillStyle = "#0b0a0e";
      for (const r of [...rooms, ...corridors]) g.fillRect(r[0] * cell - 8, r[1] * cell - 8, (r[2] - r[0]) * cell + 16, (r[3] - r[1]) * cell + 16);
      for (const r of rooms) floor(r, "#8c8472");
      for (const r of corridors) floor(r, "#7d7664");
      // Furniture: pillars in the long hall, a rug and a table, crates, a dark pit.
      const pillar = (cx, cy) => {
        g.fillStyle = "rgba(0,0,0,.35)";
        g.beginPath();
        g.arc(cx * cell + 6, cy * cell + 8, 24, 0, 7);
        g.fill();
        const p = g.createRadialGradient(cx * cell - 8, cy * cell - 8, 4, cx * cell, cy * cell, 26);
        p.addColorStop(0, "#c9c3b4");
        p.addColorStop(1, "#6f6a5f");
        g.fillStyle = p;
        g.beginPath();
        g.arc(cx * cell, cy * cell, 24, 0, 7);
        g.fill();
        g.strokeStyle = "#2b2823";
        g.lineWidth = 3;
        g.stroke();
      };
      for (const x of [12, 14, 16]) for (const y of [2, 4]) pillar(x, y);
      g.fillStyle = "#6b2a2e";
      g.fillRect(2 * cell, 2 * cell, 3 * cell, 2 * cell);
      g.strokeStyle = "#d3a85a";
      g.lineWidth = 4;
      g.strokeRect(2 * cell + 8, 2 * cell + 8, 3 * cell - 16, 2 * cell - 16);
      g.fillStyle = "#4a3320";
      g.fillRect(3 * cell - 14, 3 * cell - 24, cell + 28, 48);
      g.strokeStyle = "#1a120b";
      g.strokeRect(3 * cell - 14, 3 * cell - 24, cell + 28, 48);
      for (const [x, y] of [[1.2, 9.2], [1.2, 10.3], [2.4, 9.2]]) {
        g.fillStyle = "#5a4328";
        g.fillRect(x * cell, y * cell, cell * 0.9, cell * 0.9);
        g.strokeStyle = "#1e140a";
        g.lineWidth = 3;
        g.strokeRect(x * cell, y * cell, cell * 0.9, cell * 0.9);
        g.beginPath();
        g.moveTo(x * cell, y * cell);
        g.lineTo((x + 0.9) * cell, (y + 0.9) * cell);
        g.moveTo((x + 0.9) * cell, y * cell);
        g.lineTo(x * cell, (y + 0.9) * cell);
        g.stroke();
      }
      const pit = g.createRadialGradient(13 * cell, 10.5 * cell, 10, 13 * cell, 10.5 * cell, 110);
      pit.addColorStop(0, "#050507");
      pit.addColorStop(0.7, "#17151b");
      pit.addColorStop(1, "rgba(60,56,48,0)");
      g.fillStyle = pit;
      g.beginPath();
      g.ellipse(13 * cell, 10.5 * cell, 100, 80, 0, 0, 7);
      g.fill();
      // Torchlight: warm pools by a few walls.
      for (const [x, y] of [[1.2, 1.2], [6.8, 5.8], [17.8, 1.2], [8.2, 12.8]]) {
        const t = g.createRadialGradient(x * cell, y * cell, 2, x * cell, y * cell, 150);
        t.addColorStop(0, "rgba(255,170,70,.45)");
        t.addColorStop(1, "rgba(255,170,70,0)");
        g.fillStyle = t;
        g.fillRect(x * cell - 150, y * cell - 150, 300, 300);
      }
      // The doors: planks across the gaps.
      for (const [l] of doors) {
        const [x1, y1, x2, y2] = l.map((n) => n * cell);
        g.fillStyle = "#6a4a2a";
        const horizontal = y1 === y2;
        g.fillRect(horizontal ? x1 + 4 : x1 - 7, horizontal ? y1 - 7 : y1 + 4, horizontal ? x2 - x1 - 8 : 14, horizontal ? 14 : y2 - y1 - 8);
        g.strokeStyle = "#e2b46a";
        g.lineWidth = 2;
        g.strokeRect(horizontal ? x1 + 4 : x1 - 7, horizontal ? y1 - 7 : y1 + 4, horizontal ? x2 - x1 - 8 : 14, horizontal ? 14 : y2 - y1 - 8);
      }
      return new Promise((done) =>
        c.toBlob(async (blob) => {
          window.__harness.core.put(path, new Uint8Array(await blob.arrayBuffer()));
          done();
        }, "image/png"),
      );
    },
    [path, ROOMS, CORRIDORS, DOORS, CELL, W, H],
  );
}
