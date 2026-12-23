// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail on a phone (ADR 0124 item 9, step R5), checked on the
// painted pixels at every phone width from 320 to 430 px, light and dark:
//
// - the rail is a bottom bar in the desktop's order: the modes, then the
//   rail's foot (the game master's Trazer todos aqui, a player's Meu
//   token); what does not fit goes behind ⋯ in the same order, the foot
//   last (QA of 2026-11-20, F3: the foot was not counted, and the game
//   master's nine 44 px buttons ran past both edges of a 390 px phone);
// - every button lies inside the screen, its icon painted and nothing over
//   it; ⋯ opens the rest in order, and choosing there works;
// - a mode's tools are a row of icons just above the bar, inside the
//   screen; in Desenho Excalidraw's own phone toolbar is that row;
// - the top bar is one row inside the screen;
// - a finger's words in the foot's line (QA F11): no right button, no K.
//
// With SHOTS=<dir>, each mode at 390 × 844, light and dark, is photographed.

import { test, expect } from "./fixtures.mjs";
import { furnish, inside, overlap, OUT } from "./board-rail-kit.mjs";

const GM = ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "light", "sound"];

/** For each box of the page, how many of its pixels differ clearly from its
 *  own corner (the bar's paper): an icon painted there has many. */
async function inkIn(page, boxes) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, boxes }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return boxes.map((b) => {
        const x = Math.round((b.x + 6) * k);
        const y = Math.round((b.y + 6) * k);
        const w = Math.max(1, Math.round((b.width - 12) * k));
        const h = Math.max(1, Math.round((b.height - 12) * k));
        if (x < 0 || y < 0 || x + w > c.width || y + h > c.height) return -1;
        const d = g.getImageData(x, y, w, h).data;
        const [r0, g0, b0] = [d[0], d[1], d[2]];
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 90) n++;
        return n;
      });
    },
    { png, boxes },
  );
}

/** The bar's buttons as shown, left to right: mode ids, "more", the foot's test id. */
const shownRow = (page) =>
  page.getByTestId("board-rail").locator(":scope > .board-rail-btn, :scope > .board-rail-more-wrap > .board-rail-btn").evaluateAll((bs) => bs.map((b) => b.dataset.mode ?? (b.dataset.testid === "board-rail-more" ? "more" : b.dataset.testid)));

