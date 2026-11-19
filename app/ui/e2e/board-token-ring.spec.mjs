// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// ONE ring round a token (the maintainer's shots of 2026-11-19: a white
// line, an amber one, a thick dashed one and the HUD's round one portrait,
// "Quem pensou que isso seria uma boa ideia?"). On the board and in Jogar,
// on a 10-unit grid and a 64-unit one: a selected token — shown, or
// hidden from the players — has exactly one element drawing a ring round
// it, its own frame, 2 to 5 px wide on the screen at any zoom; hidden, its
// face is not dimmed (the eye-slash badge says it); the plate is the name
// and the bar. Shots, before and after, in both engines, to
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
      if (cs.display === "none" || cs.visibility !== "visible" || Number(cs.opacity) === 0) return;
      const near = Math.abs(r.left + r.width / 2 - cx) < t.width * 0.2 && Math.abs(r.top + r.height / 2 - cy) < t.height * 0.2;
      const sized = r.width > t.width * 0.8 && r.width < t.width * 1.8;
      if (!near || !sized) return;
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
    test(`grid ${grid}: selected, shown or hidden, on the board and in Jogar, one ring; the hidden face not dimmed; the plate the name and the bar`, async ({ app, page }, info) => {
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
      // Jogar: Ana selected by a click on her.
      await page.getByTestId("board-scene-bar-play").click();
      await expect(page.getByTestId("board-play")).toBeVisible();
      for (const id of ["ana", "bia"]) {
        const tok = page.locator(`[data-testid="board-play-token"][data-token="${id}"]`);
        await expect(tok).toBeVisible();
        await tok.focus();
        await page.waitForTimeout(400);
        await expect(tok).toHaveAttribute("aria-pressed", "true");
        const face = `[data-testid="board-play-token"][data-token="${id}"] [data-testid="board-token"]`;
        one(await ringsRound(page, face), `Jogar, grid ${grid}, ${id} selected`);
        expect.soft(Number(await tok.evaluate((e) => getComputedStyle(e).opacity)), `Jogar, ${id}: not dimmed`).toBe(1);
        const plate = page.locator(`[data-testid="board-play-plate"][data-token-plate="${id}"]`);
        if ((await plate.count()) > 0) {
          expect.soft(await plate.locator("em").count(), `Jogar, ${id}: the plate the name and the bar`).toBe(0);
          await expect.soft(plate).not.toContainText("névoa");
        }
        if (OUT) {
          const b = await tok.boundingBox();
          await page.screenshot({ path: `${OUT}/ring-${PHASE}-${info.project.name}-jogar-grid${grid}-${id}.png`, clip: { x: Math.max(0, b.x - 90), y: Math.max(0, b.y - 70), width: b.width + 180, height: b.height + 160 } });
        }
      }
    });
  }
});

