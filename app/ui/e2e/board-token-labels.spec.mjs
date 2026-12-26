// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token is pure on the map (the maintainer's decision of 2026-11-24,
// ADR 0121's revision of that day; Foundry's default the model): the plate
// of a name and hit points under every token ruined the view of the map.
// - At rest a token is its own square and nothing more: no name, no bar,
//   nothing of it drawn outside the square, for a player and for the game
//   master, at 50, 100 and 200 %.
// - Its name is optional (`verso.token.label`, "Mostrar o nome no token"):
//   when on, it is written INSIDE the token, on a strip along its foot, the
//   strip's box inside the token's at every zoom, on a computer and a phone.
// - Its name, its hit points and any other indicator show when the token is
//   acted on: in its HUD (a right click, the phone's second tap), with its
//   buttons; the name whether or not the strip is on (the maintainer: "é
//   importante").
// - Who reads what is unchanged: a player reads a token's name only as she
//   was served it (a face with no name gives her none, on the map or in the
//   HUD), and never another player's hit points (the phone at the table of
//   2026-11-22: Bia's "PV atuais 16/16" over Ana's token).

import { test, expect } from "./fixtures.mjs";

const G = 70;
const GRID = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = (n, hp) => `# ${n}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${n}\nhp: ${hp}\nhp_current: ${hp}\n\`\`\`\n`;
const tok = (id, n, cx, cy, label) => ({ id, type: "file", file: `Mundo/${n}.md`, x: cx * G, y: cy * G, width: G, height: G, verso: { token: { size: 1, name: n, ...(label ? { label: true } : {}) } } });
/** A token as a player who does not see its note is served it when its
 *  public face has a picture and no name (the core's `face_node`): a
 *  locked text card, no name anywhere in it, its name switched on. */
const faceless = (id, cx, cy) => ({ id, type: "text", text: "", x: cx * G, y: cy * G, width: G, height: G, verso: { locked: true, token: { size: 1, image: "Mundo/vulto.png", label: true } } });

/** A flat picture of `color`, put in the folder at `path`. */
async function picture(page, path, color) {
  await page.evaluate(
    async ([path, color]) => {
      const c = new OffscreenCanvas(64, 64);
      const g = c.getContext("2d");
      g.fillStyle = color;
      g.fillRect(0, 0, 64, 64);
      window.__harness.core.put(path, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
    },
    [path, color],
  );
}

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

/** Ana at (10, 8) and a token on every side of her. */
const crowd = (label) => [
  tok("ana", "Ana", 10, 8, label),
  ...[["bia", "Bia", 10, 7], ["cid", "Cid", 11, 7], ["dan", "Dan", 11, 8], ["eva", "Eva", 11, 9], ["fil", "Fil", 10, 9], ["gil", "Gil", 9, 9], ["hal", "Hal", 9, 8], ["ivo", "Ivo", 9, 7]].map(([id, n, x, y]) => tok(id, n, x, y, label)),
];

/** A table on a server, the window `who` ("player": Ana, who edits Ana.md
 *  and reads the others; "owner": the game master); a scene holding `nodes`. */
async function furnish(app, who, nodes) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail.help", "1"));
  await app.open(`?vault=empty&table=${who}`);
  await picture(app.page, "Mundo/vulto.png", "#5a3a2a");
  const notes = nodes.filter((n) => n.type === "file").map((n) => n.verso.token.name);
  const all = [{ id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: G * 20, height: G * 16, verso: { scene: { version: 1, grid: GRID } } }, ...nodes];
  const files = { "Mundo/Cena.canvas": layout({ nodes: all, edges: [] }) };
  for (const n of notes) files[`Mundo/${n}.md`] = NOTE(n, n === "Ana" ? 20 : 16);
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged([...Object.keys(files), "Mundo/vulto.png"], true);
  await app.page.evaluate((notes) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    for (const n of notes) {
      const p = `Mundo/${n}.md`;
      // Ana's sheet is hers; the others' she reads (the table sees them).
      c.notes.set(p, { path: p, released: true, secret_name: false, grant: n === "Ana" ? { kind: "player", account: "acc-ana" } : { kind: "none" } });
      c.sets.set(p, { whole: "see", rows: new Map(n === "Ana" ? [["acc-ana", "edit"]] : []) });
    }
    window.__harness.emit("campaign-changed", { paths: [] });
  }, notes);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The view at zoom `z`, Ana in its middle, nothing selected. */
