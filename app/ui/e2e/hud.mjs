// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The selected token's HUD read from the page (board-token.spec.mjs,
// board-play-mode.spec.mjs): round buttons beside the token, never over it.

import { expect } from "./fixtures.mjs";

/** The HUD of the selected token round `token` (a locator): each button
 *  and the pill beside the token, none over its circle, inside `pane`, of
 *  the button size this window asks for, each with its tooltip and name.
 *  Returns the boxes, for a test that moves the view. `scope`: Play's
 *  element in Play. */
export async function hudRound(page, token, pane, scope = page) {
  // In Play, Play's own (the board's under it is not drawn).
  const hud = scope.getByTestId("board-token-panel");
  await expect(hud).toHaveAttribute("data-mode", "ring");
  const t = await token.boundingBox();
  const p = await page.locator(pane).first().boundingBox();
  const finger = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const parts = await hud.evaluate((root) =>
    [...root.querySelectorAll(':scope > [data-hud="left"] > .board-token-hud-btn, :scope > [data-hud="right"] > .board-token-hud-btn, :scope > [data-hud="pill"]')].map((e) => {
      const r = e.getBoundingClientRect();
      return { side: e.closest("[data-hud]").dataset.hud, x: r.x, y: r.y, w: r.width, h: r.height, title: e.getAttribute("title"), label: e.getAttribute("aria-label") };
    }),
  );
  expect(parts.length).toBeGreaterThan(0);
  const cx = t.x + t.width / 2;
  const cy = t.y + t.height / 2;
  const r = Math.min(t.width, t.height) / 2;
  for (const q of parts) {
    expect(q.title, JSON.stringify(q)).toBeTruthy();
    expect(q.label, JSON.stringify(q)).toBeTruthy();
    // Never over the token's circle: the nearest point of the part is outside it.
    const dx = Math.max(q.x - cx, 0, cx - (q.x + q.w));
    const dy = Math.max(q.y - cy, 0, cy - (q.y + q.h));
    expect(Math.hypot(dx, dy), JSON.stringify(q)).toBeGreaterThanOrEqual(r - 0.5);
    // Inside the pane.
    expect(q.x).toBeGreaterThanOrEqual(p.x - 0.5);
    expect(q.y).toBeGreaterThanOrEqual(p.y - 0.5);
    expect(q.x + q.w).toBeLessThanOrEqual(p.x + p.width + 0.5);
    expect(q.y + q.h).toBeLessThanOrEqual(p.y + p.height + 0.5);
    if (q.side === "pill") {
      expect(q.y + q.h <= t.y + 0.5 || q.y >= t.y + t.height - 0.5, "the pill above or below").toBe(true);
      expect(Math.abs(q.h - (finger ? 44 : 32))).toBeLessThanOrEqual(1);
      continue;
    }
    // A fixed screen size, round, beside the token, near it.
    expect(Math.abs(q.w - (finger ? 44 : 32))).toBeLessThanOrEqual(1);
    expect(Math.abs(q.h - q.w)).toBeLessThanOrEqual(1);
    expect(q.x + q.w <= t.x + 0.5 || q.x >= t.x + t.width - 0.5, "beside the token").toBe(true);
    expect(Math.min(Math.abs(q.x + q.w - t.x), Math.abs(q.x - (t.x + t.width)))).toBeLessThanOrEqual(2 * (finger ? 44 : 32) + 14);
  }
  // No part over another (the maintainer's test of 2026-11-18: the pill
  // covered "Esconder dos jogadores"), nor over a bar on the pane (the table
  // bar, a tool's bar or its hint, Excalidraw's tools).
  const meet = (a, b) => a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
  for (const a of parts) for (const b of parts) if (a !== b) expect(meet(a, b), `${JSON.stringify(a)} over ${JSON.stringify(b)}`).toBe(false);
  const bars = await page.evaluate((inPlay) =>
    [...document.querySelectorAll(".board-table-bar, .board-edit-bar, .board-edit-hint, .excalidraw .App-toolbar-container")]
      .filter((e) => !(inPlay && e.closest(".board-canvas")))
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  scope !== page);
  for (const q of parts) for (const b of bars) expect(meet(q, b), `${JSON.stringify(q)} over the bar ${JSON.stringify(b)}`).toBe(false);
  return parts;
}
