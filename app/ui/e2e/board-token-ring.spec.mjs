// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// ONE ring round a token (the maintainer's shots of 2026-11-19: a white
// line, an amber one, a thick dashed one and the HUD's round one portrait,
// "Quem pensou que isso seria uma boa ideia?"). On the board (Jogar, which
// drew the same token card, went with ADR 0124 R7), on a 10-unit grid and a
// 64-unit one: a selected token — shown, or
// hidden from the players — has exactly one element drawing a ring round
// it, its own frame, 2 to 5 px wide on the screen at any zoom; hidden, its
// face is not dimmed (the eye-slash badge says it); the face carries no
// text but, switched on, its name inside it (2026-11-24). Shots, before
// and after, in both engines, to
// e2e/results/ring-shots when run in Docker (scripts/check-e2e.sh).

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

const OUT = existsSync("/out/e2e") ? "/out/e2e/ring-shots" : null;
const PHASE = process.env.SHOT_PHASE ?? "depois";
const GRID = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 });
const NOTE = "# Ana\n\n```statblock\nlayout: cairn-monster\nname: Ana\nhp: 28\nhp_current: 28\n```\n";

/** The elements drawing a ring round the token whose face is `face`: any
 *  visible element (or its ::before / ::after) round about the token's
 *  size and centred on it, with a border, an outline or a shadow. Each
 *  with its width on the screen. */
function ringsRound(page, face) {
  return page.evaluate((sel) => {
    const tok = document.querySelector(sel);
    if (!tok) return null;
    const t = tok.getBoundingClientRect();
    const cx = t.left + t.width / 2;
    const cy = t.top + t.height / 2;
    const out = [];
    const px = (v) => parseFloat(v) || 0;
    const look = (el, pseudo, r, scale) => {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo && (cs.content === "none" || cs.content === "normal")) return;
      // A pseudo-element's own scale (the ring is laid out in the screen's
      // pixels and scaled back, token.css).
      const m = pseudo && cs.transform.startsWith("matrix(") ? parseFloat(cs.transform.slice(7)) : 1;
      if (Number.isFinite(m) && m > 0) scale *= m;
      if (cs.display === "none" || cs.visibility !== "visible" || Number(cs.opacity) === 0) return;
      const near = Math.abs(r.left + r.width / 2 - cx) < t.width * 0.2 && Math.abs(r.top + r.height / 2 - cy) < t.height * 0.2;
      const sized = r.width > t.width * 0.8 && r.width < t.width * 1.8;
      if (!near || !sized) return;
      // The selected token's square box (token.css) is no ring.
      if (parseFloat(cs.borderTopLeftRadius) === 0 && pseudo === "::before") return;
      const what = [];
      if (cs.borderTopStyle !== "none" && px(cs.borderTopWidth) > 0) what.push(["border", px(cs.borderTopWidth) * scale]);
      if (cs.outlineStyle !== "none" && px(cs.outlineWidth) > 0) what.push(["outline", px(cs.outlineWidth) * scale]);
      if (cs.boxShadow && cs.boxShadow !== "none") {
        // The spread of the first shadow (the ring), in the element's px.
        const nums = cs.boxShadow.replace(/rgba?\([^)]*\)|oklch\([^)]*\)|color\([^)]*\)/g, "").match(/-?[\d.]+px/g) ?? [];
        what.push(["shadow", px(nums[3] ?? nums[2] ?? "0") * scale]);
      }
      for (const [kind, width] of what) out.push({ cls: `${el.className}${pseudo ?? ""}`, kind, width });
    };
    const all = [tok, ...tok.querySelectorAll("*")];
    let p = tok.parentElement;
    for (let i = 0; i < 4 && p; i++, p = p.parentElement) all.push(p);
    all.push(...document.querySelectorAll(".board-token-ring, .board-play-ring, .board-token-hud, .board-token-hud *"));
    for (const el of new Set(all)) {
      if (!(el instanceof HTMLElement)) continue;
      const r = el.getBoundingClientRect();
      // Screen pixels per layout pixel of this element (a transform or a zoom between).
      const scale = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1;
      for (const pseudo of [null, "::before", "::after"]) look(el, pseudo, r, scale);
    }
    return out;
  }, face);
}

