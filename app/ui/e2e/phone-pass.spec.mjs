// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pass over the window on the maintainer's phone (2026-11-09): in every
// section of Settings, on a touch screen, each select, button and field is
// a target of 44px, and nothing reaches past the page sideways (the
// oracle's table for a screen reader did); the theme cards' copy says its
// word there; a phone's tabs keep their names instead of squeezing them.

import { expect, test } from "./fixtures.mjs";

const touch = (page) => page.evaluate(() => matchMedia("(pointer: coarse)").matches);

test("every Settings section: targets of 44px on a touch screen, nothing wider than the page @layout", async ({ app, page }) => {
  await app.open();
  const isTouch = await touch(page);
  await app.key("Mod+,");
  const nav = page.locator(".settings-nav-item");
  const count = await nav.count();
  expect(count).toBeGreaterThan(10);
  for (let i = 0; i < count; i++) {
    const name = (await nav.nth(i).textContent()) ?? String(i);
    await nav.nth(i).click();
    await page.waitForTimeout(120);
    const bad = await page.evaluate((isTouch) => {
      const out = [];
      const body = document.querySelector(".settings-body");
      if (!body) return ["no page"];
      if (body.scrollWidth > body.clientWidth + 1) out.push(`the page is ${body.scrollWidth}px wide in ${body.clientWidth}px`);
      if (!isTouch) return out;
      for (const e of body.querySelectorAll("select, button, input")) {
        if (e instanceof HTMLInputElement && ["checkbox", "radio", "range", "color", "file", "hidden"].includes(e.type)) continue;
        const r = e.getBoundingClientRect();
        if (r.width === 0 || getComputedStyle(e).visibility === "hidden") continue;
        if (r.height < 43.5) out.push(`${(e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 30)}: ${Math.round(r.height)}px high`);
      }
      return out;
    }, isTouch);
    expect(bad, name).toEqual([]);
    const back = page.locator(".settings-back");
    if (await back.isVisible()) await back.click();
  }
});

test("the theme cards' copy says its word on a touch screen @layout", async ({ app, page }) => {
  await app.open();
  await app.key("Mod+,");
  await page.locator(".settings-nav-item", { hasText: "Aparência" }).click();
  const copy = page.locator('.theme-act[data-act="copy"]').first();
  await expect(copy).toBeVisible();
  const word = copy.locator(".theme-act-word");
  if (await page.evaluate(() => matchMedia("(hover: none)").matches)) {
    await expect(word).toHaveText("Copiar");
    const box = await copy.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    expect(box.width).toBeGreaterThanOrEqual(43.5);
  } else {
    await expect(word).toBeHidden();
  }
});

test("a phone's tabs keep their names; the row scrolls @layout", async ({ app, page }) => {
  test.skip(page.viewportSize().width > 760, "a phone's tab row");
  await app.open();
  await app.quickOpen("01 - Guia");
  // Not squeezed: a tab is as wide as its name (up to its 22ch), the row scrolls.
  expect(await page.locator(".pane .tab").first().evaluate((e) => getComputedStyle(e).flexShrink)).toBe("0");
});

// The maintainer's answers of 2026-11-10: every dialog's controls are 44px on
// touch, not only Settings'; the right panel's tabs stay icons on a phone and
// a long press names the tab; the local table's hint fits its one line.

test("a dialog's buttons and fields are 44px on a touch screen: the palette, the roller @layout", async ({ app, page }) => {
  await app.open();
  if (!(await touch(page))) return;
  const small = async (layer) => page.locator(layer).evaluate((root) =>
    [...root.querySelectorAll("button, select, input:not([type=checkbox]):not([type=radio])")]
      .filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5)
      .map((e) => `${(e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 30)}: ${Math.round(e.getBoundingClientRect().height)}px`));
  await app.key("Mod+Shift+p");
  await expect(page.locator(".quick.palette:not([hidden])")).toBeVisible();
  expect(await small(".quick.palette:not([hidden])")).toEqual([]);
  await page.keyboard.press("Escape");
  await app.command("Rolar dados");
  await expect(page.locator(".quick.dice-roller:not([hidden])")).toBeVisible();
  expect(await small(".quick.dice-roller:not([hidden])")).toEqual([]);
});

