// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The window's top row (the maintainer, 2026-12-06; src/topRow.ts,
// css/toprow.css, src/frame.ts): the file list's toggle with the arrows at
// the top-left, the right panel's toggle at the top-right, each in its
// corner whether its panel is open or closed, clear of the window's own
// buttons, with nothing of the row's bars under them. The folder's picker
// is a row of its own under the top row. A phone keeps its bottom bar.
import { expect, test } from "./fixtures.mjs";

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a computer's window");
});

const box = (page, sel) => page.locator(sel).evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
});

/** The corner the window's own buttons keep: the Mac's at the left (78 px),
 *  Windows' three at the right and its menu button at the left. */
const system = (frame, width) => (frame === "mac" ? [{ left: 0, right: 78 }] : frame === "windows" ? [{ left: 0, right: 45 }, { left: width - 138, right: width }] : []);

/** What of the top row overlaps what it must not: a group over the window's
 *  buttons, or a bar's button, field or tab under a group. */
async function overlaps(page, frame) {
  return page.evaluate((frame) => {
    const width = document.documentElement.clientWidth;
    const sys = frame === "mac" ? [{ left: 0, right: 78 }] : frame === "windows" ? [{ left: 0, right: 45 }, { left: width - 138, right: width }] : [];
    const hits = [];
    const meet = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    for (const g of document.querySelectorAll(".top-group")) {
      if (!g.checkVisibility()) continue;
      for (const b of g.querySelectorAll("button")) {
        if (!b.checkVisibility()) continue;
        const r = b.getBoundingClientRect();
        for (const s of sys) if (meet(r, { ...s, top: 0, bottom: 37 })) hits.push(`#${b.id} under the window's buttons`);
        for (const bar of document.querySelectorAll(".ribbon, .side-head, .spaces, .tabs, .right-tabs, .loose-bar, .leaf-head")) {
          for (const c of bar.querySelectorAll("button, input, .tab, .note-title")) {
            const cr = c.getBoundingClientRect();
            if (!cr.width || !cr.height || !c.checkVisibility({ visibilityProperty: true })) continue;
            if (meet(r, cr)) hits.push(`#${b.id} over ${bar.className.split(" ")[0]} › ${c.className?.baseVal ?? (c.className || c.tagName)}`);
          }
        }
      }
    }
    return hits;
  }, frame);
}

