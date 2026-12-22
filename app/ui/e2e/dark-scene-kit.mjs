// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A dark scene as a table's server serves it to one player, for the tests
// of what is drawn of it (`board-dark-scene.spec.mjs`): Bia sees in the
// dark, 9 m; a torch of 3/6 m burns two cells to her right, a wall over
// both; to the right a hall she explored before. Cells of 64 units, squares
// of 8, as the server's.

import { deflateSync } from "node:zlib";

export const PATH = "Mundo/Cena.canvas";
export const STEP = 8;
export const COLS = 200;
export const ROWS = 150;
const GRID = { type: "square", size: 64, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-5-5", numbers: false, snap: true, shown: false, color: "auto", opacity: 0.4, width: 1 };
/** Her place and the torch's, in squares; the wall over both. */
export const BIA = { x: 52, y: 76, dark: 48 };
export const TORCH = { x: 92, y: 76, bright: 16, dim: 32 };
export const WALL = { x0: 60, x1: 92, y: 56 };
const HALL = { x0: 130, y0: 40, x1: 190, y1: 110 };

const crosses = (ax, ay, bx, by) => {
  if ((ay - WALL.y) * (by - WALL.y) >= 0) return false;
  const x = ax + ((WALL.y - ay) / (by - ay)) * (bx - ax);
  return x >= WALL.x0 && x <= WALL.x1;
};
/** The server's rule: a disc holds a square it touches. */
const reaches = (g, r, q, y) => {
  const nx = Math.max(0, Math.abs(q + 0.5 - g.x) - 0.5);
  const ny = Math.max(0, Math.abs(y + 0.5 - g.y) - 0.5);
  return nx * nx + ny * ny < r * r;
};

const packed = (on) => {
  const p = Buffer.alloc(Math.ceil((COLS * ROWS) / 8));
  for (let i = 0; i < on.length; i++) if (on[i]) p[i >> 3] |= 1 << (i & 7);
  return deflateSync(p).toString("base64");
};

/** What she is served: `darkvision` off, only what the torch lights;
 *  `sees` false: nothing in sight now, all of it explored. */
export function served({ darkvision = true, sees = true } = {}) {
  const n = COLS * ROWS;
  const [sight, lit, core, covered] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n).fill(1)];
  for (let r = 0; r < ROWS; r++)
    for (let q = 0; q < COLS; q++) {
      const i = r * COLS + q;
      const seen = !crosses(BIA.x, BIA.y, q + 0.5, r + 0.5);
      const torch = !crosses(TORCH.x, TORCH.y, q + 0.5, r + 0.5);
      const l = seen && torch && reaches(TORCH, TORCH.dim, q, r);
      const s = l || (darkvision && seen && reaches(BIA, BIA.dark, q, r));
      if (sees && l) lit[i] = 1;
      if (sees && l && reaches(TORCH, TORCH.bright, q, r)) core[i] = 1;
      if (sees && s) sight[i] = 1;
      if (s || (q >= HALL.x0 && q < HALL.x1 && r >= HALL.y0 && r < HALL.y1)) covered[i] = 0;
    }
  const at = { step: STEP, cols: COLS, rows: ROWS };
  return {
    gloom: 2,
    fog: { v: 1, ...at, bits: packed(covered), sight: sees ? packed(sight) : "" },
    glow: sees ? { ...at, lit: packed(lit), core: packed(core), rings: [[TORCH.x, TORCH.y, TORCH.bright, TORCH.dim, 360, 0]] } : undefined,
    raw: { sight, lit, core, covered },
  };
}

/** The scene as its game master's file holds it: dark, with token vision. */
export const MAP = { id: "mapa", type: "file", file: "Mundo/piso.png", x: 0, y: 0, width: COLS * STEP, height: ROWS * STEP };
export const hisScene = () => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: COLS * STEP, height: ROWS * STEP, verso: { scene: { version: 1, grid: GRID, map: "mapa", vision: {}, light: "dark" } } });
/** The scene as her board holds it. */
export const darkScene = ({ raw: _raw, ...s }, extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: COLS * STEP, height: ROWS * STEP, verso: { scene: { version: 1, grid: GRID, vision: {}, ...JSON.parse(JSON.stringify(s)), ...extra } } });
export const HERO = { id: "t1", type: "file", file: "Mundo/Bia.md", x: BIA.x * STEP - 32, y: BIA.y * STEP - 32, width: 64, height: 64, verso: { token: { size: 1, name: "Bia" } } };

export async function furnish(app, who, notes = {}) {
  await app.open(who === "solo" ? "?vault=empty" : `?vault=empty&table=${who}`);
  if (who === "solo") return;
  await app.page.evaluate((more) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    const put = (path, grant, released = true) => c.notes.set(path, { path, released, secret_name: false, grant: { kind: grant } });
    put("Mundo/Cena.canvas", "none");
    put("Mundo/Bia.md", "group");
    for (const [p, released] of Object.entries(more)) put(p, "none", released);
    window.__harness.emit("campaign-changed", { paths: [] });
  }, notes);
}

