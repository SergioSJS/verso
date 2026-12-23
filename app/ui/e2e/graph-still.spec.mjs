// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The graph opens still and whole (the maintainer, 2026-12-22: "it opens in
// chaos, everything moving madly until it settles"): where the notes stand
// is worked out before anything is drawn; names never lie over one another
// or over a note; a drag moves the notes linked to the one in the hand and
// no other; the boards are in it; and it follows the folder.

import { test, expect } from "./fixtures.mjs";

const nodes = (page) => page.locator("svg.graph .node");
/** Every note's place on the screen, by its path. */
const places = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("svg.graph .node")].map((g) => {
  const r = g.querySelector("circle, rect").getBoundingClientRect();
  return [g.dataset.id, [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]];
})));
const settled = async (page) => {
  let was = "";
  await expect.poll(async () => { const now = JSON.stringify(await places(page)); const same = now === was; was = now; return same; }, { intervals: [120] }).toBe(true);
};
const shot = async (page, info, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/graph-${name}-${info.project.name}.png` }); };
/** A folder of two groups, some notes alone and a board. */
async function vault(app, page) {
  await app.open("?vault=empty");
  const files = { "Mapa.canvas": JSON.stringify({ nodes: [{ id: "a", type: "file", file: "Vila/N0.md", x: 0, y: 0, width: 200, height: 100 }], edges: [] }) };
  for (let i = 0; i < 24; i++) files[`Vila/N${i}.md`] = `# N${i}\n\n${i > 0 ? `[[N${Math.floor((i - 1) / 3)}]]` : ""}\n`;
  for (let i = 0; i < 6; i++) files[`Porto/P${i}.md`] = `# P${i}\n\n${i > 0 ? "[[P0]]" : ""}\n`;
  for (let i = 0; i < 9; i++) files[`Soltas/S${i}.md`] = `# S${i}\n`;
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(files), true);
  await app.command("Grafo do cofre");
  await expect(nodes(page).first()).toBeVisible();
}

test("it opens still, all of it in the pane, the same each time @layout", async ({ app, page }, info) => {
  await app.open();
  // Every place a note is ever given, from its first drawing.
  await page.evaluate(() => {
    window.__drawn = 0;
    new MutationObserver((all) => { for (const r of all) if (r.target.classList?.contains("node")) window.__drawn++; }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["transform"] });
  });
  await app.command("Grafo do cofre");
  await expect(nodes(page).first()).toBeVisible();
  const first = await places(page);
  await page.waitForTimeout(700);
  expect(await places(page)).toEqual(first);
  // Not once moved after it was put in the page.
  expect(await page.evaluate(() => window.__drawn)).toBe(0);
  const stage = await page.locator("svg.graph").boundingBox();
  for (const [id, [x, y]] of Object.entries(first)) {
    expect(x, id).toBeGreaterThan(stage.x);
    expect(x, id).toBeLessThan(stage.x + stage.width);
    expect(y, id).toBeGreaterThan(stage.y);
    expect(y, id).toBeLessThan(stage.y + stage.height);
  }
  // It fills the pane rather than stand in a corner of it.
  const xs = Object.values(first).map((p) => p[0]), ys = Object.values(first).map((p) => p[1]);
  expect(Math.max((Math.max(...xs) - Math.min(...xs)) / stage.width, (Math.max(...ys) - Math.min(...ys)) / stage.height)).toBeGreaterThan(0.6);
  await shot(page, info, "whole");
  await page.reload();
  await page.waitForFunction(() => window.__harness?.ready === true);
  if (!(await page.locator("svg.graph").isVisible())) await app.command("Grafo do cofre");
  await expect(nodes(page).first()).toBeVisible();
  expect(await places(page)).toEqual(first);
});