for (const frame of ["mac", "windows"]) {
  test(`${frame}: the top row's toggles open and close each side from its corners, which do not move`, async ({ app, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await app.open(`?frame=${frame}`);
    const side = page.locator("#toggle-side");
    const right = page.locator("#toggle-right");
    // Not in the status bar any more.
    await expect(page.locator(".status-bar #toggle-side, .status-bar #toggle-right")).toHaveCount(0);
    const at = { side: await box(page, "#toggle-side"), right: await box(page, "#toggle-right") };
    expect(at.side.top).toBeLessThan(6);
    expect(at.right.top).toBeLessThan(6);
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    for (const s of system(frame, width)) {
      expect(at.side.left >= s.right || at.side.right <= s.left, "the file list's toggle clear of the window's buttons").toBe(true);
      expect(at.right.left >= s.right || at.right.right <= s.left, "the right panel's toggle clear of the window's buttons").toBe(true);
    }
    // At the top-left and the top-right.
    expect(at.side.left).toBeLessThan(frame === "mac" ? 100 : 60);
    expect(at.right.right).toBeGreaterThan(width - (frame === "windows" ? 160 : 20));
    await expect(side).toHaveAttribute("aria-expanded", "true");
    await side.click();
    await expect(page.locator("aside.side")).toBeHidden();
    await expect(side).toHaveAttribute("aria-expanded", "false");
    await expect(side).toHaveAttribute("aria-label", "Mostrar arquivos");
    expect(await box(page, "#toggle-side")).toEqual(at.side);
    await expect.poll(() => overlaps(page, frame)).toEqual([]);
    await side.click();
    await expect(page.locator("aside.side")).toBeVisible();
    await expect(right).toHaveAttribute("aria-expanded", "false");
    await right.click();
    await expect(page.locator("aside.right")).toBeVisible();
    await expect(right).toHaveAttribute("aria-expanded", "true");
    expect(await box(page, "#toggle-right")).toEqual(at.right);
    await expect.poll(() => overlaps(page, frame)).toEqual([]);
    // The table's unread count rides on the right panel's toggle, inside the window.
    await page.evaluate(() => { document.body.dataset.tableUnread = "3"; document.body.style.setProperty("--table-unread", '"3"'); });
    const mark = await right.evaluate((b) => ({ content: getComputedStyle(b, "::after").content, right: b.getBoundingClientRect().right }));
    expect(mark.content).toBe('"3"');
    await right.click();
    await expect(page.locator("aside.right")).toBeHidden();
    expect(await box(page, "#toggle-right")).toEqual(at.right);
  });
}

// The right panel's toggle took the bar's top-right corner (2026-12-06): at
// the panel's default width the eight tabs still stand in the bar beside it
// (tighter there, css/panels.css), none folded into the "⋯", and none under
// the toggle. Windows' and Linux's three buttons take more: some fold there.
for (const frame of ["", "mac"]) {
  test(`${frame || "no frame"}: at the default width every tab of the right panel is in the bar beside the toggle`, async ({ app, page }) => {
    await app.open(frame ? `?frame=${frame}` : "");
    const right = page.locator("#toggle-right");
    if ((await right.getAttribute("aria-expanded")) !== "true") await right.click();
    await expect(page.locator("aside.right")).toBeVisible();
    // The default width, nothing saved: min(320px, 34vw).
    expect(await page.locator("aside.right").evaluate((e) => e.getBoundingClientRect().width)).toBe(320);
    const all = ["outline", "backlinks", "tags", "bookmarks", "focuses", "calendar", "table", "music"];
    for (const id of all) await expect(page.locator(`#right-tabs .right-tab[data-tab="${id}"]`), `${id} in the bar`).toBeVisible();
    await expect(page.locator("#right-tabs .right-tab-more")).toBeHidden();
    // In the bar's order, each whole and clear of the toggle.
    const tabs = await page.locator("#right-tabs [role=tab]:visible").evaluateAll((bs) => bs.map((b) => ({ id: b.dataset.tab, ...b.getBoundingClientRect().toJSON() })));
    expect(tabs.map((x) => x.id)).toEqual(all);
    const toggle = await box(page, "#toggle-right");
    const last = tabs.at(-1);
    expect(last.right).toBeLessThanOrEqual(toggle.left);
    for (let i = 1; i < tabs.length; i++) expect(tabs[i].left).toBeGreaterThanOrEqual(tabs[i - 1].right);
    // The 15 px icons, and a tab wider than its icon by a margin on each side.
    for (const ic of await page.locator("#right-tabs [role=tab]:visible .icon").evaluateAll((s) => s.map((e) => e.getBoundingClientRect().width))) expect(ic).toBe(15);
    for (const x of tabs) expect(x.width).toBeGreaterThanOrEqual(30);
    await expect.poll(() => overlaps(page, frame || null)).toEqual([]);
  });
}

// The Mac's own buttons stand 15.5 px down and the app cannot move them; on
// their line, the pill all but touched the window's edge (2026-12-23).
test("mac: the arrows' pill stands on the line of the window's buttons and clear of its top edge", async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open("?frame=mac");
  const pill = await page.locator(".top-pill").evaluate((e) => {
    const r = e.getBoundingClientRect(), drawn = getComputedStyle(e, "::before");
    return drawn.content === "none" ? { top: r.top, bottom: r.bottom } : { top: r.top + parseFloat(drawn.top), bottom: r.bottom - parseFloat(drawn.bottom) };
  });
  expect(pill.top).toBeGreaterThanOrEqual(4);
  expect((pill.top + pill.bottom) / 2).toBeCloseTo(15.5, 0);
  // Each a target of 24 px still (WCAG 2.5.8), and none out of the window.
  for (const id of ["#toggle-side", "#nav-back", "#nav-forward"]) {
    const b = await box(page, id);
    expect(b.bottom - b.top).toBeGreaterThanOrEqual(24);
    expect(b.right - b.left).toBeGreaterThanOrEqual(24);
    expect(b.top).toBeGreaterThanOrEqual(3);
  }
});

