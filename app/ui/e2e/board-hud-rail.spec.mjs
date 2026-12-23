// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A game master's play test on an iPad (2026-12-23): the token stood near
// the right of the map, its ⋯ menu opened under the modes' rail, and the
// lights' reach (6 / 12 m) was behind it. The rail and a mode's tools are
// where the pane ends for the token's buttons, its pill and its menus
// (panelPlace.ts `rightEnd`).

import { expect, test } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";

/** The parts of the HUD that meet the columns at the right, by name. */
const behind = (page) =>
  page.evaluate(() => {
    const sides = [...document.querySelectorAll(".board-rail:not(.is-phone), .board-sub:not(.is-flat)")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    const parts = [...document.querySelectorAll(".board-token-hud .board-token-hud-btn, .board-token-hud [data-hud='pill'], .board-token-hud-menu")];
    return parts.filter((e) => {
      const p = e.getBoundingClientRect();
      return p.width > 0 && sides.some((s) => p.left < s.right - 0.5 && p.right > s.left + 0.5 && p.top < s.bottom - 0.5 && p.bottom > s.top + 0.5);
    }).map((e) => e.className);
  });

test("a token near the rail: its buttons and its menus open clear of the rail @layout", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "a phone's rail is at the foot");
  await furnish(app, {});
  await app.railMode("tokens");
  await app.hud("t1");
  const rail = await page.getByTestId("board-rail").boundingBox();
  const hud = page.getByTestId("board-token-panel");
  for (const away of [330, 250, 170, 110]) {
    // The token's middle `away` px left of the rail, at the rail's middle.
    await page.evaluate(
      ([x, y]) => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { zoom: { value: 1 }, scrollX: x - s.offsetLeft - 315, scrollY: y - s.offsetTop - 315 } });
      },
      [rail.x - away, rail.y + rail.height / 2],
    );
    await expect(hud).toHaveAttribute("data-mode", "ring");
    await page.waitForTimeout(500);
    expect(await behind(page), `${away} px: the buttons`).toEqual([]);
    await page.getByTestId("board-token-panel-menu").click();
    const menu = page.getByTestId("board-token-panel-menu-list");
    await expect(menu).toBeVisible();
    expect(await behind(page), `${away} px: the menu`).toEqual([]);
    // The states' menu is the widest.
    await menu.getByRole("menuitem", { name: /^Estados/ }).click();
    await expect(menu).toHaveClass(/is-states/);
    expect(await behind(page), `${away} px: the states`).toEqual([]);
    const m = await menu.boundingBox();
    expect(m.x, `${away} px: inside the window`).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`hud-rail-${away}.png`) });
    await page.keyboard.press("Escape");
    if (await menu.isVisible()) await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    if (!(await hud.isVisible())) await app.hud("t1");
  }
});