/** A brick floor of w × h pixels, made in the page. */
const floor = (page) =>
  page.evaluate(() => {
    window.__floor = (w, h) => {
      const full = document.createElement("canvas");
      full.width = w;
      full.height = h;
      const g = full.getContext("2d");
      g.fillStyle = "#b59a72";
      g.fillRect(0, 0, w, h);
      for (let y = 0, r = 0; y < h; y += 32, r++)
        for (let x = r % 2 ? -32 : 0, i = 0; x < w; x += 64, i++) {
          g.fillStyle = ["#b59a72", "#a98f68", "#bda27a"][(r * 7 + i * 3) % 3];
          g.fillRect(x + 1, y + 1, 62, 30);
          g.strokeStyle = "#4a3a26";
          g.lineWidth = 2;
          g.strokeRect(x, y, 64, 32);
        }
      return full;
    };
  });
/** The same floor as a picture of the folder, for a window that holds it. */
export async function putFloor(page, path) {
  await floor(page);
  await page.evaluate(
    async ([p, w, h]) => {
      const blob = await new Promise((r) => window.__floor(w, h).toBlob(r, "image/png"));
      window.__harness.core.put(p, new Uint8Array(await blob.arrayBuffer()));
    },
    [path, COLS * STEP, ROWS * STEP],
  );
}

/** The scene's map served as tiles: the brick floor, the squares
 *  covered to her cut out of it, as the server blanks them. `hold`: only
 *  the first answer comes, the next wait for `window.__tiles.go()`. */
export async function serveTiles(page, { width = COLS * STEP, height = ROWS * STEP, hold = false } = {}) {
  await floor(page);
  await page.evaluate(
    ([w, h, held, step, cols, rows]) => {
      const full = window.__floor(w, h);
      const T = { covered: null, open: true, waiting: [], asked: 0 };
      T.go = () => {
        T.open = true;
        for (const f of T.waiting.splice(0)) f();
      };
      window.__tiles = T;
      const cut = document.createElement("canvas");
      cut.width = w;
      cut.height = h;
      const H = window.__harness.core.handlers;
      const levels = 4;
      H["table_fog_map"] = () => ({ state: "ready", width: w, height: h, levels, tile: 256, x: 0, y: 0, w, h, picture: "zqmapa" });
      H["table_fog_tiles_get"] = async (a) => {
        T.asked++;
        const covered = T.covered;
        if (held && T.asked > 1 && !T.open) await new Promise((ok) => T.waiting.push(ok));
        const c = cut.getContext("2d");
        c.clearRect(0, 0, w, h);
        c.drawImage(full, 0, 0);
        if (covered) for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) if (covered[r * cols + q] === "1") c.clearRect(q * step, r * step, step, step);
        return a.tiles.map((t) => {
          const k = 2 ** t.level;
          const o = document.createElement("canvas");
          o.width = Math.max(1, Math.min(256, Math.ceil(w / k) - t.x * 256));
          o.height = Math.max(1, Math.min(256, Math.ceil(h / k) - t.y * 256));
          o.getContext("2d").drawImage(cut, t.x * 256 * k, t.y * 256 * k, o.width * k, o.height * k, 0, 0, o.width, o.height);
          return { level: t.level, x: t.x, y: t.y, data: o.toDataURL("image/png").split(",")[1], later: false };
        });
      };
    },
    [width, height, hold, STEP, COLS, ROWS],
  );
}
/** The squares covered to her now, for the tiles served from here on. */
export const coverTiles = (page, covered) => page.evaluate((c) => (window.__tiles.covered = c), Array.from(covered).join(""));

export async function openDark(app, nodes, files = {}) {
  await app.writeOutside("Mundo/Bia.md", "# Bia\n");
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.writeOutside(PATH, JSON.stringify({ nodes, edges: [] }, null, "\t"));
  await app.folderChanged(["Mundo/Bia.md", PATH, ...nodes.flatMap((n) => (/\.png$/.test(n.file ?? "") ? [n.file] : [])), ...Object.keys(files)], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The view at `zoom` with the board point (x, y) in its middle. */
export async function look(page, zoom, x, y) {
  await page.evaluate(
    ([z, bx, by]) => {
      const a = window.__VERSO_TEST__.board;
      const st = a.getAppState();
      a.updateScene({ appState: { zoom: { value: z }, scrollX: st.width / (2 * z) - bx, scrollY: st.height / (2 * z) - by } });
    },
    [zoom, x, y],
  );
  await page.waitForTimeout(700);
}

/** The mean brightness (0…255) of what is on the screen round board points
 *  (a square of `side` CSS pixels each), read from one shot of the page. */
export async function brightness(page, points, side = 24) {
  const at = await page.evaluate((ps) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return ps.map(([x, y]) => [(x + s.scrollX) * s.zoom.value + s.offsetLeft, (y + s.scrollY) * s.zoom.value + s.offsetTop]);
  }, points);
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ([b, ps, n]) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return ps.map(([x, y]) => {
        const d = g.getImageData(Math.round((x - n / 2) * k), Math.round((y - n / 2) * k), Math.round(n * k), Math.round(n * k)).data;
        let t = 0;
        for (let i = 0; i < d.length; i += 4) t += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        return t / (d.length / 4);
      });
    },
    [png, at, side],
  );
}