async function open(app, page, grid) {
  await app.open("");
  await app.writeOutside("Ana.md", NOTE);
  const ana = { id: "ana", type: "file", file: "Ana.md", x: grid * 10, y: grid * 8, width: grid, height: grid, verso: { token: { size: 1, name: "Ana" } } };
  const bia = { id: "bia", type: "file", file: "Ana.md", x: grid * 13, y: grid * 8, width: grid, height: grid, verso: { token: { size: 1, name: "Bia" }, secret: true } };
  const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: grid * 24, height: grid * 18, verso: { scene: { version: 1, grid: GRID(grid) } } };
  await app.writeOutside("Pantano.canvas", JSON.stringify({ nodes: [group, ana, bia], edges: [] }, null, "\t"));
  await app.folderChanged(["Pantano.canvas", "Ana.md"], true);
  await app.quickOpen("Pantano");
  await app.boardReady();
  await app.settledView();
}

const one = (rings, what) => {
  expect(rings, `${what}: the token is drawn`).not.toBeNull();
  // Soft: every view is looked at and shot, before as after.
  expect.soft(rings.map((r) => `${r.cls} ${r.kind}`), `${what}: exactly one ring`).toHaveLength(1);
  if (rings.length > 0) expect.soft(rings[0].width, `${what}: the ring ${rings[0].width.toFixed(1)} px wide on the screen`).toBeGreaterThanOrEqual(2);
  if (rings.length > 0) expect.soft(rings[0].width, `${what}: the ring ${rings[0].width.toFixed(1)} px wide on the screen`).toBeLessThanOrEqual(5);
};

test.describe("one ring round a token", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  for (const grid of [10, 64]) {
    test(`grid ${grid}: selected, shown or hidden, on the board, one ring; the hidden face not dimmed`, async ({ app, page }, info) => {
      if (OUT) mkdirSync(OUT, { recursive: true });
      await open(app, page, grid);
      for (const id of ["ana", "bia"]) {
        for (const screen of [64, 208]) {
          const z = screen / (grid + 3);
          await page.evaluate(
            ([z, x, y, id]) => {
              const a = window.__VERSO_TEST__.board;
              const s = a.getAppState();
              a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: { [id]: true } } });
            },
            [z, grid * (id === "ana" ? 10.5 : 13.5), grid * 8.5, id],
          );
          await page.waitForTimeout(600);
          const face = `.board-card-slot[data-card="${id}"] [data-testid="board-token"]`;
          await expect(page.locator(face)).toBeVisible();
          one(await ringsRound(page, face), `board, grid ${grid}, ${id} selected at ${screen} px`);
          const pic = page.locator(`${face} :is(.board-token-picture, .board-token-initials)`).first();
          expect.soft(Number(await pic.evaluate((e) => getComputedStyle(e).opacity)), `board, ${id}: the face not dimmed`).toBe(1);
          if (OUT && screen === 208) {
            const b = await page.locator(face).boundingBox();
            await page.screenshot({ path: `${OUT}/ring-${PHASE}-${info.project.name}-board-grid${grid}-${id}.png`, clip: { x: b.x - 90, y: b.y - 70, width: b.width + 180, height: b.height + 140 } });
          }
        }
      }
      // Jogar's part (its token selected by its focus) went with Jogar
      // (ADR 0124 R7): the board's token is the one drawn for everyone.
    });
  }
});