test("the arrows walk the focused pane's history and are dimmed at its ends", async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open("?frame=mac");
  const back = page.locator("#nav-back");
  const forward = page.locator("#nav-forward");
  await expect(back).toHaveAttribute("aria-label", "Voltar");
  await expect(forward).toHaveAttribute("aria-label", "Avançar");
  // Their keys in their tips, which say which pane they walk.
  await expect(back).toHaveAttribute("title", /^Voltar, no painel em foco \(.+\)$/);
  await expect(forward).toHaveAttribute("title", /^Avançar, no painel em foco \(.+\)$/);
  // One pair for the window: no pane draws its own (2026-12-06).
  await expect(page.locator(".pane-tools").getByRole("button", { name: /^(Voltar|Avançar)$/ })).toHaveCount(0);
  await expect(back).toHaveAttribute("aria-disabled", "true");
  await expect(forward).toHaveAttribute("aria-disabled", "true");
  await app.quickOpen("01 - Guia");
  await app.quickOpen("02 - Links");
  const title = page.locator(".note-title:visible").first();
  await expect(title).toContainText("02 - Links");
  await expect(back).toHaveAttribute("aria-disabled", "false");
  await expect(forward).toHaveAttribute("aria-disabled", "true");
  // A dimmed arrow does nothing (a press still reaches it: it is not disabled).
  await forward.click({ force: true });
  await expect(title).toContainText("02 - Links");
  await back.click();
  await expect(title).toContainText("01 - Guia");
  await expect(back).toHaveAttribute("aria-disabled", "true");
  await expect(forward).toHaveAttribute("aria-disabled", "false");
  // Still in the tab order, the focus kept on the arrow at the end.
  await expect(back).toBeFocused();
  await back.click({ force: true });
  await expect(title).toContainText("01 - Guia");
  await forward.click();
  await expect(title).toContainText("02 - Links");
  await expect(forward).toHaveAttribute("aria-disabled", "true");
  // The keys take the same steps, and the arrows follow.
  await app.key("Mod+[");
  await expect(title).toContainText("01 - Guia");
  await expect(forward).toHaveAttribute("aria-disabled", "false");
  // Another pane focused: the arrows are its history's.
  await app.key("Mod+\\");
  await expect(page.locator(".pane")).toHaveCount(2);
  await page.locator(".pane").nth(1).click({ position: { x: 200, y: 300 } });
  await expect(page.locator(".pane").nth(1)).toHaveClass(/focused/);
  await expect(back).toHaveAttribute("aria-disabled", "true");
  await expect(forward).toHaveAttribute("aria-disabled", "true");
  // A step in the second pane: the arrows walk it, the first left as it was.
  const second = page.locator(".pane").nth(1).locator(".note-title:visible").first();
  await app.quickOpen("03 - ");
  await app.quickOpen("04 - ");
  await expect(second).toContainText("04 - ");
  await expect(back).toHaveAttribute("aria-disabled", "false");
  await back.click();
  await expect(second).toContainText("03 - ");
  await expect(title).toContainText("01 - Guia");
  await expect(forward).toHaveAttribute("aria-disabled", "false");
  // The first focused again: its own history, a step forward to take.
  await page.locator(".pane").nth(0).click({ position: { x: 200, y: 300 } });
  await expect(page.locator(".pane").nth(0)).toHaveClass(/focused/);
  await forward.click();
  await expect(title).toContainText("02 - Links");
  await expect(second).toContainText("03 - ");
  // Tab goes toggle, back, forward, then the folder's picker.
  await page.locator("#toggle-side").focus();
  for (const next of ["#nav-back", "#nav-forward"]) {
    await page.keyboard.press("Tab");
    await expect(page.locator(next)).toBeFocused();
  }
});

