// A base's table cell edited from the keyboard (ADR 0053): Enter on the
// cell opens its field, Enter in the field writes the note's property and
// shows the new value at once, the focus back on the cell — as Escape
// leaves it — where Enter opens the field again. The table is not held
// back until the focus leaves the cell.

import { test, expect } from "./fixtures.mjs";

const PROJECT = "projetos/Projeto Alpha.md";

test("Enter commits a base's cell, shows the value at once and keeps the focus on the cell", async ({ app, page }) => {
  await app.open();
  await app.quickOpen("Projetos.base");
  const row = page.locator(".base tr", { has: page.locator("a.base-file", { hasText: /^Projeto Alpha$/ }) });
  const cell = row.locator("td").nth(1);
  await expect(cell).toHaveText("em_andamento");
  await cell.focus();
  await page.keyboard.press("Enter");
  const field = cell.locator("input.base-cell-input");
  await expect(field).toBeFocused();
  await field.fill("pausado");
  await page.keyboard.press("Enter");
  // At once: no field left, the value shown, the cell holding the focus.
  await expect(field).toHaveCount(0, { timeout: 1000 });
  await expect(cell).toHaveText("pausado", { timeout: 1000 });
  await expect(cell).toBeFocused();
  // Written to the note, and drawn again from the core's answer, the
  // focus still on the cell.
  await expect.poll(() => app.file(PROJECT)).toContain("status: pausado");
  await expect.poll(async () => (await app.calls("query_base")).length).toBeGreaterThan(1);
  await expect(cell).toHaveText("pausado");
  await expect(cell).toBeFocused();
  // Enter again opens the field, with the value written.
  await page.keyboard.press("Enter");
  await expect(cell.locator("input.base-cell-input")).toHaveValue("pausado");
  await page.keyboard.press("Escape");
  await expect(cell).toBeFocused();
  await expect(cell).toHaveText("pausado");
});

test("a base in a pane of two keeps its words whole and scrolls sideways (2026-12-22)", async ({ app, page }, info) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await app.open();
  await app.quickOpen("Projetos.base");
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(page.locator(".pane:visible")).toHaveCount(2);
  const table = page.locator(".base-table:visible").first();
  await expect(table).toBeVisible();
  // The words of the cells that stand on two lines, cut inside.
  const broken = () => table.evaluate((t) => {
    const out = [];
    const walk = document.createTreeWalker(t.tBodies[0], NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      for (const m of n.data.matchAll(/\S+/g)) {
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        if (new Set([...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top))).size > 1) out.push(m[0]);
      }
    }
    return out;
  });
  expect(await broken()).toEqual([]);
  const wrap = page.locator(".base-table-wrap:visible").first();
  expect(await wrap.evaluate((w) => w.scrollWidth > w.clientWidth)).toBe(true);
  // The side with more columns fades, and only that side.
  await expect(wrap).toHaveClass(/more-after/);
  await expect(wrap).not.toHaveClass(/more-before/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/base-two-${info.project.name}.png` });
  await wrap.evaluate((w) => { w.scrollLeft = w.scrollWidth; });
  await expect(wrap).toHaveClass(/more-before/);
  await expect(wrap).not.toHaveClass(/more-after/);
  await wrap.evaluate((w) => { w.scrollLeft = 0; });
  await expect(wrap).toHaveClass(/more-after/);
  // A column made wider by its edge takes nothing from the others.
  const widths = () => table.locator("th").evaluateAll((all) => all.map((h) => Math.round(h.getBoundingClientRect().width)));
  const before = await widths();
  const grip = await table.locator(".base-col-grip").first().boundingBox();
  await page.mouse.move(grip.x + 3, grip.y + 8);
  await page.mouse.down();
  await page.mouse.move(grip.x + 83, grip.y + 8, { steps: 4 });
  const during = await widths();
  await page.mouse.up();
  expect(during[0]).toBeGreaterThan(before[0] + 70);
  expect(during.slice(1).every((w, i) => Math.abs(w - before[i + 1]) <= 2)).toBe(true);
  await expect.poll(async () => (await widths())[0]).toBeGreaterThan(before[0] + 70);
  expect(await broken()).toEqual([]);
});