// The maintainer's shot of 2026-11-19 (27.png): zoomed in on Ana on the
// board, a giant "A.." over her portrait and a giant "3/2" in a band of it.
// A token with a picture shows no text on its face (the initials are only
// for a token without one), and no plate under it: a token is pure at rest
// (the maintainer's decision of 2026-11-24). Its name, switched on, is
// written inside its square on a strip at its foot, 14 % of its side and
// never under 9 px on the screen, from 30 px of token (tokenName.ts); its
// hit points are in its HUD only. At 50, 300 and 1800 %, on a 10-unit and
// a 64-unit grid, on the board.
test.describe("the face carries no text; the name, switched on, inside it", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  for (const grid of [10, 64]) {
    test(`grid ${grid}: at 50, 300 and 1800 %, no text over the portrait, the name inside its square, scaled with it`, async ({ app, page }, info) => {
      if (OUT) mkdirSync(OUT, { recursive: true });
      await app.open("");
      // Ana's picture: a face of flat colours.
      await page.evaluate(async () => {
        const c = new OffscreenCanvas(256, 256);
        const g = c.getContext("2d");
        g.fillStyle = "#2b4a7a";
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = "#f1c9a5";
        g.beginPath();
        g.arc(128, 110, 60, 0, 7);
        g.fill();
        g.fillStyle = "#5a3a22";
        g.fillRect(70, 40, 116, 40);
        const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
        window.__harness.core.put("Ana token.png", bytes);
      });
      await app.writeOutside("Ana.md", NOTE);
      await app.writeOutside("Bia.md", NOTE.replaceAll("Ana", "Bia"));
      const ana = { id: "ana", type: "file", file: "Ana.md", x: grid * 10, y: grid * 8, width: grid, height: grid, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
      // Bia beside her, her name switched on.
      const bia = { id: "bia", type: "file", file: "Bia.md", x: grid * 11, y: grid * 8, width: grid, height: grid, verso: { token: { size: 1, name: "Bia", image: "Ana token.png", label: true } } };
      const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: grid * 24, height: grid * 18, verso: { scene: { version: 1, grid: GRID(grid) } } };
      await app.writeOutside("Pantano.canvas", JSON.stringify({ nodes: [group, ana, bia], edges: [] }, null, "\t"));
      await app.folderChanged(["Pantano.canvas", "Ana.md", "Bia.md", "Ana token.png"], true);
      await app.quickOpen("Pantano");
      await app.boardReady();
      await app.settledView();
      const face = page.locator('.board-card-slot[data-card="ana"] [data-testid="board-token"]');
      const biaSlot = page.locator('.board-card-slot[data-card="bia"]');
      const name = biaSlot.locator(".board-token-name");
      for (const z of [0.5, 3, 18]) {
        await page.evaluate(
          ([z, x, y]) => {
            const a = window.__VERSO_TEST__.board;
            const s = a.getAppState();
            a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: {} } });
          },
          [z, grid * 11, grid * 8.5 + 40 / z],
        );
        await page.waitForTimeout(700);
        const at = `board, grid ${grid}, ${z * 100} %`;
        await expect(face.locator(".board-token-picture")).toBeVisible();
        expect((await face.evaluate((e) => e.innerText)).trim(), `${at}: no text on the face`).toBe("");
        // No hit points anywhere at rest, no plate.
        await expect(page.getByText(/28\s*\/\s*28/), at).toHaveCount(0);
        await expect(page.locator("[data-token-plate], .board-play-plate"), at).toHaveCount(0);
        const side = grid * z;
        if (side >= 30) {
          await expect(name, `${at}: Bia's name`).toHaveText("Bia");
          const nb = await name.boundingBox();
          const sb = await biaSlot.boundingBox();
          const want = 1.3 * Math.max(9, 0.14 * side);
          expect(Math.abs(nb.height - want), `${at}: the strip ${nb.height.toFixed(1)} px tall, ${want.toFixed(1)} wanted`).toBeLessThanOrEqual(1.5);
          expect(nb.x >= sb.x - 0.5 && nb.y >= sb.y - 0.5 && nb.x + nb.width <= sb.x + sb.width + 0.5 && nb.y + nb.height <= sb.y + sb.height + 0.5, `${at}: the strip ${JSON.stringify(nb)} inside her square ${JSON.stringify(sb)}`).toBe(true);
        } else await expect(name, `${at}: a token ${side} px wide writes no name`).toHaveCount(0);
        if (OUT) {
          const b = await face.boundingBox();
          const w = Math.min(Math.max(b.width, 60) + 200, 900);
          const h = Math.min(Math.max(b.height, 60) + 160, 640);
          await page.screenshot({ path: `${OUT}/face-${info.project.name}-board-grid${grid}-${z * 100}.png`, clip: { x: Math.max(0, b.x + b.width / 2 - w / 2), y: Math.max(0, b.y + b.height / 2 - h / 2 + 30), width: w, height: h } });
        }
      }
    });
  }
});

// The gate of 2026-11-19 (B1): the ring was an inset shadow of the token
// itself, painted UNDER its picture: a token with a portrait showed no ring
// and no selection, and the gold rim one saw was the portrait's own. The
// suite read the computed shadow and passed. Then the maintainer's rule of
// the same day: a selected token is marked as Foundry marks a controlled
// one, a SQUARE box round its cell in the theme's accent (ADR 0109: "pode
// ser alguma cor padrão do tema"), the ring staying its thin neutral frame.
// Here the PAINTED pixels are read, on a token with a picture (a flat
// blue), on the board (selected by the board's state, then by a click in
// Tokens mode, ADR 0124 R2), at about 50, 300 and 1800 %, in two
// themes (the default palette light, Ardósia dark): just inside the rim
// the ring's neutral colour, selected or not, a few pixels further in the
// picture again (the ring about 2.5 px); at the cell's edge, beside a
// corner, the box in THAT theme's accent when selected, none when not, and
// a few pixels further in no accent (about 2.5 px, never scaled).
const BLUE = [43, 74, 122];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The painted colour at points of the page (a screenshot read back). */
async function painted(page, points) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return points.map(([x, y]) => Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3)));
    },
    { png, points },
  );
}

