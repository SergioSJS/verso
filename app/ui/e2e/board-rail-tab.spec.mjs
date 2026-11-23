// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail and its tools' column as one tab (ADR 0124; the maintainer,
// 2026-11-22): the chosen mode's button and the column of its tools share
// one background and one outline, with no line between them; the joins
// above and below the button curve inwards; the column reaches the button
// whichever of the modes it is; the rail's top corner squared where the
// column stands level with it (the stroke that did not join there). At the
// rail's head or foot (its first or last button: Som's tab ended in a step
// under the rail, 2026-11-22) the tab meets the rail's own edge: the column
// level with it, the wash round the button out to the rail's line, and that
// one line running on from the column's, with no curve, step or second
// line. The same on a phone, turned: the row of tools stands on the bar of
// modes and opens into the chosen button, its first or last one too. Light
// and dark; the focus ring still shows.

import { test, expect } from "./fixtures.mjs";
import { furnish, OUT } from "./board-rail-kit.mjs";

/** The RGB of the page's pixels at `points` (CSS pixels), read from a screenshot. */
async function colours(page, points) {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ([b64, pts]) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return pts.map(([x, y]) => Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3)));
    },
    [shot, points],
  );
}
const near = (a, b, d = 14) => a.every((v, i) => Math.abs(v - b[i]) <= d);

const shoot = async (page, info, what, scheme) => {
  if (!OUT || !["chromium", "webkit"].includes(info.project.name)) return;
  const r = await page.getByTestId("board-rail").boundingBox();
  const flat = r.width > r.height;
  const clip = flat ? { x: 0, y: Math.max(0, r.y - 90), width: r.width, height: r.height + 90 } : { x: Math.max(0, r.x - 90), y: Math.max(0, r.y - 20), width: r.width + 100, height: r.height + 40 };
  await page.screenshot({ path: `${OUT}/${flat ? "phone" : "desktop"}-${what}-${scheme}-${info.project.name}.png`, clip });
};

/** At the rail's head (the first button) or foot (the last) the tab meets
 *  the rail's edge: the column level with it and the rail's corner there
 *  squared; round the button, out to the rail's line, the tab's wash, with
 *  no line of the button's own on that side; and along that edge one line,
 *  from the column's past its corner to the rail's corner opposite. */
async function railEnd(page, mode, rail, r, a, s) {
  const head = a.y - 5 <= r.y + 1.5;
  const foot = a.y + a.height + 5 >= r.y + r.height - 1.5;
  if (!head && !foot) return;
  const end = head ? "head" : "foot";
  const edge = head ? r.y : r.y + r.height;
  expect(Math.abs((head ? s.y : s.y + s.height) - edge), `${mode}: the column level with the rail's ${end}`).toBeLessThanOrEqual(1);
  expect(await rail.evaluate((e, h) => getComputedStyle(e)[h ? "borderTopLeftRadius" : "borderBottomLeftRadius"], head), `${mode}: the rail's corner under the column`).toBe("0px");
  const wash = (await colours(page, [[r.x - 1.5, a.y + a.height / 2]]))[0];
  const step = head ? -1 : 1;
  const across = [0.3, 0.5, 0.7].map((f) => a.x + a.width * f);
  const filled = [
    // The rail's padding beyond the button, and beside it on the right.
    ...across.map((x) => [x, (head ? a.y : a.y + a.height) + step * 2.5]),
    [a.x + a.width + 2.5, a.y + a.height / 2],
    // The button's own edge on that side: no line.
    ...across.map((x) => [x, (head ? a.y : a.y + a.height) - step * 0.5]),
    // The strip beside the button, out to the rail's line: no curve.
    [r.x + 2.5, edge - step * 2.5],
  ];
  (await colours(page, filled)).forEach((c, i) => expect(near(c, wash), `${mode}: the tab's wash at ${filled[i].map(Math.round)}: ${c} vs ${wash}`).toBe(true));
  // One line along the edge: the column's, the strip's, under the button's, the rail's.
  const xs = [s.x + 16, r.x + 0.5, r.x + 2.5, a.x + a.width / 2, r.x + r.width - 16];
  const line = await colours(page, xs.map((x) => [x, edge - step * 0.5]));
  line.forEach((c, i) => {
    expect(near(c, wash), `${mode}: the ${end} line at x ${Math.round(xs[i])} is wash: ${c}`).toBe(false);
    expect(near(c, line[0], 24), `${mode}: the ${end} line at x ${Math.round(xs[i])}: ${c} vs the column's ${line[0]}`).toBe(true);
  });
}

/** The chosen button and the column of tools: the column reaches past the
 *  button on both sides, and across the rail's edge the tab's background
 *  runs on, with no line, along the button. */
