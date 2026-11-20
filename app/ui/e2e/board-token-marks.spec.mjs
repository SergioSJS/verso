// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's marks — its plate (name and bar) and its selected square box —
// over the fog's veil and the game master's shade, for the tokens the
// viewer may see (the real-server round of 2026-11-20, F4): her own token
// at the fog's edge reads whole for a player; the plate of a token in the
// shade outside a picked token's sight is not dimmed for the game master;
// in his token view (fog mode on, a token picked) a token that token does
// not see has no mark over the solid fog. Read on the PAINTED pixels, the
// mode rail on, on a computer and a phone.

import { test, expect } from "./fixtures.mjs";

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Pântano", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 600, height: 400 };
const token = (id, file, x, y, name) => ({ id, type: "file", file, x, y, width: 50, height: 50, verso: { token: { size: 1, name } } });

function layout(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => layout(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + layout(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}

async function putMap(page) {
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 400;
    const g = c.getContext("2d");
    g.fillStyle = "#7d8a5a";
    g.fillRect(0, 0, 600, 400);
    g.fillStyle = "#5c6b3a";
    for (let x = 0; x < 600; x += 50) for (let y = (x / 50) % 2 ? 0 : 50; y < 400; y += 100) g.fillRect(x, y, 50, 50);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    window.__harness.core.put("Mundo/mapa.png", new Uint8Array(await blob.arrayBuffer()));
  });
}

async function atTable(app, who) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open(`?vault=empty&table=${who}`);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
    c.notes.set("Mundo/Goblin.md", { path: "Mundo/Goblin.md", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

async function openBoard(app, nodes, map = true) {
  if (map) await putMap(app.page);
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside("Mundo/Goblin.md", "# Goblin\n");
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Goblin.md", PATH, ...(map ? ["Mundo/mapa.png"] : [])], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The scene, the whole of it, in the middle of the board's view. */
const fit = async (app) => {
  await app.page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 680, st.height / 480);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 300, scrollY: st.height / (2 * zoom) - 200 } });
  });
  await app.settledView();
  await app.page.waitForTimeout(500);
};

/** The painted pixels of the page (a screenshot read back), sampled by `pick` in the page. */
async function painted(page, rects) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, rects }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return rects.map(({ x, y, width, height }) => {
        const d = g.getImageData(Math.floor(x * k), Math.floor(y * k), Math.max(1, Math.floor(width * k)), Math.max(1, Math.floor(height * k))).data;
        const px = [];
        for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
        return px;
      });
    },
    { png, rects },
  );
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mean = (px) => px.reduce((m, p) => [m[0] + p[0] / px.length, m[1] + p[1] / px.length, m[2] + p[2] / px.length], [0, 0, 0]);
/** The share of `px` nearer `a` than `b`. */
const nearer = (px, a, b) => px.filter((p) => dist(p, a) < dist(p, b)).length / px.length;

const accent = (page) =>
  page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--seal)";
    document.querySelector(".board-token")?.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
  });

/** The rectangle of `loc` grown inward by `inset` pixels. */
const inner = async (loc, inset) => {
  const b = await loc.boundingBox();
  return { x: b.x + inset, y: b.y + inset, width: b.width - 2 * inset, height: b.height - 2 * inset };
};
const rightOf = (r, share) => ({ x: r.x + r.width * (1 - share), y: r.y, width: r.width * share, height: r.height });

