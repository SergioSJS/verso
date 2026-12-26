// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's marks — its selected square box — over the fog's veil and the
// game master's shade, for the tokens the viewer may see (the real-server
// round of 2026-11-20, F4): her own token's box at the fog's edge reads
// whole for a player; in his token view (fog mode on, a token picked) a
// token that token does not see has no mark over the solid fog, its name
// neither. A token is pure at rest (the maintainer's decision of
// 2026-11-24): no plate of a name and bars under it; its name, when shown,
// inside its square. Read on the PAINTED pixels, the mode rail on, on a
// computer and a phone.

import { test, expect } from "./fixtures.mjs";

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Pântano", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 600, height: 400 };
const token = (id, file, x, y, name, label = false) => ({ id, type: "file", file, x, y, width: 50, height: 50, verso: { token: { size: 1, name, ...(label ? { label: true } : {}) } } });

/** Whether the box `a` lies inside the box `b` (half a pixel's slack). */
const within = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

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

test.describe("a token's marks over the fog", () => {
  test("a player's own token at the fog's edge: its box reads whole, its name inside its square @layout", async ({ app, page }, info) => {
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
    // Her token straddles the edge: its box's right side over the fog.
    await openBoard(app, [scene({ fog: { v: 1, step: 8, cols: 75, rows: 50, bits } }), token("t1", "Mundo/Heroina.md", 300, 150, "Heroína", true)], false);
    await fit(app);
    await app.select("t1");
    await expect(page.getByTestId("board-token-marks").locator('[data-token-box="t1"]')).toHaveCount(1);
    await page.waitForTimeout(500);
    const seal = await accent(page);
    // The fog's colour, far inside it.
    const far = await app.toPage(560, 60);
    const slot = await page.locator('.board-card-slot[data-card="t1"]').boundingBox();
    const [fogPx, edgePx] = await painted(page, [
      { x: far.x - 3, y: far.y - 3, width: 6, height: 6 },
      // The box's right edge, inside its 2.5 px band, along the middle of the cell.
      { x: slot.x + slot.width - 2, y: slot.y + slot.height * 0.3, width: 1, height: slot.height * 0.4 },
    ]);
    const fog = mean(fogPx);
    expect(dist(fog, seal), "the fog and the accent are told apart").toBeGreaterThan(40);
    // The box's right edge, over the fog, painted in the accent.
    expect(nearer(edgePx, seal, fog), "the box's right edge is the accent").toBeGreaterThan(0.7);
    // Her name, switched on, inside her square (none on a token under
    // 30 px on the screen: a phone's fitted view); no plate, no other mark.
    const name = page.locator('.board-card-slot[data-card="t1"] .board-token-name');
    if (slot.width >= 30) {
      const nb = await name.boundingBox();
      expect(nb, "her name is written").not.toBeNull();
      expect(within(nb, slot), `her name ${JSON.stringify(nb)} inside her square ${JSON.stringify(slot)}`).toBe(true);
    } else await expect(name).toHaveCount(0);
    await expect(page.getByTestId("board-token-marks").locator(".board-cards-plane > *")).toHaveCount(1);
  });

  test("the game master, a token picked: another token in the shade outside its sight keeps its name in its square, nothing of it over the shade @layout", async ({ app, page }, info) => {
    test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
    await atTable(app, "owner");
    // The harness's sight: a disc of 120 round the picked token's centre (125, 175).
    await openBoard(app, [scene({ map: "mapa", vision: {} }), MAP, token("t1", "Mundo/Heroina.md", 100, 150, "Heroína"), token("t2", "Mundo/Goblin.md", 480, 300, "Goblin", true)]);
    await fit(app);
    await app.select("t1");
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
    await page.waitForTimeout(800);
    const slot = await page.locator('.board-card-slot[data-card="t2"]').boundingBox();
    const name = page.locator('.board-card-slot[data-card="t2"] .board-token-name');
    if (slot.width >= 30) {
      const nb = await name.boundingBox();
      expect(nb, "the goblin's name is written").not.toBeNull();
      expect(within(nb, slot), `its name ${JSON.stringify(nb)} inside its square ${JSON.stringify(slot)}`).toBe(true);
    } else await expect(name).toHaveCount(0);
    // Over the shade, only the picked token's box: nothing of the goblin's.
    const marks = page.getByTestId("board-token-marks");
    await expect(marks.locator('[data-token-box="t1"]')).toHaveCount(1);
    await expect(marks.locator(".board-cards-plane > *")).toHaveCount(1);
  });

  test("the game master's token view: a token it does not see has no mark over the solid fog, its name neither", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a computer's: fog mode's switch on the top bar");
    await atTable(app, "owner");
    await openBoard(app, [scene({ map: "mapa", vision: {} }), MAP, token("t1", "Mundo/Heroina.md", 100, 150, "Heroína"), token("t2", "Mundo/Goblin.md", 480, 300, "Goblin", true)]);
    await fit(app);
    await page.getByTestId("board-scene-bar-fog-mode").click();
    await app.select("t1");
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
    const marks = page.getByTestId("board-token-marks");
    await expect(marks.locator('[data-token-box="t1"]')).toHaveCount(1);
    await expect(marks.locator('[data-token-box="t2"]')).toHaveCount(0);
    await expect(marks.locator(".board-cards-plane > *")).toHaveCount(1);
    // Its square, its name's strip and all, is painted the fog's colour: solid.
    await page.waitForTimeout(800);
    const far = await app.toPage(560, 60);
    const [fogPx, tokPx] = await painted(page, [{ x: far.x - 3, y: far.y - 3, width: 6, height: 6 }, await inner(page.locator('.board-card-slot[data-card="t2"]'), 1)]);
    const fog = mean(fogPx);
    expect(tokPx.filter((p) => dist(p, fog) < 12).length / tokPx.length, "nothing of it drawn over the fog").toBeGreaterThan(0.95);
  });
});