async function barAtThisWidth(app, page, w) {
  const rail = page.getByTestId("board-rail");
  await expect(rail).toHaveClass(/is-phone/);
  const btns = rail.locator(":scope > .board-rail-btn, :scope > .board-rail-more-wrap > .board-rail-btn");
  const row = await shownRow(page);
  // Every button inside the screen, 44 px, nothing over it, its icon painted.
  const boxes = [];
  for (const b of await btns.all()) {
    const box = await b.boundingBox();
    expect(box.x, `${w} px: a button cut at the left`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${w} px: a button cut at the right`).toBeLessThanOrEqual(w);
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(await b.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return at === el || el.contains(at);
    }), `${w} px: something over ${await b.getAttribute("data-testid")}`).toBe(true);
    boxes.push(box);
  }
  const ink = await inkIn(page, boxes);
  ink.forEach((n, i) => expect(n, `${w} px: the icon of ${row[i]} painted`).toBeGreaterThan(12));
  // The desktop's order: the modes shown first, ⋯ then holds the rest in order.
  const modesShown = row.filter((x) => GM.includes(x));
  expect(modesShown).toEqual(GM.slice(0, modesShown.length));
  const all = [...modesShown];
  if (row.includes("more")) {
    expect(row.at(-1)).toBe("more");
    await page.getByTestId("board-rail-more").click();
    const menu = page.getByTestId("board-rail-menu");
    await expect(menu).toBeVisible();
    const mb = await menu.boundingBox();
    expect(mb.x).toBeGreaterThanOrEqual(0);
    expect(mb.x + mb.width).toBeLessThanOrEqual(w);
    expect(mb.y).toBeGreaterThanOrEqual(0);
    // Whole on the screen, above the bar, its items not covered and painted.
    expect(mb.y + mb.height, `${w} px: the ⋯ menu below the screen`).toBeLessThanOrEqual((await rail.boundingBox()).y + 1);
    const items = [];
    for (const it of await menu.locator(".vtt-menu-item").all()) {
      expect(await it.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return at === el || el.contains(at);
      }), `${w} px: a ⋯ item covered or off the screen`).toBe(true);
      items.push(await it.boundingBox());
    }
    (await inkIn(page, items)).forEach((n, i) => expect(n, `${w} px: the ⋯ item ${i} painted`).toBeGreaterThan(12));
    const rest = await menu.locator("[data-testid^='board-rail-']").evaluateAll((bs) => bs.map((b) => b.dataset.testid.replace("board-rail-", "")));
    all.push(...rest);
    await page.getByTestId("board-rail-more").click();
    await expect(menu).toHaveCount(0);
  } else all.push(...row.filter((x) => !GM.includes(x)).map((x) => x.replace("board-rail-", "")));
  // Every mode and the foot (Trazer todos aqui), once each, in the desktop's order.
  expect(all).toEqual([...GM, "bring"]);
  // The top bar: one row inside the screen.
  const bar = page.getByTestId("board-scene-bar");
  const bb = await bar.boundingBox();
  expect(bb.x).toBeGreaterThanOrEqual(-1);
  expect(bb.x + bb.width).toBeLessThanOrEqual(w + 1);
  expect(await bar.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
}

for (const w of [320, 360, 390, 412, 430]) {
  test.describe(`a phone ${w} px wide`, () => {
    test.use({ viewport: { width: w, height: 844 }, hasTouch: true });
    test(`the game master's bar of modes at ${w} px: inside the screen, painted, the desktop's order`, async ({ app, page }, info) => {
      test.skip(!["chromium", "webkit"].includes(info.project.name), "sized here");
      await furnish(app, { live: true });
      await barAtThisWidth(app, page, w);
    });
  });
}

test.describe("a phone, 390 × 844, light and dark", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  for (const scheme of ["light", "dark"]) {
    test(`the bar, the tools' row and Desenho's toolbar, ${scheme}`, async ({ app, page }, info) => {
      test.skip(!["chromium", "webkit"].includes(info.project.name), "sized here");
      await page.emulateMedia({ colorScheme: scheme });
      await furnish(app, { live: true });
      const shot = async (what) => {
        if (OUT) await page.screenshot({ path: `${OUT}/phone-${what}-${scheme}-${info.project.name}.png` });
      };
      await barAtThisWidth(app, page, 390);
      const rail = page.getByTestId("board-rail");
      const r = await rail.boundingBox();
      // Seven and ⋯ at 390 px (ADR 0124 item 9).
      expect(await shownRow(page)).toEqual([...GM.slice(0, 7), "more"]);
      // A finger's words in the foot's line (F11).
      const foot = page.locator(".board-edit-foot").first();
      // Said for 6 s (css/rail.css): a busy machine came here after they had passed.
      await page.addStyleTag({ content: ".board-edit-foot .board-edit-hint, .board-edit-foot .board-edit-hint-text { animation: none !important; }" });
      await expect(foot).toBeVisible();
      await expect(foot).not.toContainText(/botão direito|\(K\)|Clique/);
      await expect(foot).toContainText("Toque");
      const fb = await foot.boundingBox();
      expect(fb.y + fb.height).toBeLessThanOrEqual(r.y + 1);
      expect(fb.x).toBeGreaterThanOrEqual(0);
      expect(fb.x + fb.width).toBeLessThanOrEqual(390);
      await shot("1-tokens");
      // ⋯: Iluminação, Som and Trazer todos aqui, in order; Som chosen from there.
      await page.getByTestId("board-rail-more").click();
      await expect(page.getByTestId("board-rail-menu")).toBeVisible();
      await shot("2-more");
      await page.getByTestId("board-rail-menu").getByTestId("board-rail-sound").click();
      await expect(rail).toHaveAttribute("data-mode", "sound");
      await expect(page.getByTestId("board-rail-more")).toHaveClass(/is-on/);
      // Paredes: its tools a row just above the bar, inside the screen, painted.
      await page.getByTestId("board-rail-walls").tap();
      await expect(rail).toHaveAttribute("data-mode", "walls");
      const sub = page.getByTestId("board-rail-sub");
      await expect(sub).toBeVisible();
      const sb = await sub.boundingBox();
      expect(sb.y + sb.height).toBeLessThanOrEqual(r.y + 1);
      expect(sb.x).toBeGreaterThanOrEqual(0);
      expect(sb.x + sb.width).toBeLessThanOrEqual(390);
      const tools = [];
      for (const b of await sub.locator(".board-sub-btn").all()) if (await b.isVisible()) tools.push(await b.boundingBox());
      expect(tools.length).toBeGreaterThan(2);
      for (const t of tools) {
        expect(inside(t, { x: 0, y: 0, width: 390, height: 844 })).toBe(true);
        // A finger's size (they were 40 px until 2026-11-25).
        expect(Math.round(t.width)).toBeGreaterThanOrEqual(44);
        expect(Math.round(t.height)).toBeGreaterThanOrEqual(44);
      }
      (await inkIn(page, tools)).forEach((n, i) => expect(n, `the walls' tool ${i} painted`).toBeGreaterThan(12));
      const wf = await page.locator(".board-edit-foot").first().boundingBox();
      if (wf) expect(overlap(wf, sb), "the walls' line over its tools").toBe(false);
      await shot("3-walls");
      // Desenho: Excalidraw's own phone toolbar is the row, above the bar, whole.
      await page.getByTestId("board-rail-draw").tap();
      await expect(rail).toHaveAttribute("data-mode", "draw");
      const ex = page.locator(".excalidraw .App-bottom-bar .App-toolbar, .excalidraw .App-bottom-bar").first();
      await expect(ex).toBeVisible();
      await page.waitForTimeout(300);
      const eb = await ex.boundingBox();
      expect(eb.y + eb.height, "Excalidraw's toolbar under the bar of modes").toBeLessThanOrEqual(r.y + 1);
      expect(eb.x).toBeGreaterThanOrEqual(0);
      expect(eb.x + eb.width).toBeLessThanOrEqual(390);
      const exTools = [];
      for (const b of await page.locator(".excalidraw .App-bottom-bar .ToolIcon").all()) if (await b.isVisible()) exTools.push(await b.boundingBox());
      expect(exTools.length).toBeGreaterThan(2);
      for (const t of exTools) expect(overlap(t, r), "an Excalidraw tool under the bar").toBe(false);
      await shot("4-draw");
    });
  }
});