async function zoomTo(app, z) {
  await app.page.evaluate(
    ([z, x, y]) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: {} } });
    },
    [z, G * 10.5, G * 8.5],
  );
  await app.settledView();
  await app.page.waitForTimeout(400);
}

/** Every token's square, everything drawn in it, its name strip, and what
 *  of a token lies anywhere else on the page (a plate, a label). */
function readBoard(page) {
  return page.evaluate(() => {
    const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
    const tokens = [...document.querySelectorAll(".board-cards-plane > .board-card-slot.is-token")].map((slot) => {
      const r = slot.getBoundingClientRect();
      const parts = [...slot.querySelectorAll("*")]
        .filter((e) => getComputedStyle(e).display !== "none")
        .map((e) => ({ cls: String(e.className?.baseVal ?? e.className), ...box(e.getBoundingClientRect()) }))
        .filter((p) => p.w >= 1 && p.h >= 1);
      const name = slot.querySelector(".board-token-name");
      return { id: slot.dataset.card, ...box(r), parts, name: name ? { text: name.textContent, ...box(name.getBoundingClientRect()) } : null };
    });
    // What of a token lies outside its card's slot: a plate or a word of
    // old, and anything on the marks' layer (a selected box, a target).
    const loose = document.querySelectorAll("[data-token-plate], .board-play-plate, .board-ghost-word, .board-token-marks .board-cards-plane > *").length;
    return { tokens, loose };
  });
}

const within = (p, b, slack = 0.6) => p.x >= b.x - slack && p.y >= b.y - slack && p.x + p.w <= b.x + b.w + slack && p.y + p.h <= b.y + b.h + slack;
const meets = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** The HUD of token `id` opened as a person acts on it: a right click, or
 *  on a finger a tap and, after a double tap's time, a second. */
async function actOn(app, page, id, finger) {
  const c = await app.centerOf(id);
  if (finger) {
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForTimeout(700);
    await page.touchscreen.tap(c.x, c.y);
  } else await page.mouse.click(c.x, c.y, { button: "right" });
  const hud = page.getByTestId("board-token-panel");
  await expect(hud).toBeVisible();
  await expect(hud).toHaveAttribute("data-mode", /ring|strip/);
  return hud;
}
async function letGo(page) {
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
  await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
}

test.beforeEach(async ({}, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
});

for (const who of ["player", "owner"]) {
  const seat = who === "player" ? "player Ana" : "the game master";

  test(`${seat}, at rest: every token pure — no name, no bar, nothing outside its square @layout`, async ({ app, page }) => {
    await furnish(app, who, crowd(false));
    for (const z of [0.5, 1, 2]) {
      await zoomTo(app, z);
      const at = `${z * 100} %`;
      const seen = await readBoard(page);
      expect(seen.tokens.length, at).toBe(9);
      expect(seen.loose, `${at}: no plate or label of a token anywhere`).toBe(0);
      for (const t of seen.tokens) {
        expect(t.name, `${at}: ${t.id} writes no name`).toBeNull();
        for (const p of t.parts) expect(within(p, t), `${at}: ${t.id}'s ${p.cls} ${JSON.stringify(p)} outside its square ${JSON.stringify(t)}`).toBe(true);
      }
      // No bar at rest: no hit points anywhere on the page.
      await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
      await expect(page.getByText(/\b(16|20)\s*\/\s*(16|20)\b/)).toHaveCount(0);
    }
  });

  test(`${seat}, the name on: written inside each token's own square at 50, 100 and 200 % @layout`, async ({ app, page }) => {
    await furnish(app, who, crowd(true));
    for (const z of [0.5, 1, 2]) {
      await zoomTo(app, z);
      const at = `${z * 100} %`;
      const seen = await readBoard(page);
      expect(seen.loose, at).toBe(0);
      for (const t of seen.tokens) {
        expect(t.name, `${at}: ${t.id}'s name`).not.toBeNull();
        expect(t.name.text, at).toBe(t.id[0].toUpperCase() + t.id.slice(1));
        expect(within(t.name, t), `${at}: ${t.id}'s name ${JSON.stringify(t.name)} inside its square ${JSON.stringify(t)}`).toBe(true);
        // At its foot, centred.
        expect(Math.abs(t.name.y + t.name.h - (t.y + t.h)), `${at}: ${t.id}'s name at the foot`).toBeLessThanOrEqual(1);
        expect(Math.abs(t.name.x + t.name.w / 2 - (t.x + t.w / 2)), `${at}: ${t.id}'s name centred`).toBeLessThanOrEqual(1);
        for (const o of seen.tokens) if (o !== t) expect(meets(t.name, o), `${at}: ${t.id}'s name over ${o.id}`).toBe(false);
        for (const p of t.parts) expect(within(p, t), `${at}: ${t.id}'s ${p.cls} outside its square`).toBe(true);
      }
      // A long name is cut to the square, never past it.
      const ana = seen.tokens.find((t) => t.id === "ana");
      expect(ana.name.w, at).toBeLessThanOrEqual(ana.w + 0.6);
    }
  });
}

