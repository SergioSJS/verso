// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's auras (ADR 0121 item 3's answer 8, built 2026-11-21), in the
// browser harness:
//
// - an aura in the board's file is drawn round its token, its radius in
//   cells from the token's edge, under the token (before it on the cards'
//   plane) and over the scene's map, and moves with it;
// - the game master's ⋯ → *Auras*: a dialog of up to two, each a radius
//   (said in the scene's units), one of five colours (a radio group) and who
//   sees it; *Aplicar* writes them with the token on the board (its
//   `verso.token.auras`, not the note), and the disc follows;
// - light: 50 tokens with two auras each, the map panned for a second — the
//   frames' time is logged and bounded.
//
// What a player is served of each aura the server judges
// (`tests_board_auras.rs`, `e2e-server` not needed: no window decides it).

import { test, expect } from "./fixtures.mjs";
import { GRID, boardOf, furnish, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const withAuras = (auras, extra = []) => {
  const b = boardOf();
  const t = b.nodes.find((n) => n.id === "t1");
  t.verso.token.auras = auras;
  b.nodes.push(...extra);
  return b;
};
const discs = (page) => page.locator(".board-token-aura");

test("an aura is drawn round its token, under it, and moves with it", async ({ app, page }, info) => {
  await furnish(app, { board: withAuras([{ radius: 2, color: "#1971c2", seen: "all" }]) });
  await expect(discs(page)).toHaveCount(1);
  const v = await app.view();
  const token = await page.locator('.board-card-slot[data-card="t1"]').boundingBox();
  const disc = await discs(page).first().boundingBox();
  // 2 cells from the edge of a 1-cell token: 5 cells across.
  expect(Math.abs(disc.width - 5 * 70 * v.zoom)).toBeLessThan(2);
  expect(Math.abs(disc.x + disc.width / 2 - (token.x + token.width / 2))).toBeLessThan(2);
  expect(Math.abs(disc.y + disc.height / 2 - (token.y + token.height / 2))).toBeLessThan(2);
  // Under the token, over the map: before the token's slot, after the map's.
  const order = await page.evaluate(() => {
    const plane = document.querySelector(".board-cards:not(.board-token-marks) .board-cards-plane");
    const kids = Array.from(plane.children);
    return { aura: kids.findIndex((k) => k.classList.contains("board-token-aura")), token: kids.findIndex((k) => k.getAttribute("data-card") === "t1"), map: kids.findIndex((k) => k.getAttribute("data-card") === "mapa") };
  });
  expect(order.aura).toBeGreaterThan(order.map);
  expect(order.aura).toBeLessThan(order.token);
  expect(await discs(page).first().evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgba(25, 113, 194, 0.16)");
  await shoot(page, info, "auras-01-drawn");
  // The token moved: the disc with it.
  await app.pickToken("t1");
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await discs(page).first().boundingBox()).x).toBeGreaterThan(disc.x + 30 * v.zoom);
});