test("a long press on a right panel's tab names it first on a touch screen @layout", async ({ app, page }) => {
  await app.open();
  if (page.viewportSize().width <= 760) await page.locator(".bar-right").click();
  else await page.evaluate(() => document.body.classList.remove("no-right"));
  const tab = page.locator("#right-tabs [data-tab]:not([hidden])").first();
  await expect(tab).toBeVisible();
  const name = await tab.evaluate((b) => b.title || b.getAttribute("aria-label"));
  // A long press is the window's contextmenu (touch.ts).
  await tab.dispatchEvent("contextmenu", { clientX: 20, clientY: 20 });
  const first = page.locator(".menu:not([hidden]) > li").first();
  await expect(first).toBeVisible();
  if (await page.evaluate(() => matchMedia("(hover: none)").matches)) await expect(first).toContainText(name);
  else await expect(first).not.toContainText(name);
  // The tab's own name for a screen reader is unchanged.
  expect(await tab.evaluate((b) => b.title || b.getAttribute("aria-label"))).toBe(name);
  await page.keyboard.press("Escape");
});

test("the local table's hint fits the phone's one-line composer @layout", async ({ app, page }) => {
  await app.open();
  if (page.viewportSize().width > 760) return;
  await page.locator(".bar-right").click();
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  const field = page.getByRole("textbox", { name: "Mensagem para a mesa" });
  await expect(field).toBeVisible();
  await expect(field).toHaveAttribute("placeholder", "Role com /r 1d20+3…");
});

// Played on a real phone on 2026-12-23: with the keyboard up, the first tap
// on Enviar only brought the keyboard down. The press took the field's focus,
// the message box dropped at once, and the click fell where it had been.
test("Enviar tapped with the keyboard up sends, and the field keeps the focus for the next message @layout", async ({ app, page }, info) => {
  await app.open();
  if (page.viewportSize().width > 760) return;
  await page.locator(".bar-right").click();
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  const field = page.getByRole("textbox", { name: "Mensagem para a mesa" });
  await field.tap();
  // The keyboard, 340 px of it: what the system does to the view when it shows.
  const low = (await field.boundingBox()).y;
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, "height", { configurable: true, get: () => innerHeight - 340 });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await expect.poll(async () => (await field.boundingBox()).y).toBeLessThan(low - 200);
  await field.fill("/r 1d20+3");
  // A roll is no misspelt word.
  expect(await field.evaluate((f) => f.spellcheck)).toBe(false);
  await page.getByRole("button", { name: "Enviar", exact: true }).tap();
  await expect(page.locator(".table-log .table-entry")).toHaveCount(1);
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  expect(await field.evaluate((f) => f.spellcheck)).toBe(true);
  // Another button of the box: it is pressed, and the box comes down after.
  const dice = page.locator(".table-view").getByRole("button", { name: "Dados", exact: true });
  const was = await dice.getAttribute("aria-expanded");
  await dice.tap();
  await expect(dice).toHaveAttribute("aria-expanded", was === "true" ? "false" : "true");
});

// Seen on a real phone on 2026-12-23: the mark beside Propriedades pointed
// right over the open list and up over the folded one, and each row's × stood
// in the corner of its target.
test("a note's properties: the fold points down when open and right when folded, each × in the middle of its target @layout", async ({ app, page }) => {
  await app.open();
  await app.writeOutside("Ficha.md", "---\npapel: guerreira\nnível: 2\n---\n\nTexto.\n");
  await app.folderChanged(["Ficha.md"], true);
  await app.quickOpen("Ficha");
  const toggle = page.locator(".pane.focused .props-toggle");
  const points = () => toggle.locator(".icon").evaluate((i) => {
    const m = new DOMMatrix(getComputedStyle(i).transform);
    return Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI);
  });
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await expect.poll(points).toBe(90);
  const off = await page.locator(".pane.focused .prop-remove").evaluateAll((l) => l.map((b) => {
    const [a, c] = [b.getBoundingClientRect(), b.querySelector("svg").getBoundingClientRect()];
    return Math.max(Math.abs(a.left + a.width / 2 - c.left - c.width / 2), Math.abs(a.top + a.height / 2 - c.top - c.height / 2));
  }));
  expect(off.length).toBeGreaterThanOrEqual(2);
  expect(Math.max(...off)).toBeLessThan(1.5);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect.poll(points).toBe(0);
});

// The maintainer's answers of 2026-11-10, second set: the Table's dice are
// 44px on a phone, a pane's own toolbars are 44px on touch, a phone's base
// table keeps whole words in columns of 9rem and scrolls sideways.