test("no name over another, nor over a note, at any zoom; zooming in names more", async ({ app, page }, info) => {
  await app.open();
  await app.command("Grafo do cofre");
  await expect(nodes(page).first()).toBeVisible();
  const look = () => page.evaluate(() => {
    const texts = [...document.querySelectorAll("svg.graph .node.named text")].map((t) => ({ id: t.parentElement.dataset.id, r: t.getBoundingClientRect() }));
    const marks = [...document.querySelectorAll("svg.graph .node")].map((g) => ({ id: g.dataset.id, r: g.querySelector("circle, rect").getBoundingClientRect() }));
    const over = [];
    for (const a of texts) {
      // The letters, not the line's own height nor the outline around them.
      const [x0, x1, y0, y1] = [a.r.left + 3, a.r.right - 3, a.r.top + 4, a.r.bottom - 4];
      for (const b of texts) if (a !== b && a.id < b.id && x0 < b.r.right - 3 && x1 > b.r.left + 3 && y0 < b.r.bottom - 4 && y1 > b.r.top + 4) over.push(`${a.id} / ${b.id}`);
      for (const m of marks) { const x = m.r.x + m.r.width / 2, y = m.r.y + m.r.height / 2; if (m.id !== a.id && x > x0 && x < x1 && y > y0 && y < y1) over.push(`${a.id} on ${m.id}`); }
    }
    return { over, named: texts.length, size: texts[0]?.r.height ?? 0 };
  });
  const far = await look();
  expect(far.over).toEqual([]);
  expect(far.named).toBeGreaterThan(8);
  const zoomIn = page.locator(".graph-zoom button").nth(1);
  for (let i = 0; i < 4; i++) {
    await zoomIn.click();
    await page.waitForTimeout(80);
    expect((await look()).over).toEqual([]);
  }
  const near = await look();
  expect(near.named).toBeGreaterThan(far.named);
  // A name keeps its size on the screen.
  expect(Math.abs(near.size - far.size)).toBeLessThan(2);
  await shot(page, info, "near");
});

test("a drag moves the notes linked to the one in the hand, and no other", async ({ app, page }) => {
  await vault(app, page);
  const before = await places(page);
  const [x, y] = before["Porto/P1.md"];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y - 50, { steps: 8 });
  await page.waitForTimeout(400);
  const during = await places(page);
  expect(Math.hypot(during["Porto/P1.md"][0] - x - 60, during["Porto/P1.md"][1] - y + 50)).toBeLessThan(3);
  await page.mouse.up();
  await settled(page);
  const after = await places(page);
  const went = (id) => Math.hypot(after[id][0] - before[id][0], after[id][1] - before[id][1]);
  expect(went("Porto/P1.md")).toBeGreaterThan(15);
  expect(went("Porto/P0.md")).toBeGreaterThan(1);
  for (const id of Object.keys(before)) if (!id.startsWith("Porto/")) expect(went(id), id).toBeLessThanOrEqual(1);
  // A drag is no click: still the whole folder's graph.
  await expect(page.locator(".graph-show-all:visible")).toHaveCount(0);
});

test("the boards are in it, square and named without their ending, and open like a note", async ({ app, page }, info) => {
  await vault(app, page);
  await expect(page.locator(".graph-count")).toHaveText(/^39 notas · 1 board · /);
  const board = page.locator('svg.graph .node[data-id="Mapa.canvas"]');
  await expect(board.locator("rect")).toHaveCount(1);
  await expect(board.locator("text")).toHaveText("Mapa");
  await expect(board).toHaveAttribute("aria-label", "Mapa, board");
  await shot(page, info, "boards");
  await page.getByLabel("Mostrar boards").uncheck();
  await expect(board).toHaveCount(0);
  await expect(page.locator(".graph-count")).toHaveText(/^39 notas · \d/);
  await page.getByLabel("Mostrar boards").check();
  await settled(page);
  await board.locator("rect").dblclick();
  await expect(page.locator('.pane.focused .tab[aria-selected="true"]')).toContainText("Mapa");
});