// The maintainer's shot of 2026-11-19 (27.png): zoomed in on Ana on the
// board, a giant "A.." over her portrait and a giant "3/2" in a band of it.
// A token with a picture shows no text on its face (the initials are only
// for a token without one); its name and HP are on the plate under it at
// one size on the screen (11 px), at 50, 300 and 1800 %, on a 10-unit and
// a 64-unit grid, on the board and in Jogar.
test.describe("the face carries no text; the plate is the name and the bar", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  for (const grid of [10, 64]) {
    test(`grid ${grid}: at 50, 300 and 1800 %, no text over the portrait, the plate at one size`, async ({ app, page }, info) => {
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
      const ana = { id: "ana", type: "file", file: "Ana.md", x: grid * 10, y: grid * 8, width: grid, height: grid, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
      const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: grid * 24, height: grid * 18, verso: { scene: { version: 1, grid: GRID(grid) } } };
      await app.writeOutside("Pantano.canvas", JSON.stringify({ nodes: [group, ana], edges: [] }, null, "\t"));
      await app.folderChanged(["Pantano.canvas", "Ana.md", "Ana token.png"], true);
      await app.quickOpen("Pantano");
      await app.boardReady();
      await app.settledView();
      const face = page.locator('.board-card-slot[data-card="ana"] [data-testid="board-token"]');
      const plate = page.locator('[data-testid="board-token-plate"][data-token-plate="ana"]');
      for (const z of [0.5, 3, 18]) {
        await page.evaluate(
          ([z, x, y]) => {
            const a = window.__VERSO_TEST__.board;
            const s = a.getAppState();
            a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: {} } });
          },
          [z, grid * 10.5, grid * 8.5 + 40 / z],
        );
        await page.waitForTimeout(700);
        const at = `board, grid ${grid}, ${z * 100} %`;
        await expect(face.locator(".board-token-picture")).toBeVisible();
        expect((await face.evaluate((e) => e.innerText)).trim(), `${at}: no text on the face`).toBe("");
        const t = await face.boundingBox();
        // Jogar's thresholds (playHit.ts): a plate from 20 px of the token's own side, its bar from 34.
        if (grid * z >= 20) {
          await expect(plate, `${at}: the plate`).toBeVisible();
          const name = plate.locator(".board-play-plate-name");
          await expect(name).toHaveText("Ana");
          const nb = await name.boundingBox();
          expect(nb.height, `${at}: the name ${nb.height.toFixed(1)} px tall on the screen`).toBeGreaterThanOrEqual(12);
          expect(nb.height, `${at}: the name ${nb.height.toFixed(1)} px tall on the screen`).toBeLessThanOrEqual(20);
          const pb = await plate.boundingBox();
          expect(pb.y, `${at}: the plate under the token`).toBeGreaterThanOrEqual(t.y + t.height - 1);
          if (grid * z >= 34) {
            const bar = plate.getByTestId("board-token-plate-bar");
            await expect(bar).toContainText("28/28");
            const bb = await bar.boundingBox();
            expect(bb.height, `${at}: the bar ${bb.height.toFixed(1)} px on the screen`).toBeLessThanOrEqual(16);
          }
        }
        if (OUT) {
          const b = await face.boundingBox();
          const w = Math.min(Math.max(b.width, 60) + 200, 900);
          const h = Math.min(Math.max(b.height, 60) + 160, 640);
          await page.screenshot({ path: `${OUT}/face-${info.project.name}-board-grid${grid}-${z * 100}.png`, clip: { x: Math.max(0, b.x + b.width / 2 - w / 2), y: Math.max(0, b.y + b.height / 2 - h / 2 + 30), width: w, height: h } });
        }
      }
      // Jogar: the face carries no text either; the plate is Jogar's.
      await page.getByTestId("board-scene-bar-play").click();
      const pt = page.locator('[data-testid="board-play-token"][data-token="ana"]');
      await expect(pt).toBeVisible();
      expect((await pt.locator('[data-testid="board-token"]').evaluate((e) => e.innerText)).trim(), `Jogar, grid ${grid}: no text on the face`).toBe("");
      if (OUT) {
        const b = await pt.boundingBox();
        await page.screenshot({ path: `${OUT}/face-${info.project.name}-jogar-grid${grid}.png`, clip: { x: Math.max(0, b.x - 120), y: Math.max(0, b.y - 80), width: b.width + 240, height: b.height + 180 } });
      }
    });
  }
});

// The gate of 2026-11-19 (B1): the ring was an inset shadow of the token
// itself, painted UNDER its picture: a selected token with a portrait
// looked like an unselected one, and the gold rim one saw was the
// portrait's own. The suite read the computed shadow and passed. Here the
// PAINTED pixels are read, on the rim of a token with a picture (a flat
// blue), on the board and in Jogar, at about 50, 300 and 1800 %: just
// inside the rim the ring's colour (the accent when selected), and a few
// pixels further in the picture again (the ring about 2.5 px, selected
// about 4, never scaled with the map).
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

/** The accent (`--seal`) as painted: resolved through a canvas. */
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

/** The token's rim, read along its diagonal (down and to the right of its
 *  centre: no plate, badge or button of the HUD lies inside its box): the
 *  colour 1.5 px inside the rim and `inner` px inside. */
async function rim(page, face, inner) {
  const b = await page.locator(face).boundingBox();
  const r = b.width / 2;
  const at = (d) => [b.x + r + (r - d) * Math.SQRT1_2, b.y + r + (r - d) * Math.SQRT1_2];
  const [edge, deep] = await painted(page, [at(1.5), at(inner)]);
  return { edge, deep, side: b.width };
}