test.describe("a token's marks over the fog", () => {
  test("a player's own token at the fog's edge: its plate and its box read whole @layout", async ({ app, page }, info) => {
    test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
    await atTable(app, "player");
    // Her sight: covered from x = 320 on (step 8, column 40).
    const bits = await page.evaluate(async () => {
      const [cols, rows] = [75, 50];
      const p = new Uint8Array(Math.ceil((cols * rows) / 8));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (c >= 40) p[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
      const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
      let bin = "";
      for (const b of z) bin += String.fromCharCode(b);
      return btoa(bin);
    });
    // Her token straddles the edge: its plate's right half over the fog.
    await openBoard(app, [scene({ fog: { v: 1, step: 8, cols: 75, rows: 50, bits } }), token("t1", "Mundo/Heroina.md", 300, 150, "Heroína")], false);
    await fit(app);
    await app.select("t1");
    const plate = page.locator('[data-testid="board-token-plate"][data-token-plate="t1"]');
    await expect(plate).toBeVisible();
    await page.waitForTimeout(500);
    const seal = await accent(page);
    const v = await app.view();
    // The fog's colour, far inside it.
    const far = await app.toPage(560, 60);
    const name = await inner(plate.locator(".board-play-plate-name"), 2);
    const slot = await page.locator('.board-card-slot[data-card="t1"]').boundingBox();
    const [fogPx, namePx, edgePx] = await painted(page, [
      { x: far.x - 3, y: far.y - 3, width: 6, height: 6 },
      rightOf(name, 0.35),
      // The box's right edge, inside its 2.5 px band, along the middle of the cell.
      { x: slot.x + slot.width - 2, y: slot.y + slot.height * 0.3, width: 1, height: slot.height * 0.4 },
    ]);
    const fog = mean(fogPx);
    expect(dist(fog, seal), "the fog and the accent are told apart").toBeGreaterThan(40);
    expect(v.zoom).toBeGreaterThan(0);
    // The plate's right part, over the fog, painted in the plate's accent, not the fog.
    expect(nearer(namePx, seal, fog), "the plate's right part is the plate's").toBeGreaterThan(0.6);
    // The box's right edge, over the fog, painted in the accent.
    expect(nearer(edgePx, seal, fog), "the box's right edge is the accent").toBeGreaterThan(0.7);
  });

  test("the game master, a token picked: another token's plate in the shade outside its sight is not dimmed @layout", async ({ app, page }, info) => {
    test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
    await atTable(app, "owner");
    // The harness's sight: a disc of 120 round the picked token's centre (125, 175).
    await openBoard(app, [scene({ map: "mapa", vision: {} }), MAP, token("t1", "Mundo/Heroina.md", 100, 150, "Heroína"), token("t2", "Mundo/Goblin.md", 480, 300, "Goblin")]);
    await fit(app);
    const plate = page.locator('[data-testid="board-token-plate"][data-token-plate="t2"]');
    await expect(plate).toBeVisible();
    const name = () => inner(plate.locator(".board-play-plate-name"), 2);
    const [clear] = await painted(page, [await name()]);
    await app.select("t1");
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
    // The shade is drawn round it: the map beside t2 is darker than before.
    await page.waitForTimeout(800);
    const [shaded] = await painted(page, [await name()]);
    expect(dist(mean(shaded), mean(clear)), "the plate as bright as with no shade").toBeLessThan(12);
  });

  test("the game master's token view: a token it does not see has no mark over the solid fog", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a computer's: fog mode's switch on the top bar");
    await atTable(app, "owner");
    await openBoard(app, [scene({ map: "mapa", vision: {} }), MAP, token("t1", "Mundo/Heroina.md", 100, 150, "Heroína"), token("t2", "Mundo/Goblin.md", 480, 300, "Goblin")]);
    await fit(app);
    await page.getByTestId("board-scene-bar-fog-mode").click();
    await app.select("t1");
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
    const marks = page.getByTestId("board-token-marks");
    await expect(marks.locator('[data-token-plate="t1"]')).toHaveCount(1);
    await expect(marks.locator('[data-token-plate="t2"]')).toHaveCount(0);
    await expect(marks.locator('[data-token-box="t2"]')).toHaveCount(0);
    // Its plate, where it lies, is painted the fog's colour: solid.
    await page.waitForTimeout(800);
    const plate = page.locator('[data-testid="board-token-plate"][data-token-plate="t2"]');
    const far = await app.toPage(560, 60);
    const [fogPx, platePx] = await painted(page, [{ x: far.x - 3, y: far.y - 3, width: 6, height: 6 }, await inner(plate, 1)]);
    const fog = mean(fogPx);
    expect(platePx.filter((p) => dist(p, fog) < 12).length / platePx.length, "nothing of it drawn over the fog").toBeGreaterThan(0.95);
  });
});