async function oneTab(page, mode) {
  const rail = page.getByTestId("board-rail");
  const on = rail.locator(`.board-rail-btn.is-on`);
  // A phone's mode behind ⋯: the ⋯ is the chosen button.
  if (await on.evaluate((e) => e.classList.contains("is-more"))) await expect(rail).toHaveAttribute("data-mode", mode);
  else await expect(on).toHaveAttribute("data-mode", mode);
  const sub = page.getByTestId("board-rail-sub");
  await expect(sub).toBeVisible();
  await expect(sub).toHaveAttribute("data-tab", /^(top|mid|flat)$/);
  // Placed after the column's own layout.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const r = await rail.boundingBox();
  const a = await on.boundingBox();
  const s = await sub.boundingBox();
  const flat = r.width > r.height;
  // The column has no head: the chosen mode's icon is not drawn again above
  // its tools (the maintainer's shot of 2026-11-22); its first tool opens it.
  await expect(sub.locator('.board-sub-head, [data-testid="board-sub-head"]')).toHaveCount(0);
  const first = await sub.locator("[data-sub-item]").first().boundingBox();
  const last = await sub.locator("[data-sub-item]").last().boundingBox();
  // On a phone a row of one tool is centred in its least width: nothing before it but the margin after it.
  if (flat) expect(first.x - s.x - Math.max(0, s.x + s.width - (last.x + last.width) - 8), `${mode}: the first tool at the row's start`).toBeLessThanOrEqual(8);
  else expect(first.y - s.y, `${mode}: the first tool at the column's top`).toBeLessThanOrEqual(8);
  if (flat) {
    expect(s.x, `${mode}: the row reaches left of the button`).toBeLessThanOrEqual(a.x - 3);
    expect(s.x + s.width, `${mode}: the row reaches right of the button`).toBeGreaterThanOrEqual(a.x + a.width + 3);
    expect(Math.abs(s.y + s.height - r.y), `${mode}: the row stands on the bar`).toBeLessThanOrEqual(1);
    // Along the button, the bar's top edge is the tab's background.
    const xs = [0.3, 0.5, 0.7].map((f) => a.x + a.width * f);
    const [edge, above] = [await colours(page, xs.map((x) => [x, r.y + 0.5])), await colours(page, xs.map((x) => [x, r.y - 1.5]))];
    edge.forEach((c, i) => expect(near(c, above[i]), `${mode}: a line between the button and its row at x ${Math.round(xs[i])}: ${c} vs ${above[i]}`).toBe(true));
    // The bar's ends: the row inside the screen, reaching past the first or the last button.
    expect(s.x, `${mode}: the row inside the screen`).toBeGreaterThanOrEqual(0);
    expect(s.x + s.width, `${mode}: the row inside the screen`).toBeLessThanOrEqual(page.viewportSize().width);
  } else {
    expect(s.y, `${mode}: the column reaches above the button`).toBeLessThanOrEqual(a.y - 3);
    expect(s.y + s.height, `${mode}: the column reaches below the button`).toBeGreaterThanOrEqual(a.y + a.height + 3);
    expect(Math.abs(s.x + s.width - r.x), `${mode}: flush against the rail`).toBeLessThanOrEqual(1.5);
    // Along the button, the rail's left edge is the tab's background.
    const ys = [0.3, 0.5, 0.7].map((f) => a.y + a.height * f);
    const [edge, beside] = [await colours(page, ys.map((y) => [r.x + 0.5, y])), await colours(page, ys.map((y) => [r.x - 1.5, y]))];
    // (Within 6: the rail's shadow on the column made a soft dark seam there, 12 off.)
    edge.forEach((c, i) => expect(near(c, beside[i], 6), `${mode}: a line between the button and its column at y ${Math.round(ys[i])}: ${c} vs ${beside[i]}`).toBe(true));
    // No seam down the column where it meets the rail (the rail's shadow
    // fell on it): its foot's padding one wash, from inside it to the rail.
    const [inner, meet] = await colours(page, [[r.x - 12.5, s.y + s.height - 2.5], [r.x - 1.5, s.y + s.height - 2.5]]);
    expect(near(meet, inner, 4), `${mode}: a seam down the column beside the rail: ${meet} vs ${inner}`).toBe(true);
    // Level with the rail: the rail's corner there squared, so its top edge
    // runs on from the column's.
    if (Math.abs(s.y - r.y) <= 1) expect(await rail.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe("0px");
    await railEnd(page, mode, rail, r, a, s);
  }
  // The keyboard's ring on the chosen button shows (Excalidraw's own button
  // rule made it transparent): reached by the keys, from the column's tool
  // back to the rail (→ beside it; ↓ from a phone's row).
  await sub.locator('[data-sub-item][tabindex="0"]').focus();
  await page.keyboard.press(flat ? "ArrowDown" : "ArrowRight");
  await expect(on).toBeFocused();
  expect(await on.evaluate((e) => [e.matches(":focus-visible"), getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth])).toEqual([true, "solid", "2px"]);
  if (OUT) await shoot(page, test.info(), `${mode}-focus`, await page.evaluate(() => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")));
  await on.blur();
}

for (const scheme of ["light", "dark"]) {
  test(`@layout the chosen mode and its tools are one tab beside the rail, ${scheme}`, async ({ app, page }, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a computer's rail");
    await page.emulateMedia({ colorScheme: scheme });
    await furnish(app);
    await shoot(page, info, "tokens", scheme);
    await oneTab(page, "tokens");
    // Every mode, the last (Som) at the rail's foot; Desenho's tools are
    // Excalidraw's own toolbar, not a column.
    for (const mode of ["draw", "measure", "walls", "fog", "notes", "teleport", "light", "sound"]) {
      await app.railMode(mode);
      await shoot(page, info, mode, scheme);
      if (mode !== "draw") await oneTab(page, mode);
    }
  });
}

test.describe("a phone, 390 × 844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  for (const scheme of ["light", "dark"]) {
    test(`@layout the chosen mode and its row of tools are one tab on the bar, ${scheme}`, async ({ app, page }, info) => {
      test.skip(!["chromium", "webkit"].includes(info.project.name), "sized here");
      await page.emulateMedia({ colorScheme: scheme });
      await furnish(app);
      await shoot(page, info, "tokens", scheme);
      await oneTab(page, "tokens");
      // The bar's first button (Tokens), its middle, and its last (⋯, for Som behind it).
      for (const mode of ["walls", "fog", "teleport", "sound"]) {
        await app.railMode(mode);
        await shoot(page, info, mode, scheme);
        await oneTab(page, mode);
      }
    });
  }
});
