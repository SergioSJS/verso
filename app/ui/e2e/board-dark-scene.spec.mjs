// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a dark scene looks like to a player (the VTT review of 2026-12-22):
// - what she explored is read as a map: clearly lighter than the fog round
//   it, darker than what she sees now;
// - no dark band between what she sees in the dark and a torch's circle;
// - a torch's bright middle falls into its dim with no step;
// - squares newly seen are the fog's dark until their tiles come, never the
//   board's paper.
// The same picture is taken at 60, 100 and 200 % into SHOTS, when set.

import { test, expect } from "./fixtures.mjs";
import { HERO, MAP, STEP, TORCH, brightness, coverTiles, darkScene, furnish, hisScene, look, openDark, putFloor, serveTiles, served } from "./dark-scene-kit.mjs";

const SHOTS = process.env.SHOTS;
const at = (q, r) => [q * STEP, r * STEP];

for (const theme of ["light", "dark"])
  test(`a dark scene: explored read as a map, her darkvision up to the torch's circle, ${theme}`, async ({ app, page }, info) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await furnish(app, "player");
    await serveTiles(page);
    const s = served();
    await coverTiles(page, s.raw.covered);
    await openDark(app, [darkScene(s), HERO]);
    await expect(page.getByTestId("board-fog-map")).toHaveAttribute("data-tiles", /^[1-9]/);
    if (SHOTS)
      for (const z of [0.6, 1, 2]) {
        await look(page, z, ...at(z === 2 ? 72 : 100, 72));
        await page.screenshot({ path: `${SHOTS}/${process.env.TAG ?? "now"}-dark-${info.project.name}-${theme}-${z * 100}.png` });
      }
    // The hall she remembers, the fog under it, her darkvision's floor, and
    // the floor just outside the torch's circle, to its left and by the wall.
    await look(page, 0.6, ...at(100, 75));
    const [memory, fog, seen, left, byWall, lit] = await brightness(page, [at(154, 72), at(150, 125), at(18, 80), at(TORCH.x - TORCH.dim - 2, 80), at(65.5, 59), at(TORCH.x, 84)], 24);
    console.log(`player: seen ${seen.toFixed(0)}, remembered ${memory.toFixed(0)}, fog ${fog.toFixed(0)}, left ${left.toFixed(0)}, by the wall ${byWall.toFixed(0)}, lit ${lit.toFixed(0)}`);
    expect(memory, `the hall remembered (${memory}) against the fog round it (${fog})`).toBeGreaterThan(fog + 15);
    expect(seen, `her darkvision (${seen}) against the hall remembered (${memory})`).toBeGreaterThan(memory + 8);
    expect(lit).toBeGreaterThan(seen + 30);
    // No dark band along the torch's circle: the floor there as the rest of
    // what she sees in the dark.
    for (const [where, b] of [["left of the torch", left], ["by the wall", byWall]]) expect(b, `${where} (${b}) against her darkvision (${seen})`).toBeGreaterThan(seen * 0.8);
  });

test("a torch's bright middle falls into its dim with no step", async ({ app, page }) => {
  await furnish(app, "player");
  await serveTiles(page);
  await openDark(app, [darkScene(served()), HERO]);
  await look(page, 1, TORCH.x * STEP, TORCH.y * STEP);
  // The light's own canvas along a line out of the torch, a pixel at a time.
  const row = await page.evaluate(([x, y, r]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-light"]');
    const k = (c.width / c.getBoundingClientRect().width) * s.zoom.value;
    const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * k), Math.round((y + s.scrollY) * k), Math.round(r * k), 1).data;
    return Array.from({ length: d.length / 4 }, (_, i) => d[i * 4 + 3]);
  }, [TORCH.x * STEP, TORCH.y * STEP + 40, (TORCH.dim - 4) * STEP]);
  const steps = row.slice(1).map((a, i) => Math.abs(a - row[i]));
  expect(Math.max(...steps), `the largest step between two pixels, of ${row.length}`).toBeLessThanOrEqual(6);
});

