// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail and its tools' column as one tab (ADR 0124; the maintainer,
// 2026-11-22): the chosen mode's button and the column of its tools share
// one background and one outline, with no line between them; the joins
// above and below the button curve inwards; the column reaches the button
// whichever of the modes it is; the rail's top corner squared where the
// column stands level with it (the stroke that did not join there). The
// same on a phone, turned: the row of tools stands on the bar of modes and
// opens into the chosen button. Light and dark; the focus ring still shows.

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

/** The chosen button and the column of tools: the column reaches past the
 *  button on both sides, and across the rail's edge the tab's background
 *  runs on, with no line, along the button. */
async function oneTab(page, mode) {
  const rail = page.getByTestId("board-rail");
  const on = rail.locator(`.board-rail-btn.is-on`);
  await expect(on).toHaveAttribute("data-mode", mode);
  const sub = page.getByTestId("board-rail-sub");
  await expect(sub).toBeVisible();
  await expect(sub).toHaveAttribute("data-tab", /^(top|mid|flat)$/);
  // Placed after the column's own layout.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const r = await rail.boundingBox();
  const a = await on.boundingBox();
  const s = await sub.boundingBox();
  const flat = r.width > r.height;
  if (flat) {
    expect(s.x, `${mode}: the row reaches left of the button`).toBeLessThanOrEqual(a.x - 3);
    expect(s.x + s.width, `${mode}: the row reaches right of the button`).toBeGreaterThanOrEqual(a.x + a.width + 3);
    expect(Math.abs(s.y + s.height - r.y), `${mode}: the row stands on the bar`).toBeLessThanOrEqual(1);
    // Along the button, the bar's top edge is the tab's background.
    const xs = [0.3, 0.5, 0.7].map((f) => a.x + a.width * f);
    const [edge, above] = [await colours(page, xs.map((x) => [x, r.y + 0.5])), await colours(page, xs.map((x) => [x, r.y - 1.5]))];
    edge.forEach((c, i) => expect(near(c, above[i]), `${mode}: a line between the button and its row at x ${Math.round(xs[i])}: ${c} vs ${above[i]}`).toBe(true));
  } else {
    expect(s.y, `${mode}: the column reaches above the button`).toBeLessThanOrEqual(a.y - 3);
    expect(s.y + s.height, `${mode}: the column reaches below the button`).toBeGreaterThanOrEqual(a.y + a.height + 3);
    expect(Math.abs(s.x + s.width - r.x), `${mode}: flush against the rail`).toBeLessThanOrEqual(1.5);
    // Along the button, the rail's left edge is the tab's background.
    const ys = [0.3, 0.5, 0.7].map((f) => a.y + a.height * f);
    const [edge, beside] = [await colours(page, ys.map((y) => [r.x + 0.5, y])), await colours(page, ys.map((y) => [r.x - 1.5, y]))];
    edge.forEach((c, i) => expect(near(c, beside[i]), `${mode}: a line between the button and its column at y ${Math.round(ys[i])}: ${c} vs ${beside[i]}`).toBe(true));
    // Level with the rail: the rail's corner there squared, so its top edge
    // runs on from the column's.
    if (Math.abs(s.y - r.y) <= 1) expect(await rail.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe("0px");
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
    for (const mode of ["walls", "fog", "light", "sound"]) {
      await app.railMode(mode);
      await shoot(page, info, mode, scheme);
      await oneTab(page, mode);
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
      for (const mode of ["walls", "fog"]) {
        await app.railMode(mode);
        await shoot(page, info, mode, scheme);
        await oneTab(page, mode);
      }
    });
  }
});