test("a note's own graph has it in the middle, its neighbours around it", async ({ app, page }, info) => {
  await vault(app, page);
  await page.locator('svg.graph .node[data-id="Vila/N1.md"] circle').click();
  await expect(page.locator('.graph-controls [data-role="depth"]')).toBeVisible();
  await settled(page);
  const at = await places(page);
  const stage = await page.locator("svg.graph").boundingBox();
  const [cx, cy] = at["Vila/N1.md"];
  expect(Math.abs(cx - stage.x - stage.width / 2)).toBeLessThan(8);
  expect(Math.abs(cy - stage.y - stage.height / 2)).toBeLessThan(16);
  const far = (id) => Math.hypot(at[id][0] - cx, at[id][1] - cy);
  // Linked to it: N0, N4, N5, N6. Two links away: N2, N3, the board…
  const first = Math.max(...["N0", "N4", "N5", "N6"].map((n) => far(`Vila/${n}.md`)));
  const second = Math.min(...["Vila/N2.md", "Vila/N3.md"].map(far));
  expect(first).toBeLessThan(second);
  // Nothing dimmed by the click itself.
  await page.mouse.move(stage.x + 4, stage.y + 4);
  await expect(page.locator("svg.graph .node.dim")).toHaveCount(0);
  await shot(page, info, "one-note");
});

test("a folder's colour in the legend keeps its notes lit", async ({ app, page }) => {
  await vault(app, page);
  const porto = page.locator("button.graph-legend-item", { hasText: "Porto" });
  await porto.click();
  await expect(porto).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("svg.graph .node:not(.dim)")).toHaveCount(6);
  await porto.click();
  await expect(porto).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("svg.graph .node.dim")).toHaveCount(0);
});

test("it follows the folder: a new note comes in, the others hardly move, and a view of one's own is kept", async ({ app, page }) => {
  await vault(app, page);
  const zoomIn = page.locator(".graph-zoom button").nth(1);
  await zoomIn.click();
  await settled(page);
  const before = await places(page);
  await app.writeOutside("Vila/Nova.md", "# Nova\n\n[[N0]]\n");
  await app.folderChanged(["Vila/Nova.md"], true);
  await expect(page.locator('svg.graph .node[data-id="Vila/Nova.md"]')).toHaveCount(1, { timeout: 10_000 });
  await settled(page);
  const after = await places(page);
  const moved = Object.keys(before).filter((id) => id.startsWith("Vila/")).map((id) => Math.hypot(after[id][0] - before[id][0], after[id][1] - before[id][1]));
  expect(moved.reduce((a, b) => a + b) / moved.length).toBeLessThan(60);
  // A change of words, the links as they were: nothing drawn again.
  await page.evaluate(() => { document.querySelector("svg.graph .node").dataset.same = "yes"; });
  await app.writeOutside("Vila/N3.md", "# N3\n\nOutras palavras. [[N0]]\n");
  await app.folderChanged(["Vila/N3.md"], false);
  await page.waitForTimeout(1200);
  await expect(page.locator('svg.graph .node[data-same="yes"]')).toHaveCount(1);
});

test("two fingers of a trackpad move the graph, straight up too; a mouse's wheel zooms it about the pointer", async ({ app, page }) => {
  await vault(app, page);
  const box = await page.locator("svg.graph").boundingBox();
  const view = () => page.locator("svg.graph > g").first().evaluate((g) => { const m = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)/.exec(g.getAttribute("transform")); return m.slice(1).map(Number); });
  const wheel = (o) => page.evaluate(({ o, x, y }) => {
    const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: x, clientY: y, ...o });
    if (o.wheelDeltaY !== undefined) Object.defineProperty(e, "wheelDeltaY", { value: o.wheelDeltaY });
    document.querySelector("svg.graph").dispatchEvent(e);
  }, { o, x: box.x + 100, y: box.y + 100 });
  const a = await view();
  await wheel({ deltaX: 0, deltaY: 11, wheelDeltaY: -33 });
  await page.waitForTimeout(200);
  const b = await view();
  expect(b[2]).toBe(a[2]);
  expect(b[1]).toBeCloseTo(a[1] - 11, 0);
  await page.waitForTimeout(400);
  await wheel({ deltaX: 0, deltaY: -120, wheelDeltaY: 120 });
  await expect.poll(async () => (await view())[2]).toBeGreaterThan(b[2]);
  // What was under the pointer still is.
  const c = await view();
  expect((100 - c[0]) / c[2]).toBeCloseTo((100 - b[0]) / b[2], 0);
});