test("the game master's Auras: up to two, radius, colour and who sees it, written with the token", async ({ app, page }) => {
  await furnish(app);
  await app.hud("t1");
  await page.getByTestId("board-token-panel-menu").click();
  await page.getByTestId("board-token-panel-auras").click();
  const dialog = page.getByTestId("board-aura-dialog");
  await expect(dialog).toBeVisible();
  // The game master names the token by its note's name.
  await expect(dialog).toHaveAttribute("aria-label", "Auras de Heroina");
  await page.getByTestId("board-aura-add").click();
  // A radius that does not read is said and keeps Aplicar off (Fable 2026-11-21 board-ui M8).
  await page.getByTestId("board-aura-radius-0").fill("abc");
  await expect(page.getByTestId("board-aura-radius-0")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByTestId("board-aura-radius-bad-0")).toBeVisible();
  await expect(page.getByTestId("board-aura-apply")).toBeDisabled();
  await page.getByTestId("board-aura-radius-0").fill("2");
  // Said in the scene's units: 2 cells of 1.5 m.
  await expect(dialog).toContainText(`= 3 ${GRID.unit}`);
  await page.getByTestId("board-aura-color-0-1").click();
  await expect(page.getByTestId("board-aura-color-0-1")).toHaveAttribute("aria-checked", "true");
  // The colours are one radio group: the arrows choose.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("board-aura-color-0-2")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("board-aura-color-0-2")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("board-aura-color-0-1")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("board-aura-seen-0").selectOption("owner");
  await page.getByTestId("board-aura-add").click();
  await page.getByTestId("board-aura-seen-1").selectOption("gm");
  // Two at most.
  await expect(page.getByTestId("board-aura-add")).toHaveCount(0);
  await page.getByTestId("board-aura-apply").click();
  await expect(dialog).toHaveCount(0);
  await expect(discs(page)).toHaveCount(2);
  const written = await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1").customData.canvas.verso.token.auras);
  expect(written).toEqual([
    { radius: 2, color: "#1971c2", seen: "owner" },
    { radius: 1, color: "#1971c2", seen: "gm" },
  ]);
  // Taken off: none drawn, the key gone.
  await app.hud("t1");
  await page.getByTestId("board-token-panel-menu").click();
  await page.getByTestId("board-token-panel-auras").click();
  await page.getByTestId("board-aura-remove-1").click();
  await page.getByTestId("board-aura-remove-0").click();
  await page.getByTestId("board-aura-apply").click();
  await expect(discs(page)).toHaveCount(0);
  const after = await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1").customData.canvas.verso.token);
  expect("auras" in after).toBe(false);
  // The note is not touched.
  expect(await app.file("Mundo/Heroina.md")).not.toContain("aura");
});

test("50 tokens with two auras each: a pan stays light", async ({ app, page }, info) => {
  const many = Array.from({ length: 49 }, (_, i) => ({ id: `m${i}`, type: "file", file: "Mundo/Heroina.md", x: 70 * (1 + (i % 15)), y: 70 * (5 + Math.floor(i / 15)), width: 70, height: 70, verso: { token: { size: 1, name: `T${i}`, auras: [{ radius: 1, color: "#2f9e44", seen: "all" }, { radius: 3, color: "#e8590c", seen: "gm" }] } } }));
  await furnish(app, { board: withAuras([{ radius: 1, color: "#2f9e44", seen: "all" }, { radius: 3, color: "#e8590c", seen: "gm" }], many) });
  await expect(discs(page)).toHaveCount(100);
  const floor = await app.toPage(12 * 70 + 35, 12 * 70 + 35);
  await page.mouse.move(floor.x, floor.y);
  await page.mouse.down();
  const frames = page.evaluate(
    () =>
      new Promise((done) => {
        const out = [];
        let last = performance.now();
        const tick = (t) => {
          out.push(t - last);
          last = t;
          if (out.length < 60) requestAnimationFrame(tick);
          else done(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  for (let i = 0; i < 30; i++) await page.mouse.move(floor.x - i * 8, floor.y - i * 4);
  await page.mouse.up();
  const times = (await frames).slice(1).sort((x, y) => x - y);
  const p95 = times[Math.floor(times.length * 0.95)];
  const median = times[Math.floor(times.length / 2)];
  console.log(`# ${info.project.name}: 50 tokens, 100 auras, a pan: median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms a frame`);
  // Every frame of the pan within one refresh, as a rule: the median.
  expect(median, "the pan's usual frame").toBeLessThan(20);
  // Its worst frames: Chromium's, whose compositor moves the plane off the
  // page's thread. WebKit's software painting in the Docker image gives the
  // run's own load to a few frames (alone, one worker: p95 21–27 ms in 5 of
  // 5; beside two other workers: 91–144 ms in 4 runs of 6, its median 16 ms
  // in all), which is not the auras' cost.
  if (info.project.name.includes("chromium")) expect(p95, "the pan's worst frames").toBeLessThan(50);
});