// A selected token's square box in the theme's accent (the maintainer's
// rule) with a thin halo of the theme's paper round it: on a map of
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

// Two tokens side by side (F9: their plates once lay over one another,
// "PV atual PV a s 28/28"). A token is pure at rest since 2026-11-24: each
// one's name, switched on, inside its own square, never over the other;
// no bar at rest; each one's bar whole in its HUD, when it is acted on.
// Ana is at full health; Bia, beside her, nearly out.
test.describe("two tokens side by side", () => {
  test("their names stay in their own squares; no bar at rest; each bar whole in its HUD @layout", async ({ app, page }, info) => {
    test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
    await app.open("?vault=empty");
    const sheet = (name, now) => `# ${name}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${name}\nhp: 28\nhp_current: ${now}\n\`\`\`\n`;
    await app.writeOutside("Ana.md", sheet("Ana", 28));
    await app.writeOutside("Bia.md", sheet("Bia", 2));
    const nodes = [
      { id: "cena", type: "group", label: "Sala", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: { ...GRID, shown: false } } } },
      token("ana", "Ana.md", 250, 150, "Ana", true),
      token("bia", "Bia.md", 300, 150, "Bia", true),
    ];
    await app.writeOutside("Sala.canvas", layout({ nodes, edges: [] }));
    await app.folderChanged(["Sala.canvas", "Ana.md", "Bia.md"], true);
    await app.quickOpen("Sala");
    await app.boardReady();
    // At 100 %: 50 px tokens.
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - 300, scrollY: s.height / 2 - 200 } });
    });
    await app.settledView();
    await page.waitForTimeout(500);
    const box = (id) => page.locator(`.board-card-slot[data-card="${id}"]`).boundingBox();
    const nameOf = (id) => page.locator(`.board-card-slot[data-card="${id}"] .board-token-name`);
    await expect(nameOf("ana")).toHaveText("Ana");
    await expect(nameOf("bia")).toHaveText("Bia");
    const [sa, sb, na, nb] = [await box("ana"), await box("bia"), await nameOf("ana").boundingBox(), await nameOf("bia").boundingBox()];
    expect(within(na, sa), `Ana's name ${JSON.stringify(na)} inside her square ${JSON.stringify(sa)}`).toBe(true);
    expect(within(nb, sb), `Bia's name ${JSON.stringify(nb)} inside her square ${JSON.stringify(sb)}`).toBe(true);
    const over = na.x < nb.x + nb.width && nb.x < na.x + na.width && na.y < nb.y + nb.height && nb.y < na.y + na.height;
    expect(over, `the names meet: ${JSON.stringify([na, nb])}`).toBe(false);
    // No bar at rest.
    await expect(page.getByText(/\b(2|28)\s*\/\s*28\b/)).toHaveCount(0);
    // Acted on: each one's HUD, its name and its bar whole.
    await app.railMode("tokens");
    for (const [id, name, now, fill] of [["ana", "Ana", "28 / 28", "100%"], ["bia", "Bia", "2 / 28", "7%"]]) {
      await app.hud(id);
      const hud = page.getByTestId("board-token-panel");
      await expect(hud.getByTestId("board-token-panel-name")).toHaveText(name);
      await expect(hud.getByTestId("board-token-panel-value")).toHaveText(now);
      await expect(hud.getByTestId("board-token-panel-value").locator(".vtt-pill-fill")).toHaveAttribute("style", new RegExp(`width: ${fill}`));
      await page.keyboard.press("Escape");
      await app.select();
      await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
    }
  });
});