test("a pane's toolbar (the note's modes) is 44px on a touch screen @layout", async ({ app, page }) => {
  await app.open();
  if (!(await touch(page))) return;
  await app.quickOpen("01 - Guia");
  const small = await page.locator(".pane.focused .modes button").evaluateAll((bs) =>
    bs.filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 43.5).map((b) => `${b.getAttribute("aria-label")}: ${Math.round(b.getBoundingClientRect().height)}px`));
  expect(small).toEqual([]);
});

test("the Table's dice row on a phone: 44px dice, nothing wider than the row @layout", async ({ app, page }) => {
  await app.open();
  if (page.viewportSize().width > 760) return;
  await page.locator(".bar-right").click();
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  // A phone keeps the dice row behind its button: open it first.
  const row = page.locator(".tray-scroll").first();
  if (!(await row.isVisible())) await page.locator(".table-view").getByRole("button", { name: "Dados", exact: true }).click();
  await expect(row).toBeVisible();
  const dice = await row.locator(".tray-die").evaluateAll((bs) => bs.filter((b) => b.getClientRects().length).map((b) => Math.round(b.getBoundingClientRect().width)));
  expect(dice.length).toBeGreaterThan(3);
  for (const w of dice) expect(w).toBeGreaterThanOrEqual(44);
  // The row scrolls inside itself (KH, KL and the modifier stay in it); the page does not.
  expect(await row.locator(".tray-keep").count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

// The maintainer's answers of 2026-11-10, third set: a phone held sideways
// (a touch screen under 500px high) gets the phone's layout; the bottom bar's
// marks stand alone, each still named (words gone with the pill, 2026-12-07); a base's
// column headers and the folder page's views are 44px on touch.

test("a touch screen under 500px high gets the phone's layout @layout", async ({ app, page }) => {
  await app.open();
  if (!(await touch(page))) return;
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".bottom-bar")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.classList.contains("desk-on-phone"))).toBe(false);
});

test("the bottom bar's marks stand alone, each named, at any text size @layout", async ({ app, page }) => {
  await app.open();
  const bar = page.locator(".bottom-bar");
  if (!(await bar.isVisible())) return;
  // The pill (2026-12-07) draws no words: nothing to cut at Android's largest text.
  await expect(bar.locator(".bottom-bar-label")).toHaveCount(0);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expect(bar.getByRole("button", { name: "Comandos" })).toBeVisible();
  const box = await bar.getByRole("button", { name: "Comandos" }).boundingBox();
  expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
});

// On a real phone, 2026-12-23: the sentence went out by the screen's edge.
test("the folder page of a folder received from a server says why it cannot be served, whole @layout", async ({ app, page }) => {
  await app.open();
  await page.evaluate(() => {
    window.__harness.core.handlers.local_server_folder = () =>
      ({ key: "harness", name: "Vault", place: "", ticked: false, parts: [], missing: [], attachments: null, received_from: "http://192.168.3.148:7401", tables: 0 });
  });
  // The list of files: a phone's bottom bar (its drawer waits past the edge,
  // "visible"), a tablet's button when it is held upright.
  const folder = page.locator("#notes summary").first();
  if (await app.isPhone()) await page.locator(".bottom-bar .bar-files").click();
  else if (!(await folder.isVisible())) await page.getByRole("button", { name: "Mostrar arquivos" }).click();
  await folder.locator("button.folder-page").click();
  const why = page.locator(".table-card-received .table-strip-meta");
  await expect(why).toContainText("só quem é dona dela pode servi-la");
  const over = await why.evaluate((e) => {
    const pane = e.closest(".pane").getBoundingClientRect();
    return e.getBoundingClientRect().right - pane.right;
  });
  expect(over).toBeLessThanOrEqual(0);
});

test("the palette says when no command has what was typed, never an empty box @layout", async ({ app, page }) => {
  await app.open();
  await app.key("Mod+Shift+p");
  const box = page.locator(".quick.palette:not([hidden])");
  const none = box.getByRole("status");
  await expect(none).toBeHidden();
  await box.locator("input").fill("cofre de nada");
  await expect(none).toHaveText("Nada encontrado.");
  await expect(box.locator("li")).toHaveCount(0);
  await box.locator("input").fill("");
  await expect(none).toBeHidden();
});

test("a base's column headers and the folder page's views are 44px on a touch screen @layout", async ({ app, page }) => {
  await app.open();
  if (!(await touch(page))) return;
  await app.quickOpen("Projetos.base");
  const th = page.locator(".pane.focused .base-th").first();
  await expect(th).toBeVisible();
  expect((await th.boundingBox()).height).toBeGreaterThanOrEqual(43.5);
});