test("the name on is painted on the table's canvas, inside the token, and only when on", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  await app.open("");
  // A flat blue picture for both tokens: the strip's paper shows against it.
  await picture(page, "azul.png", "#2b4a7a");
  const node = (id, x, label) => ({ id, type: "file", file: `${id}.md`, x, y: 140, width: G, height: G, verso: { token: { size: 1, name: id, image: "azul.png", ...(label ? { label: true } : {}) } } });
  const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: G * 10, height: G * 6, verso: { scene: { version: 1, grid: GRID } } };
  await app.writeOutside("Ana.md", "# Ana\n");
  await app.writeOutside("Bia.md", "# Bia\n");
  await app.writeOutside("Pantano.canvas", JSON.stringify({ nodes: [group, node("Ana", 140, true), node("Bia", 350, false)], edges: [] }, null, "\t"));
  await app.folderChanged(["Pantano.canvas", "Ana.md", "Bia.md", "azul.png"], true);
  await app.quickOpen("Pantano");
  await app.boardReady();
  await app.settledView();
  for (const z of [0.5, 1, 2]) {
    await page.evaluate((z) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - 280, scrollY: s.height / (2 * z) - 175, selectedElementIds: {} } });
    }, z);
    await app.settledView();
    await page.waitForTimeout(500);
    /** The share of light pixels in the lowest fifth of a token's square, read off the token canvas. */
    const light = (id) =>
      page.evaluate((id) => {
        const c = document.querySelector('[data-testid="board-scene-tokens"]');
        const slot = document.querySelector(`.board-card-slot[data-card="${id}"]`).getBoundingClientRect();
        const cr = c.getBoundingClientRect();
        const k = c.width / cr.width;
        const x = Math.round((slot.left - cr.left + slot.width * 0.3) * k);
        const y = Math.round((slot.top - cr.top + slot.height * 0.82) * k);
        const w = Math.max(1, Math.round(slot.width * 0.4 * k));
        const h = Math.max(1, Math.round(slot.height * 0.14 * k));
        const d = c.getContext("2d").getImageData(x, y, w, h).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 450) n++;
        return n / (d.length / 4);
      }, id);
    /** The painted pixels of the token canvas in a band 2 to 12 px round a token's square. */
    const outside = (id) =>
      page.evaluate((id) => {
        const c = document.querySelector('[data-testid="board-scene-tokens"]');
        const slot = document.querySelector(`.board-card-slot[data-card="${id}"]`).getBoundingClientRect();
        const cr = c.getBoundingClientRect();
        const k = c.width / cr.width;
        const g = c.getContext("2d");
        const x0 = Math.round((slot.left - cr.left - 12) * k);
        const y0 = Math.round((slot.top - cr.top - 12) * k);
        const w = Math.round((slot.width + 24) * k);
        const h = Math.round((slot.height + 24) * k);
        const d = g.getImageData(x0, y0, w, h).data;
        let n = 0;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const px = x / k - 12;
            const py = y / k - 12;
            const inBox = px > -2 && py > -2 && px < slot.width + 2 && py < slot.height + 2;
            if (!inBox && d[(y * w + x) * 4 + 3] > 0) n++;
          }
        return n;
      }, id);
    const at = `${z * 100} %`;
    expect(await light("Ana"), `${at}: Ana's strip painted`).toBeGreaterThan(0.3);
    expect(await light("Bia"), `${at}: Bia, the name off, nothing painted at her foot`).toBeLessThan(0.02);
    expect(await outside("Ana"), `${at}: nothing of Ana painted outside her square`).toBe(0);
    expect(await outside("Bia"), `${at}: nothing of Bia painted outside her square`).toBe(0);
  }
});

