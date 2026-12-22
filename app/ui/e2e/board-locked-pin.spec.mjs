// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A pin whose note a player is not served, however it reaches her window
// (the review of 2026-12-22: three looks, a cut card, an empty dashed box
// and "Texto" struck through, and a tap opened the card's editor on a board
// she only reads): the server's board gives it as a pin that names no file
// (`verso_core::board_sight::locked_node`), and a pin revealed to her alone
// comes from `table_pins` with no note. Both are a pin with a lock and "ainda
// não revelado"; a tap says so and opens nothing. What the server leaves
// out of it is tested in `crates/verso-server/src/tests_campaign_pins.rs`.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const LOCKED = "🔒 (ainda não revelado)";
const board = () => {
  const b = boardOf({ token: false });
  b.nodes.push({ id: "p-served", type: "text", text: LOCKED, x: 400, y: 400, width: 32, height: 32, verso: { locked: true, pin: true } });
  b.nodes.push({ id: "p-open", type: "file", file: "Mundo/Heroina.md", x: 400, y: 600, width: 32, height: 32, verso: { pin: true } });
  b.nodes.push({ id: "texto", type: "text", text: "Um texto do mestre", x: 600, y: 640, width: 240, height: 60 });
  return b;
};
const prompts = (page) => page.locator(".prompt-box");

test("@layout a pin of a note she is not served is a lock with its words, and a tap says so and opens no editor", async ({ app, page }, info) => {
  const touch = info.project.use.hasTouch === true;
  await furnish(app, { seat: "player", board: board() });
  await page.evaluate(() => {
    const hers = { id: "p-hers", x: 600, y: 400, width: 32, height: 32, file: null, color: null, key: null };
    window.__harness.core.handlers.table_pins = () => ({ pins: [hers], audiences: [] });
    window.__harness.emit("table-pins", { path: "Mundo/Cena.canvas" });
  });
  await page.evaluate(() => {
    const b = window.__VERSO_TEST__.board;
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    const zoom = 0.7;
    b.updateScene({ appState: { zoom: { value: zoom }, scrollX: r.width / 2 / zoom - 560, scrollY: r.height / 2 / zoom - 540 } });
  });
  const hit = async (id) => {
    const at = await page.locator(`.board-pin[data-pin="${id}"] .board-pin-mark`).boundingBox();
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  for (const id of ["p-served", "p-hers"]) {
    const pin = page.locator(`.board-pin[data-pin="${id}"]`);
    await expect(pin).toHaveClass(/is-locked/);
    await expect(pin).not.toHaveClass(/is-missing/);
    await expect(pin.locator(".board-pin-label")).toHaveText("ainda não revelado");
    await expect(pin).toHaveAttribute("aria-label", "Alfinete trancado: ainda não revelado");
    await page.evaluate(() => (document.getElementById("status").textContent = ""));
    await hit(id);
    await expect(page.locator("#status")).toHaveText("O mestre ainda não revelou este alfinete.");
    await expect(prompts(page)).toHaveCount(0);
  }
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/locked-pin-${info.project.name}.png` });
  // The pin of a note she sees is as it was.
  await expect(page.locator('.board-pin[data-pin="p-open"]')).not.toHaveClass(/is-locked/);
  if (touch) return;
  // A double click on the pin, and on any text card, opens no editor on a board she only reads.
  for (const [x, y] of [[416, 416], [700, 670]]) {
    const at = await page.evaluate(([bx, by]) => {
      const s = window.__VERSO_TEST__.board.getAppState();
      const r = document.querySelector(".excalidraw").getBoundingClientRect();
      return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
    }, [x, y]);
    await page.mouse.dblclick(at.x, at.y);
    await page.waitForTimeout(300);
    await expect(prompts(page)).toHaveCount(0);
  }
});