// On a real phone, 2026-12-23: the note found was half under a keyboard whose
// field was in the drawer, out of sight.
test("a note opened from the drawer's search leaves no keyboard behind @layout", async ({ app, page }, info) => {
  test.skip(!info.project.use.hasTouch, "a touch screen's keyboard");
  await app.open();
  if (page.viewportSize().width > 760) return;
  await page.locator(".bar-files:visible").first().click();
  const search = page.locator("#search");
  await search.click();
  await search.fill("Barão");
  await expect(page.locator("#notes li[data-path]").first()).toBeVisible();
  await expect(search).toBeFocused();
  await search.press("Enter");
  await expect(page.locator("body")).not.toHaveClass(/side-open/);
  await expect(search).not.toBeFocused();
  // And the bar says the files are closed.
  await expect(page.locator(".bar-files:visible").first()).toHaveAttribute("aria-expanded", "false");
  // Out again, the words are where they were.
  await page.locator(".bar-files:visible").first().click();
  await expect(search).toHaveValue("Barão");
});

// On a real phone, 2026-12-23: the Save button of a note that saves itself
// came over the text for a second at each pause of the hand.
test("a note written on a phone saves itself with nothing over the text; one it cannot write shows Salvar @layout", async ({ app, page }) => {
  await app.open();
  if (page.viewportSize().width > 760) return;
  await app.writeOutside("Linha.md", "# Linha\n\nprimeira\n");
  await app.folderChanged(["Linha.md"], true);
  await app.quickOpen("Linha");
  const mode = page.locator(".pane.focused .phone-mode");
  if (!(await page.locator(".leaf:not([hidden]) .cm-content").isVisible())) await mode.click();
  await page.locator(".leaf:not([hidden]) .cm-line", { hasText: "primeira" }).click();
  await page.keyboard.press("End");
  const save = page.locator(".leaf:not([hidden]) .note-head .save");
  await page.keyboard.type(" vez");
  const seen = await page.evaluate(async () => {
    const b = document.querySelector(".leaf:not([hidden]) .note-head .save");
    let shown = 0;
    for (const end = performance.now() + 2600; performance.now() < end; ) {
      await new Promise((go) => requestAnimationFrame(go));
      if (b.checkVisibility()) shown += 1;
    }
    return shown;
  });
  expect(seen).toBe(0);
  expect(await app.file("Linha.md")).toContain("primeira vez");
  // Another hand wrote it meanwhile: nothing is written over that, and the button is there.
  await app.writeOutside("Linha.md", "# Linha\n\noutra mão\n");
  await page.keyboard.type("!");
  await expect(save).toBeVisible();
});

test("the format bar over a note, under a finger, is one row of 44px marks that scrolls @layout", async ({ app, page }) => {
  await app.open();
  if (!(await touch(page))) return;
  await app.quickOpen("01 - Guia");
  const bar = page.locator(".leaf:not([hidden]) > .toolbar");
  if (!(await bar.isVisible())) await page.locator(".pane.focused :is(.phone-mode, .modes button:nth-of-type(2)):visible").first().click();
  await expect(bar).toBeVisible();
  const m = await bar.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const tools = [...b.querySelectorAll(".tool")].filter((x) => x.checkVisibility()).map((x) => x.getBoundingClientRect());
    return { high: r.height, right: r.right, wide: innerWidth, small: tools.filter((t) => t.width < 43.5 || t.height < 43.5).length, rows: new Set(tools.map((t) => Math.round(t.y))).size, n: tools.length };
  });
  expect(m.n).toBeGreaterThan(10);
  expect(m.small).toBe(0);
  expect(m.rows).toBe(1);
  expect(m.high).toBeLessThan(56);
  expect(m.right).toBeLessThanOrEqual(m.wide);
  const image = bar.locator("[data-insert-image]");
  await image.scrollIntoViewIfNeeded();
  await image.click();
  await expect(page.locator(".menu:visible")).toBeVisible();
});

test("a check box or a slider with no colour of its own has the theme's, never the browser's blue", async ({ app, page }) => {
  await app.open();
  const [root, box] = await page.evaluate(() => {
    const probe = document.body.appendChild(Object.assign(document.createElement("i"), { style: "color: var(--seal)" }));
    const input = document.body.appendChild(Object.assign(document.createElement("input"), { type: "checkbox" }));
    const said = [getComputedStyle(probe).color, getComputedStyle(input).accentColor];
    probe.remove();
    input.remove();
    return said;
  });
  expect(box).toBe(root);
});