for (const frame of ["mac", "windows", ""]) {
  test(`${frame || "no frame"}: the side bar closed, the group stays in its corner, clear of the window's buttons, with the tabs beside it in every layout`, async ({ app, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await app.open(frame ? `?frame=${frame}` : "");
    const group = await box(page, "#top-left");
    const clear = (step) => expect.poll(() => overlaps(page, frame), { message: step }).toEqual([]);
    await clear("side open, no tab");
    await app.quickOpen("01 - Guia");
    await clear("one tab: its header row on top");
    await page.locator("#toggle-side").click();
    await expect(page.locator("aside.side")).toBeHidden();
    expect(await box(page, "#top-left"), "nothing jumps").toEqual(group);
    await clear("side closed, one tab");
    await app.quickOpen("02 - Links");
    await page.locator(".pane .leaf:not([hidden]) .note-title").first().waitFor();
    await app.tabMenu();
    await page.getByRole("menuitem", { name: "Duplicar aba" }).click();
    await expect(page.locator(".pane .tab").first()).toBeVisible();
    await clear("side closed, a tab bar");
    // The first tab starts right of the group.
    const tab = await box(page, ".pane .tab >> nth=0");
    expect(tab.left).toBeGreaterThanOrEqual(group.right);
    await app.key("Mod+\\");
    await clear("two panes");
    await page.locator("#toggle-right").click();
    await clear("the right bar open");
    await app.key("Mod+t");
    await expect(page.locator(".spaces")).toBeVisible();
    await clear("two workspaces: the spaces' row is the top row");
    await page.locator("#toggle-right").click();
    await clear("the right bar closed, two workspaces");
    expect(await box(page, "#top-left")).toEqual(group);
  });
}

test("vertical tabs, the side bar closed: the column goes below the top row", async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await app.open("?frame=mac");
  await app.quickOpen("01 - Guia");
  await app.tabMenu();
  await page.getByRole("menuitem", { name: "Duplicar aba" }).click();
  await page.locator("#toggle-side").click();
  await page.locator(".tabs").first().locator(".pane-fold").click();
  await page.locator(".menu:not([hidden])").getByRole("menuitem", { name: "Abas na vertical" }).click();
  await expect.poll(() => overlaps(page, "mac")).toEqual([]);
});