/** The theme's accent (`--seal`) as painted: resolved through a canvas. */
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

/** A theme: the palette (none: the default) and light or dark. */
const theme = (page, palette, dark) =>
  page.evaluate(
    ([palette, dark]) => {
      const r = document.documentElement;
      if (palette) r.dataset.palette = palette;
      else delete r.dataset.palette;
      r.dataset.theme = dark ? "dark" : "light";
    },
    [palette, dark],
  );

/** What is painted round the token whose face is `face`, its cell `cell`
 *  (page px): along the face's diagonal (down and right of its centre: no
 *  badge or button lies inside its box) 1.5 px inside the rim and
 *  5 px in; beside the cell's top left corner (a fifth down its left
 *  side, off the round face) across the box's width at the cell's edge,
 *  and 6 px in. */
async function look(page, face, cell, seal) {
  const b = await page.locator(face).boundingBox();
  const r = b.width / 2;
  const diag = (d) => [b.x + r + (r - d) * Math.SQRT1_2, b.y + r + (r - d) * Math.SQRT1_2];
  const y = cell.y + cell.h * 0.2;
  // The box read across its width at the cell's edge (0.3, 1.2 and 2.1 px
  // in; a pixel's rounding of the card's place at 1800 %): its colour the
  // one nearest the accent, by the caller.
  const [edge, deep, inside, ...across] = await painted(page, [diag(1.5), diag(5), [cell.x + 6, y], [cell.x + 0.3, y], [cell.x + 1.2, y], [cell.x + 2.1, y]]);
  const box = across.reduce((a, b) => (dist(b, seal) < dist(a, seal) ? b : a));
  // How far the ring's sample lies from the cell's edge: on a token a few
  // pixels wide the box round the cell reaches the ring there.
  const [ex, ey] = diag(1.5);
  const clear = Math.min(ex - cell.x, ey - cell.y, cell.x + cell.w - ex, cell.y + cell.h - ey);
  return { edge, deep, box, inside, side: b.width, clear };
}

const marked = async (page, face, cell, selected, seal, where) => {
  const { edge, deep, box, inside, side, clear } = await look(page, face, cell, seal);
  const at = `${where}, ${selected ? "selected" : "not selected"}, the token ${side.toFixed(0)} px`;
  expect.soft(dist(deep, BLUE), `${at}: inside the ring the picture (${deep})`).toBeLessThan(40);
  expect.soft(dist(edge, BLUE), `${at}: the ring painted over the picture (${edge})`).toBeGreaterThan(60);
  if (!selected || clear > 4) expect.soft(dist(edge, seal), `${at}: the ring neutral, not the accent (${edge})`).toBeGreaterThan(60);
  if (selected) expect.soft(dist(box, seal), `${at}: the square box in the theme's accent ${seal} (${box})`).toBeLessThan(60);
  else expect.soft(dist(box, seal), `${at}: no box (${box})`).toBeGreaterThan(60);
  expect.soft(dist(inside, seal), `${at}: the box no wider than a few px (${inside})`).toBeGreaterThan(60);
};