// A selected token's square box in the theme's accent (the maintainer's
// rule) with a thin halo of the theme's paper on both sides: on a map of
// the accent's own colour (the light theme's dark red on the Cripta's red
// carpet, the real-server round of 2026-11-20, F8) the box still reads.
// Painted pixels across the box's edge, in a light and a dark theme.
test.describe("a selected token's box on a map of its own colour", () => {
  test("a halo of the paper round the accent: the box reads on any map @layout", async ({ app, page }, info) => {
    test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
    await app.open("?vault=empty");
    const paperOf = () =>
      page.evaluate(() => {
        const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        g.fillStyle = getComputedStyle(document.body).backgroundColor;
        g.fillRect(0, 0, 1, 1);
        return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
      });
    for (const [palette, dark, name] of [["", false, "light"], ["slate", true, "slate-dark"]]) {
      await page.evaluate(([palette, dark]) => {
        const r = document.documentElement;
        if (palette) r.dataset.palette = palette;
        else delete r.dataset.palette;
        r.dataset.theme = dark ? "dark" : "light";
      }, [palette, dark]);
      await page.waitForTimeout(200);
      // The accent, resolved, painted as the map: the token stands on its own colour.
      const seal = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.color = "var(--seal)";
        document.body.appendChild(probe);
        const c = getComputedStyle(probe).color;
        probe.remove();
        const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        g.fillStyle = c;
        g.fillRect(0, 0, 1, 1);
        return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
      });
      const file = `Tapete ${name}.png`;
      await page.evaluate(async ([rgb, file]) => {
        const c = new OffscreenCanvas(64, 64);
        const g = c.getContext("2d");
        g.fillStyle = `rgb(${rgb.join(",")})`;
        g.fillRect(0, 0, 64, 64);
        window.__harness.core.put(file, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
      }, [seal, file]);
      const board = `Sala ${name}.canvas`;
      await app.writeOutside("Heroina.md", "# Heroína\n");
      const nodes = [
        { id: "cena", type: "group", label: "Sala", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: { ...GRID, shown: false }, map: "mapa" } } },
        { id: "mapa", type: "file", file, x: 0, y: 0, width: 600, height: 400 },
        token("t1", "Heroina.md", 250, 150, "Heroína"),
      ];
      await app.writeOutside(board, layout({ nodes, edges: [] }));
      await app.folderChanged([board, file, "Heroina.md"], true);
      await app.quickOpen(`Sala ${name}`);
      await app.boardReady();
      await fit(app);
      await app.select("t1");
      await expect(page.getByTestId("board-token-marks").locator('[data-token-box="t1"]')).toHaveCount(1);
      await page.waitForTimeout(400);
      const paper = await paperOf();
      // Into the cell's top left corner along its diagonal, from 2 px
      // outside to 3.5 px in: off the round face, which starts further in.
      const cell = await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const e = a.getSceneElements().find((x) => x.id === "t1");
        const z = s.zoom.value;
        return { x: (e.x + s.scrollX) * z + s.offsetLeft, y: (e.y + s.scrollY) * z + s.offsetTop, h: e.height * z };
      });
      const rects = [];
      for (let d = -2; d <= 3.5; d += 0.5) rects.push({ x: cell.x + d, y: cell.y + d, width: 1, height: 1 });
      const across = (await painted(page, rects)).map((p) => p[0]);
      const map = across[0];
      expect(dist(map, seal), `${name}: the map is the accent's own colour`).toBeLessThan(20);
      // Somewhere across the edge a pixel of the paper, far from the map's colour.
      const best = across.reduce((a, b) => (dist(b, seal) > dist(a, seal) ? b : a));
      expect(dist(best, seal), `${name}: the box told apart from a map of its colour (${JSON.stringify(across)})`).toBeGreaterThan(Math.min(90, dist(paper, seal) * 0.6));
      // And the accent itself still painted there.
      expect(across.some((p) => dist(p, seal) < 30), `${name}: the box in the accent`).toBe(true);
    }
  });
});

// Two tokens side by side: their plates never over one another (F9: "PV
// atual PV a s 28/28"); each one's bar painted whole. Ana is at full health
// (her bar's fill green to its right end); Bia, beside her, nearly out (her
// bar mostly its empty track): before, Bia's plate lay over the right half
// of Ana's.
test.describe("two tokens side by side", () => {
  test("their plates do not cover each other; each bar reads whole @layout", async ({ app, page }, info) => {
    test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
    await app.open("?vault=empty");
    const sheet = (name, now) => `# ${name}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${name}\nhp: 28\nhp_current: ${now}\n\`\`\`\n`;
    await app.writeOutside("Ana.md", sheet("Ana", 28));
    await app.writeOutside("Bia.md", sheet("Bia", 2));
    const nodes = [
      { id: "cena", type: "group", label: "Sala", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: { ...GRID, shown: false } } } },
      token("ana", "Ana.md", 250, 150, "Ana"),
      token("bia", "Bia.md", 300, 150, "Bia"),
    ];
    await app.writeOutside("Sala.canvas", layout({ nodes, edges: [] }));
    await app.folderChanged(["Sala.canvas", "Ana.md", "Bia.md"], true);
    await app.quickOpen("Sala");
    await app.boardReady();
    // At 100 %: 50 px tokens, their bars shown.
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - 300, scrollY: s.height / 2 - 200 } });
    });
    await app.settledView();
    const bar = (id) => page.locator(`[data-testid="board-token-plate"][data-token-plate="${id}"] [data-testid="board-token-plate-bar"]`);
    await expect(bar("ana")).toBeVisible();
    await expect(bar("bia")).toBeVisible();
    await page.waitForTimeout(500);
    const plate = (id) => page.locator(`[data-testid="board-token-plate"][data-token-plate="${id}"]`).boundingBox();
    const [a, b] = [await plate("ana"), await plate("bia")];
    const over = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(over, `the plates meet: ${JSON.stringify([a, b])}`).toBe(false);
    // Painted: Ana's bar green to its right end, just inside it.
    const ab = await bar("ana").boundingBox();
    const [end] = await painted(page, [{ x: ab.x + ab.width - 4, y: ab.y + ab.height / 2 - 1, width: 2, height: 2 }]);
    const fill = await bar("ana").locator(".board-play-plate-fill").evaluate((el) => {
      const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      g.fillStyle = getComputedStyle(el).backgroundColor;
      g.fillRect(0, 0, 1, 1);
      return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
    });
    expect(Math.min(...end.map((p) => dist(p, fill))), `Ana's bar's right end painted in her fill (${JSON.stringify(end)} vs ${fill})`).toBeLessThan(40);
  });
});