const ringPainted = async (page, face, selected, seal, where) => {
  const { edge, deep, side } = await rim(page, face, selected ? 6.5 : 5);
  const at = `${where}, ${selected ? "selected" : "not selected"}, the token ${side.toFixed(0)} px`;
  expect.soft(dist(deep, BLUE), `${at}: inside the ring the picture (${deep})`).toBeLessThan(40);
  if (selected) expect.soft(dist(edge, seal), `${at}: the rim painted in the accent ${seal} (${edge})`).toBeLessThan(60);
  else {
    expect.soft(dist(edge, BLUE), `${at}: the rim painted over the picture (${edge})`).toBeGreaterThan(60);
    expect.soft(dist(edge, seal), `${at}: the rim not in the accent (${edge})`).toBeGreaterThan(60);
  }
};

test.describe("the ring is painted over the token's picture", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  test("on the board and in Jogar, at 50, 300 and 1800 %, selected and not", async ({ app, page }, info) => {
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
    const seal = await accent(page);
    expect(dist(seal, BLUE), "the accent is told apart from the picture").toBeGreaterThan(100);
    const face = '.board-card-slot[data-card="ana"] [data-testid="board-token"]';
    for (const z of [0.5, 3, 18]) {
      for (const selected of [false, true]) {
        await page.evaluate(
          ([z, x, y, selected]) => {
            const a = window.__VERSO_TEST__.board;
            const s = a.getAppState();
            a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: selected ? { ana: true } : {} } });
          },
          [z, grid * 12.5, grid * 9.5, selected],
        );
        await page.waitForTimeout(700);
        await expect(page.locator(`${face} .board-token-picture`)).toBeVisible();
        await ringPainted(page, face, selected, seal, `board at ${z * 100} %`);
        if (OUT) {
          const b = await page.locator(face).boundingBox();
          const w = Math.min(b.width + 120, 600);
          await page.screenshot({ path: `${OUT}/rim-${PHASE}-${info.project.name}-board-${z * 100}-${selected ? "sel" : "unsel"}.png`, clip: { x: Math.max(0, b.x + b.width - w + 60), y: Math.max(0, b.y + b.height - w + 60), width: w, height: w } });
        }
      }
    }
    // Jogar: opened, then zoomed about the token by Ctrl and the wheel (a pinch) to each zoom.
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
    await page.getByTestId("board-scene-bar-play").click();
    const stage = page.getByTestId("board-play-stage");
    await expect(stage).toBeVisible();
    const tok = page.locator('[data-testid="board-play-token"][data-token="ana"]');
    await expect(tok).toBeVisible();
    const pface = '[data-testid="board-play-token"][data-token="ana"] [data-testid="board-token"]';
    const zoomTo = async (target) => {
      for (let i = 0; i < 80; i++) {
        const z = Number(await stage.getAttribute("data-zoom"));
        if (Math.abs(Math.log(z / target)) < 0.06) return z;
        const b = await tok.boundingBox();
        await page.evaluate(
          ([x, y, dy]) => {
            const el = document.querySelector('[data-testid="board-play-stage"]');
            el.dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, deltaY: dy, deltaMode: 0, ctrlKey: true, bubbles: true, cancelable: true }));
          },
          [b.x + b.width / 2, b.y + b.height / 2, Math.max(-10, Math.min(10, -Math.log(target / z) * 100))],
        );
        await page.waitForTimeout(30);
      }
      return Number(await stage.getAttribute("data-zoom"));
    };
    for (const target of [0.5, 3, 18]) {
      const z = await zoomTo(target);
      expect(Math.abs(Math.log(z / target)), `Jogar reaches ${target * 100} % (at ${(z * 100).toFixed(0)} %)`).toBeLessThan(0.06);
      for (const selected of [false, true]) {
        if (selected) await tok.focus();
        else if ((await tok.getAttribute("aria-pressed")) === "true") await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
        await expect(tok).toHaveAttribute("aria-pressed", selected ? "true" : "false");
        await ringPainted(page, pface, selected, seal, `Jogar at ${target * 100} %`);
        if (OUT) {
          const b = await page.locator(pface).boundingBox();
          const w = Math.min(b.width + 120, 600);
          await page.screenshot({ path: `${OUT}/rim-${PHASE}-${info.project.name}-jogar-${target * 100}-${selected ? "sel" : "unsel"}.png`, clip: { x: Math.max(0, b.x + b.width - w + 60), y: Math.max(0, b.y + b.height - w + 60), width: w, height: w } });
        }
      }
    }
  });
});