test.describe("a token's ring over its picture, and its square box when selected, in the theme's accent", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  test("on the board, at 50, 300 and 1800 %, selected and not, light and dark; selected by a click in Tokens mode too", async ({ app, page }, info) => {
    if (OUT) mkdirSync(OUT, { recursive: true });
    const grid = 32;
    await app.open("");
    await page.evaluate(async (rgb) => {
      const c = new OffscreenCanvas(128, 128);
      const g = c.getContext("2d");
      g.fillStyle = `rgb(${rgb.join(",")})`;
      g.fillRect(0, 0, 128, 128);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      window.__harness.core.put("Ana token.png", bytes);
    }, BLUE);
    await app.writeOutside("Ana.md", NOTE);
    const ana = { id: "ana", type: "file", file: "Ana.md", x: grid * 12, y: grid * 9, width: grid, height: grid, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
    const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: grid * 24, height: grid * 18, verso: { scene: { version: 1, grid: GRID(grid) } } };
    await app.writeOutside("Pantano.canvas", JSON.stringify({ nodes: [group, ana], edges: [] }, null, "\t"));
    await app.folderChanged(["Pantano.canvas", "Ana.md", "Ana token.png"], true);
    await app.quickOpen("Pantano");
    await app.boardReady();
    await app.settledView();
    const face = '.board-card-slot[data-card="ana"] [data-testid="board-token"]';
    /** The token's cell on the page, from the board's element. */
    const cellOnBoard = () =>
      page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const e = a.getSceneElements().find((x) => x.id === "ana");
        const z = s.zoom.value;
        return { x: (e.x + s.scrollX) * z + s.offsetLeft, y: (e.y + s.scrollY) * z + s.offsetTop, w: e.width * z, h: e.height * z };
      });
    const themes = [
      ["", false, "light"],
      ["slate", true, "slate-dark"],
    ];
    const seals = [];
    for (const [palette, dark, name] of themes) {
      await theme(page, palette, dark);
      await page.waitForTimeout(200);
      const seal = await accent(page);
      seals.push(seal);
      expect(dist(seal, BLUE), `${name}: the accent is told apart from the picture`).toBeGreaterThan(60);
      for (const z of [0.5, 3, 18]) {
        for (const selected of [false, true]) {
          await page.evaluate(
            ([z, x, y, selected]) => {
              const a = window.__VERSO_TEST__.board;
              const s = a.getAppState();
              // The token in the middle, its cell on whole pixels: the points read
              // are a pixel or two apart on a token of 16 px.
              const whole = (room, off, v) => (Math.round(off + room / 2 - 16 * z) - off) / z - (v - 16);
              a.updateScene({ appState: { zoom: { value: z }, scrollX: whole(s.width, s.offsetLeft, x), scrollY: whole(s.height, s.offsetTop, y), selectedElementIds: selected ? { ana: true } : {} } });
            },
            [z, grid * 12.5, grid * 9.5, selected],
          );
          await page.waitForTimeout(700);
          await expect(page.locator(`${face} .board-token-picture`)).toBeVisible();
          await marked(page, face, await cellOnBoard(), selected, seal, `${name}, board at ${z * 100} %`);
          if (OUT) {
            const b = await page.locator(face).boundingBox();
            const w = Math.min(b.width + 120, 600);
            await page.screenshot({ path: `${OUT}/box-${info.project.name}-${name}-board-${z * 100}-${selected ? "sel" : "unsel"}.png`, clip: { x: Math.max(0, b.x - 60), y: Math.max(0, b.y - 60), width: w, height: w } });
          }
        }
      }
      // On the board, a selected token has no second box (Excalidraw's own, hidden).
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector(".excalidraw")).getPropertyValue("--color-selection").trim())).toBe("transparent");
    }
    expect(dist(seals[0], seals[1]), `the two themes' accents differ (${seals[0]} / ${seals[1]})`).toBeGreaterThan(60);
    // Selected as a person selects it in Tokens mode (Jogar's twin, which
    // went with ADR 0124 R7): a click on it, then Esc lets it go.
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    for (const [palette, dark, name] of themes) {
      await theme(page, palette, dark);
      await page.waitForTimeout(200);
      const seal = await accent(page);
      for (const z of [0.5, 3, 18]) {
        await page.evaluate(
          ([z, x, y]) => {
            const a = window.__VERSO_TEST__.board;
            const s = a.getAppState();
            // The token in the middle, its cell on whole pixels: the points read
            // are a pixel or two apart on a token of 16 px.
            const whole = (room, off, v) => (Math.round(off + room / 2 - 16 * z) - off) / z - (v - 16);
            a.updateScene({ appState: { zoom: { value: z }, scrollX: whole(s.width, s.offsetLeft, x), scrollY: whole(s.height, s.offsetTop, y), selectedElementIds: {} } });
          },
          [z, grid * 12.5, grid * 9.5],
        );
        await page.waitForTimeout(500);
        const c = await app.centerOf("ana");
        await page.mouse.click(c.x, c.y);
        await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().selectedElementIds.ana === true)).toBe(true);
        await page.waitForTimeout(500);
        await marked(page, face, await cellOnBoard(), true, seal, `${name}, Tokens mode at ${z * 100} %, clicked`);
        await page.getByTestId("board-tokens-mode").focus();
        await page.keyboard.press("Escape");
        await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().selectedElementIds.ana === true)).toBe(false);
        await page.waitForTimeout(500);
        await marked(page, face, await cellOnBoard(), false, seal, `${name}, Tokens mode at ${z * 100} %, let go`);
      }
    }
  });
});