test("squares seen only now are the fog's dark until their tiles come, never the board's paper", async ({ app, page }) => {
  await furnish(app, "player");
  await serveTiles(page, { hold: true });
  // First only what the torch lights, then her darkvision's floor too.
  const [a, b] = [served({ darkvision: false }), served()];
  await coverTiles(page, a.raw.covered);
  await openDark(app, [darkScene(a), HERO]);
  await look(page, 0.6, ...at(100, 75));
  await page.evaluate(() => window.__tiles.go());
  await expect.poll(async () => (await brightness(page, [at(TORCH.x, 84)], 12))[0], { timeout: 8000 }).toBeGreaterThan(110);
  await page.evaluate(() => (window.__tiles.open = false));
  const asked = await page.evaluate(() => window.__tiles.asked);
  await coverTiles(page, b.raw.covered);
  await app.writeOutside("Mundo/Cena.canvas", JSON.stringify({ nodes: [darkScene(b), HERO], edges: [] }, null, "\t"));
  await app.folderChanged(["Mundo/Cena.canvas"], true);
  await expect.poll(() => page.evaluate(() => window.__tiles.asked), { timeout: 8000 }).toBeGreaterThan(asked);
  await page.waitForTimeout(500);
  const [fog] = await brightness(page, [at(150, 125)], 12);
  const [dark, still] = await brightness(page, [at(20, 80), at(TORCH.x, 84)], 12);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${process.env.TAG ?? "now"}-tiles-waited.png` });
  expect(dark, `the floor seen only now (${dark}) against the fog (${fog})`).toBeLessThan(fog + 12);
  expect(still, "what was drawn stays").toBeGreaterThan(110);
  // The tiles come: the floor is there.
  await page.evaluate(() => window.__tiles.go());
  await expect.poll(async () => (await brightness(page, [at(20, 80)], 12))[0], { timeout: 8000 }).toBeGreaterThan(dark + 20);
});

// The same three tones for who looks through a token in fog mode: the game
// master at a table, and solo play. His own darkness is lighter than a
// player's, so what is remembered is lifted to the same map.
for (const who of ["owner", "solo"])
  test(`fog mode with a token picked: what it explored is read as its player reads it (${who})`, async ({ app, page }, info) => {
    await furnish(app, who);
    await page.evaluate(() => (window.__harness.sight.reach = 260));
    await putFloor(page, MAP.file);
    const bia = (q) => ({ ...HERO, x: q * STEP - 32, verso: { token: { size: 1, name: "Bia", party: true, vision: { darkvision: 6 } } } });
    // Alone, she stood at (112, 76) first: what she saw there is remembered.
    await openDark(app, [hisScene(), MAP, bia(who === "solo" ? 112 : 52)]);
    await look(page, 0.6, ...at(100, 75));
    await page.getByTestId("board-scene-bar-fog-mode").click();
    if (who === "solo") {
      await expect.poll(() => page.evaluate(() => window.__harness.solo.calls.some(([c, a]) => c === "board_solo_sight" && a.explore === true)), { timeout: 8000 }).toBe(true);
      await page.waitForTimeout(500);
      await app.writeOutside("Mundo/Cena.canvas", JSON.stringify({ nodes: [hisScene(), MAP, bia(52)], edges: [] }, null, "\t"));
      await app.folderChanged(["Mundo/Cena.canvas"], true);
      await page.waitForTimeout(700);
    }
    await app.select("t1");
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
    await page.waitForTimeout(700);
    // Her token at (52, 76), what she sees about it, and what she explored.
    const [seen, memory, fog] = await brightness(page, [at(52, 84), at(112, 84), at(170, 84)], 24);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${process.env.TAG ?? "now"}-gm-${who}-${info.project.name}.png` });
    console.log(`${who}: seen ${seen.toFixed(0)}, remembered ${memory.toFixed(0)}, fog ${fog.toFixed(0)}`);
    expect(memory).toBeGreaterThan(fog + 15);
    expect(seen).toBeGreaterThan(memory + 8);
  });