for (const w of [320, 360, 390]) {
  test.describe(`Fog's longest row, ${w} px`, () => {
    test.use({ viewport: { width: w, height: 844 }, hasTouch: true });
    test(`the brush's eight tools at ${w} px: none cut off, a finger's height, 44 px wide from 390`, async ({ app, page }, info) => {
      test.skip(!["chromium", "webkit"].includes(info.project.name), "sized here");
      await furnish(app, { live: true });
      await page.getByTestId("board-rail-fog").tap();
      await page.getByTestId("board-fog-shape-brush").tap();
      await expect(page.getByTestId("board-fog-size-open")).toBeVisible();
      const sub = page.getByTestId("board-rail-sub");
      const s = await sub.boundingBox();
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x + s.width).toBeLessThanOrEqual(w);
      expect(await sub.locator(".board-sub-col").evaluate((c) => c.scrollWidth <= c.clientWidth + 1 && c.scrollHeight <= c.clientHeight + 1)).toBe(true);
      const tools = [];
      for (const b of await sub.locator("[data-sub-item]").all()) tools.push(await b.boundingBox());
      expect(tools.length).toBe(8);
      for (const [i, t] of tools.entries()) {
        expect(inside(t, s), `tool ${i} inside the row`).toBe(true);
        expect(Math.round(t.height)).toBeGreaterThanOrEqual(44);
        expect(Math.round(t.width)).toBeGreaterThanOrEqual(w >= 390 ? 44 : 32);
        if (i) expect(t.x, `tool ${i} over the one before`).toBeGreaterThanOrEqual(tools[i - 1].x + tools[i - 1].width - 0.5);
      }
      (await inkIn(page, tools)).forEach((n, i) => expect(n, `Fog's tool ${i} painted`).toBeGreaterThan(12));
      if (OUT) await page.screenshot({ path: `${OUT}/phone-fog-brush-${w}-${info.project.name}.png` });
    });
  });
}

test.describe("a player's phone, 320 px", () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true });
  test("her modes and Meu token fit in one row", async ({ app, page }, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "sized here");
    await furnish(app, { seat: "player" });
    const row = await shownRow(page);
    expect(row).not.toContain("more");
    expect(row.slice(0, 4)).toEqual(["tokens", "draw", "measure", "notes"]);
    for (const b of await page.getByTestId("board-rail").locator(":scope > .board-rail-btn").all()) {
      const box = await b.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
  });
});
