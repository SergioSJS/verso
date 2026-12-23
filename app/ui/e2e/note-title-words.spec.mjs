// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note's title in a narrow pane (2026-12-22): "Crip-ta", "Mun-do" and
// "Mark-down" stood broken in the middle of the word, beside tools and
// modes that could have gone under. The title keeps its longest word whole
// and everything of the header stays inside it, at every width of a pane;
// only a word longer than the header itself is broken.

import { test, expect } from "./fixtures.mjs";

const LONG = "Pneumoultramicroscopicossilicovulcanoconiotico";
const NAMES = ["Viagem", "01 - Guia de Markdown e Sintaxe", LONG];

/** Each visible header: the title's words broken over two lines, and what sticks out of it or lies over the title. */
const heads = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".note-head")].filter((h) => h.getClientRects().length > 0).map((head) => {
      const title = head.querySelector(".note-title");
      const box = head.getBoundingClientRect();
      const text = title.firstChild;
      const range = document.createRange();
      const broken = [];
      for (const m of (text?.data ?? "").matchAll(/\S+/g)) {
        range.setStart(text, m.index);
        range.setEnd(text, m.index + m[0].length);
        const tops = [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top));
        if (new Set(tops).size > 1) broken.push(m[0]);
      }
      const t = title.getBoundingClientRect();
      const parts = [...head.querySelectorAll(".title-tools > *, .modes")].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden");
      const out = parts.filter((e) => { const r = e.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1; }).map((e) => e.className || e.tagName);
      const over = parts.filter((e) => { const r = e.getBoundingClientRect(); return r.left < t.right - 1 && r.right > t.left + 1 && r.top < t.bottom - 1 && r.bottom > t.top + 1; }).map((e) => e.className || e.tagName);
      return { title: text?.data ?? "", width: Math.round(box.width), broken, out, over, past: t.right > box.right + 1 };
    }),
  );

for (const panes of [1, 2, 3]) {
  test(`a title's words are whole beside its tools with ${panes} ${panes === 1 ? "pane" : "panes"}, at every width`, async ({ app, page }, info) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1500, height: 900 });
    await app.open("?vault=empty");
    for (const n of NAMES) await app.writeOutside(`${n}.md`, `Texto de ${n}.\n`);
    await app.folderChanged(NAMES.map((n) => `${n}.md`), true);
    for (const n of NAMES) {
      await app.quickOpen(n);
      await expect(page.locator(".note-title:visible").first()).toHaveText(n);
      for (let i = 1; i < panes; i++) await page.keyboard.press("ControlOrMeta+Backslash");
      await expect(page.locator(".pane:visible")).toHaveCount(panes);
      for (const w of [1500, 1300, 1100, 980, 820]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.waitForTimeout(120);
        const got = await heads(page);
        expect(got.length).toBeGreaterThan(0);
        for (const h of got) {
          const where = `${h.title.slice(0, 20)} in ${h.width} px (window ${w}, ${panes} panes)`;
          if (h.title !== LONG) expect(h.broken, `words broken: ${where}`).toEqual([]);
          expect(h.out, `out of the header: ${where}`).toEqual([]);
          expect(h.over, `over the title: ${where}`).toEqual([]);
          expect(h.past, `the title past the header: ${where}`).toBe(false);
        }
        if (process.env.SHOTS && info.project.name === "chromium" && (w === 1500 || w === 980)) await page.screenshot({ path: `${process.env.SHOTS}/title-${panes}-${w}-${n.slice(0, 6)}.png` });
      }
      await page.setViewportSize({ width: 1500, height: 900 });
      // One pane again for the next.
      while ((await page.locator(".pane:visible").count()) > 1) await page.keyboard.press("ControlOrMeta+w");
    }
  });
}

test("a short title stands in one line beside its modes in a pane of two", async ({ app, page }, info) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await app.open();
  await app.quickOpen("Projeto Alpha");
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(page.locator(".pane:visible")).toHaveCount(2);
  const title = page.locator(".note-title:visible").first();
  await expect(title).toHaveText("Projeto Alpha");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/title-short-${info.project.name}.png` });
  const seen = await title.evaluate((h) => ({ high: h.getBoundingClientRect().height, line: parseFloat(getComputedStyle(h).lineHeight) }));
  expect(seen.high).toBeLessThan(seen.line * 1.5);
  // Nothing of the header moves while something is typed and saved by itself.
  const place = () => title.evaluate((h) => { const b = h.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); });
  await page.locator(".modes:visible button").nth(1).click();
  const before = await place();
  await page.locator(".cm-content:visible").first().click();
  await page.keyboard.type("x");
  expect(await place()).toEqual(before);
});