test("the folder's picker is a row of its own under the top row, the table chip and the search under it", async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open("?frame=mac");
  const row = await box(page, ".side-top");
  const picker = await box(page, "#open");
  const search = await box(page, ".search");
  expect(picker.top).toBeGreaterThanOrEqual(row.bottom - 1);
  expect(search.top).toBeGreaterThanOrEqual(picker.bottom - 1);
  // Its name whole, beside nothing of the window's.
  expect(picker.left).toBeGreaterThan(44);
  await expect(page.locator("#folder")).toHaveText("demo-vault");
  expect(await page.locator("#folder").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test("a file opened without its folder: no file list's toggle, no folder's picker, the arrows in the same corner", async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await app.open("?loose=1&known=1&frame=mac");
  await expect(page.locator(".loose-bar")).toBeVisible();
  await expect(page.locator("#toggle-side")).toBeHidden();
  await expect(page.locator("#open")).toBeHidden();
  await expect(page.locator("#nav-back")).toBeVisible();
  await expect(page.locator("#nav-forward")).toBeVisible();
  const back = await box(page, "#nav-back");
  expect(back.left).toBeGreaterThanOrEqual(78);
  expect(back.top).toBeLessThan(6);
  await expect.poll(() => overlaps(page, "mac")).toEqual([]);
});

test("a phone keeps its bottom bar, in its order, and draws no top row", async ({ app, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await app.open();
  await expect(page.locator(".bottom-bar")).toBeVisible();
  for (const sel of ["#top-left", "#top-right", ".side-top"]) await expect(page.locator(sel)).toBeHidden();
  // A floating pill since 2026-12-07: five marks, Voltar out (Android's Back and the pane's ⋯ have it).
  const verbs = await page.locator(".bottom-bar .bottom-bar-item").evaluateAll((bs) => bs.filter((b) => b.checkVisibility()).map((b) => b.dataset.word));
  expect(verbs).toEqual(["Arquivos", "Buscar", "Nova nota", "Comandos", "Painel"]);
  // The drawer's head as it was: the folder's picker its first row.
  await page.locator(".bottom-bar .bar-files").click();
  await expect(page.locator("aside.side")).toBeVisible();
  const picker = await box(page, "#open");
  const drawer = await box(page, "aside.side");
  expect(picker.top - drawer.top).toBeLessThan(30);
});

// A pane's tools (the maintainer, 2026-12-06: "too many icons"): in sight
// only the new note's "+" and one ⋯; its menu has the pane's tabs first,
// then the tabs' side, maximize or restore, and closing the pane last,
// apart, each with its keys; the keys walk it and Escape gives the focus
// back to the ⋯.
test("a pane's tools are its + and one ⋯, whose menu the keys walk", async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
  await page.locator('#notes li[data-path="01 - Guia de Markdown e Sintaxe.md"] > button').dblclick();
  await app.quickOpen("02 - Links");
  const pane = page.locator(".pane.focused");
  await expect(pane.locator(".tab")).toHaveCount(2);
  const tools = pane.locator("> .tabs .pane-tools");
  const shown = await tools.locator("> button").evaluateAll((bs) => bs.filter((b) => b.checkVisibility()).map((b) => b.title));
  expect(shown).toHaveLength(2);
  expect(shown[0]).toMatch(/^Nova nota/);
  expect(shown[1]).toBe("Ações do painel");
  const fold = tools.locator(".pane-fold");
  await fold.focus();
  await page.keyboard.press("Enter");
  const menu = page.locator(".menu:not([hidden])");
  const items = menu.getByRole("menuitem");
  const names = await items.evaluateAll((bs) => bs.map((b) => b.querySelector("span:not(.menu-check)")?.textContent ?? ""));
  expect(names[0]).toMatch(/^01 - Guia/);
  expect(names[1]).toMatch(/^02 - Links/);
  expect(names).toContain("Abas na vertical");
  expect(names.at(-1)).toBe("Fechar painel");
  // Closing the pane destroys: said by the row, with its keys.
  const close = items.last();
  await expect(close).toHaveClass(/menu-danger/);
  await expect(close.locator(".menu-keys")).not.toBeEmpty();
  // The keys walk every row, in order.
  await expect(items.first()).toBeFocused();
  for (let i = 1; i < names.length; i++) {
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(i)).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(fold).toBeFocused();
  // Enter on a row does it: the tabs to the side, and back.
  await page.keyboard.press("Enter");
  for (let i = 0; i < names.indexOf("Abas na vertical"); i++) await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: "Abas na vertical" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(pane).toHaveClass(/vertical/);
  await fold.click();
  await menu.getByRole("menuitem", { name: "Abas na horizontal" }).click();
  await expect(pane).not.toHaveClass(/vertical/);
  // Two panes: maximize from the menu, with its keys; the way back in sight.
  await app.key("Mod+\\");
  await expect(page.locator(".pane")).toHaveCount(2);
  const focused = page.locator(".pane.focused");
  await focused.locator(".pane-fold").filter({ visible: true }).click();
  const max = menu.getByRole("menuitem", { name: "Maximizar painel" });
  await expect(max.locator(".menu-keys")).not.toBeEmpty();
  await max.click();
  await expect(page.locator(".panes")).toHaveClass(/maximized/);
  const restore = focused.locator(".pane-restore").filter({ visible: true });
  await expect(restore).toBeVisible();
  await focused.locator(".pane-fold").filter({ visible: true }).click();
  await expect(menu.getByRole("menuitem", { name: "Restaurar painéis" })).toBeVisible();
  await page.keyboard.press("Escape");
  await restore.click();
  await expect(page.locator(".panes")).not.toHaveClass(/maximized/);
  await expect(page.locator(".pane-restore:visible")).toHaveCount(0);
});