test.describe("acted on: the HUD shows the name and the bars", () => {
  test("a computer: the game master and player Ana, a right click; let go, nothing but the token", async ({ app, page }, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
    await furnish(app, "owner", crowd(false));
    await zoomTo(app, 1);
    for (const [id, name, hp] of [["ana", "Ana", "20 / 20"], ["bia", "Bia", "16 / 16"]]) {
      const hud = await actOn(app, page, id, false);
      await expect(hud.getByTestId("board-token-panel-name")).toHaveText(name);
      await expect(hud.getByTestId("board-token-panel-name")).toBeVisible();
      await expect(hud.getByTestId("board-token-panel-value")).toHaveText(hp);
      await letGo(page);
      await expect(page.getByTestId("board-token-panel-value")).toHaveCount(0);
    }
  });

  test("a computer, player Ana: her own name and HP; Bia's name and never her HP; a faceless token no name", async ({ app, page }, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
    await furnish(app, "player", [...crowd(true), faceless("vul", 13, 8)]);
    await zoomTo(app, 1);
    let hud = await actOn(app, page, "ana", false);
    await expect(hud.getByTestId("board-token-panel-name")).toHaveText("Ana");
    await expect(hud.getByTestId("board-token-panel-value")).toHaveText("20 / 20");
    await letGo(page);
    hud = await actOn(app, page, "bia", false);
    await expect(hud.getByTestId("board-token-panel-name")).toHaveText("Bia");
    await expect(hud.getByTestId("board-token-panel-value")).toHaveCount(0);
    await expect(page.getByText(/16\s*\/\s*16/)).toHaveCount(0);
    expect(await page.locator('[data-testid="board-token"][data-token="bia"]').getAttribute("aria-label")).not.toMatch(/16/);
    await letGo(page);
    // Served a face with no name: none on the map, the strip on or not, and none in its HUD.
    await expect(page.locator('.board-card-slot[data-card="vul"] .board-token-name')).toHaveCount(0);
    await app.railMode("tokens");
    await app.hud("vul");
    hud = page.getByTestId("board-token-panel");
    await expect(hud.getByTestId("board-token-panel-name")).toHaveCount(0);
    // Its accessible name is still a token's.
    await expect(page.locator('[data-testid="board-token"][data-token="vul"]')).toHaveAttribute("aria-label", /^Token /);
  });

  test.describe("a phone, 390 × 844", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test("a second tap opens the HUD with the name and the HP; Bia's name, never her HP", async ({ app, page }, info) => {
      test.skip(info.project.name !== "chromium", "Playwright moves a finger only in Chromium");
      await furnish(app, "player", crowd(false));
      await zoomTo(app, 1);
      let hud = await actOn(app, page, "ana", true);
      await expect(hud.getByTestId("board-token-panel-name")).toHaveText("Ana");
      await expect(hud.getByTestId("board-token-panel-name")).toBeVisible();
      await expect(hud.getByTestId("board-token-panel-value")).toHaveText("20 / 20");
      await letGo(page);
      hud = await actOn(app, page, "bia", true);
      await expect(hud.getByTestId("board-token-panel-name")).toHaveText("Bia");
      await expect(hud.getByTestId("board-token-panel-value")).toHaveCount(0);
      await expect(page.getByText(/16\s*\/\s*16/)).toHaveCount(0);
    });
  });
});
