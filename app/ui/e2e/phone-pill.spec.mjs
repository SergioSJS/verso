// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The phone's bar of verbs as a floating pill (the maintainer's variant B,
// 2026-12-07; css/pill.css, src/screen/pill.ts): five marks without words —
// Arquivos, Buscar, Nova nota, Comandos, Painel — over the page, which runs
// under it to the screen's foot and keeps room for its last line above it;
// the Table's unread count on Painel's mark; out of the way while the
// keyboard, a drawer (the Table's sheet and its composer too) or a board's
// tools hold the foot; solid paper where less transparency is asked; and
// Voltar out of it: Android's Back steps back through the focused pane, and
// the pane's ⋯ keeps Voltar and Avançar. Tagged `@layout`: run at the
// phone's sizes (390 × 844 WebKit, 412 × 915 Chromium with touch); the
// tablet and the desktop draw no pill.

import { expect, test } from "./fixtures.mjs";

const PHONE = "(max-width: 760px), (pointer: coarse) and (max-height: 500px)";
const isPhone = (page) => page.evaluate((m) => matchMedia(m).matches, PHONE);
const pill = (page) => page.locator("nav.bottom-bar");
const items = (page) => pill(page).locator(".bottom-bar-item");

test("the tablet and the desktop draw no pill @layout", async ({ app, page }) => {
  await app.open();
  test.skip(await isPhone(page), "a phone's frame has one");
  await expect(pill(page)).toBeHidden();
});

test.describe("on a phone", () => {
  test.skip(({ viewport }) => viewport.width > 760, "the pill is a phone's");

  test("the pill floats: five marks in their order, named, the page under it, the last line above it @layout", async ({ app, page }) => {
    const text = `${Array.from({ length: 80 }, (_, i) => `Linha ${i + 1} do texto.`).join("\n\n")}\n\nFim do texto.\n`;
    await app.open();
    await app.writeOutside("Longa.md", text);
    await app.folderChanged(["Longa.md"], true);
    await app.quickOpen("Longa");
    await expect(pill(page)).toBeVisible();
    await expect(pill(page)).toHaveAttribute("aria-label", "Ações rápidas");
    // Five, in the bar's order, Voltar out; no word drawn, each named and with its tip.
    await expect(items(page)).toHaveCount(5);
    await expect(pill(page).getByRole("button", { name: "Voltar" })).toHaveCount(0);
    expect(await items(page).evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")))).toEqual(["Arquivos", "Buscar", "Nova nota", "Comandos", "Mostrar painel da direita"]);
    expect(await items(page).evaluateAll((bs) => bs.map((b) => b.title))).toEqual(["Arquivos", "Buscar", "Nova nota", "Comandos", expect.stringMatching(/^Mostrar painel da direita/)]);
    expect(await items(page).evaluateAll((bs) => bs.map((b) => b.innerText.trim()))).toEqual(["", "", "", "", ""]);
    // A finger's target each.
    for (const b of await items(page).all()) {
      const box = await b.boundingBox();
      expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
      expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
    }
    // It floats: clear of the screen's edges, and the page runs under it to the foot.
    const view = page.viewportSize();
    const bar = await pill(page).boundingBox();
    expect(Math.round(view.height - (bar.y + bar.height))).toBe(16);
    expect(Math.round(bar.x)).toBe(14);
    expect(Math.round(view.width - (bar.x + bar.width))).toBe(14);
    const panes = await page.locator(".panes").boundingBox();
    expect(Math.round(panes.y + panes.height)).toBe(view.height);
    // Glass where the engine blurs: a backdrop filter, a background it lets through.
    const look = await pill(page).evaluate((e) => {
      const s = getComputedStyle(e);
      return { blur: s.backdropFilter || s.webkitBackdropFilter || "", radius: parseFloat(s.borderTopLeftRadius) };
    });
    expect(look.blur).toMatch(/blur\(18px\)/);
    expect(look.radius).toBe(28);
    // The note's last line can be read above the pill.
    const sheet = page.locator(".pane.focused .leaf:not([hidden]) .sheet");
    await sheet.evaluate((e) => (e.scrollTop = e.scrollHeight));
    const last = page.locator(".pane.focused .leaf:not([hidden]) .preview p", { hasText: "Fim do texto." });
    await expect(last).toBeVisible();
    await expect.poll(async () => {
      const b = await last.boundingBox();
      return Math.round(b.y + b.height);
    }).toBeLessThanOrEqual(Math.round(bar.y) - 8);
  });

  test.describe("in English", () => {
    test.use({ locale: "en-US" });
    test("the marks are named in English @layout", async ({ app, page }) => {
      await app.open("?lang=en");
      await expect(items(page)).toHaveCount(5);
      expect(await items(page).evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")))).toEqual(["Files", "Search", "New note", "Commands", "Show right panel"]);
      // The ⋯ sheet says each by its word (the top bar waits for a tab: New note opens one).
      await pill(page).getByRole("button", { name: "New note" }).click();
      await page.locator(".pane .phone-tabs").first().click();
      // (The note's own verbs, Rename and the rest, are a grid of their own above.)
      const verbs = page.locator(".phone-sheet-verbs").last().locator(".phone-sheet-verb");
      await expect(verbs).toHaveText(["Files", "Search", "New note", "Commands", "Panel"]);
    });
  });

  test("the Table's unread count sits on Painel's mark, inside the pill @layout", async ({ app, page }) => {
    await app.open();
    await page.evaluate(() => {
      document.body.dataset.tableUnread = "3";
      document.body.style.setProperty("--table-unread", '"3"');
    });
    const panel = pill(page).locator(".bar-right");
    const badge = await panel.evaluate((b) => {
      const s = getComputedStyle(b, "::after");
      const r = b.getBoundingClientRect();
      const bar = b.closest(".bottom-bar").getBoundingClientRect();
      return { content: s.content, top: r.top + parseFloat(s.top), height: parseFloat(s.height), left: r.left + parseFloat(s.left), mid: r.left + r.width / 2, barTop: bar.top, barRight: bar.right };
    });
    expect(badge.content).toBe('"3"');
    expect(badge.top).toBeGreaterThanOrEqual(badge.barTop);
    // On the mark's upper right corner, not the button's.
    expect(badge.left).toBeGreaterThan(badge.mid);
    expect(badge.left).toBeLessThan(badge.mid + 12);
    expect(badge.left).toBeLessThan(badge.barRight);
  });

  test("it steps aside while a drawer is out, and the drawer reaches the foot @layout", async ({ app, page }) => {
    await app.open();
    await pill(page).locator(".bar-files").click();
    await expect(page.locator("body.side-open")).toHaveCount(1);
    await expect(pill(page)).toBeHidden();
    // The drawer down to the foot; its own foot (the gear) in sight.
    const side = await page.locator("aside.side").boundingBox();
    expect(Math.round(side.y + side.height)).toBe(page.viewportSize().height);
    await expect(page.locator(".side-foot-item").last()).toBeVisible();
    // A tap on the page beside it closes it; the pill comes back.
    await page.mouse.click(page.viewportSize().width - 20, 400);
    await expect(page.locator("body.side-open")).toHaveCount(0);
    await expect(pill(page)).toBeVisible();
    await pill(page).locator(".bar-right").click();
    await expect(page.locator("body.right-open")).toHaveCount(1);
    await expect(pill(page)).toBeHidden();
    expect(await page.evaluate(() => window.versoBack?.())).toBe(true);
    await expect(pill(page)).toBeVisible();
  });

  test("the Table's sheet and its composer: the pill is out of the way, the composer at the sheet's foot @layout", async ({ app, page }) => {
    await app.open();
    await page.evaluate(() => {
      const t = window.__harness.table;
      t.role = "owner";
      t.up = true;
    });
    await pill(page).locator(".bar-right").click();
    await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
    const compose = page.getByRole("textbox", { name: "Mensagem para a mesa" });
    await expect(compose).toBeVisible();
    await expect(pill(page)).toBeHidden();
    await compose.click();
    await expect(compose).toBeFocused();
    await expect(pill(page)).toBeHidden();
    // The composer is the sheet's foot, not under any glass.
    const field = await compose.boundingBox();
    expect(field.y + field.height).toBeLessThanOrEqual(page.viewportSize().height);
  });

  test("the keyboard up: the pill steps aside while a field types on a touch screen @layout", async ({ app, page }) => {
    await app.open();
    await app.quickOpen("04 - Escrevendo");
    await app.key("Mod+e");
    const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
    const editor = page.locator(".pane.focused .cm-content").first();
    await editor.click();
    await expect(editor).toBeFocused();
    if (!coarse) {
      // A keyboard of its own (no touch screen): the pill stays.
      await expect(pill(page)).toBeVisible();
      return;
    }
    await expect(page.locator(".key-bar")).toBeVisible();
    await expect(pill(page)).toBeHidden();
    await page.locator(".key-bar").getByRole("button", { name: "Esconder o teclado" }).click();
    await expect(editor).not.toBeFocused();
    await expect(pill(page)).toBeVisible();
  });

  test("a board that draws keeps its tools at the foot: no pill there @layout", async ({ app, page }) => {
    await app.open();
    await app.writeOutside("Mesa.canvas", '{\n\t"nodes":[\n\t\t{"id":"a","type":"text","text":"Alfa","x":0,"y":0,"width":300,"height":120}\n\t],\n\t"edges":[]\n}');
    await app.folderChanged(["Mesa.canvas"], true);
    await app.quickOpen("Mesa");
    await app.boardReady();
    await expect(page.locator(".board-canvas .App-toolbar")).toBeVisible();
    await expect(pill(page)).toBeHidden();
  });

  test("Back steps back through the pane's history before it leaves the app; ⋯ keeps Voltar and Avançar @layout", async ({ app, page }) => {
    await app.open();
    await app.quickOpen("01 - Guia");
    await app.quickOpen("02 - Links");
    const front = page.locator(".pane.focused .phone-title-name");
    await expect(front).toContainText("02 - Links");
    // The pane's ⋯: Voltar there, Avançar not yet.
    await page.locator(".pane.focused .pane-fold").click();
    const menu = page.locator(".menu:not([hidden])");
    await expect(menu.getByRole("menuitem", { name: /^Voltar/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /^Avançar/ })).toHaveCount(0);
    // Back closes the menu first, and only that.
    expect(await page.evaluate(() => window.versoBack?.())).toBe(true);
    await expect(menu).toHaveCount(0);
    await expect(front).toContainText("02 - Links");
    // Then a drawer before the history.
    await pill(page).locator(".bar-files").click();
    await expect(page.locator("body.side-open")).toHaveCount(1);
    expect(await page.evaluate(() => window.versoBack?.())).toBe(true);
    await expect(page.locator("body.side-open")).toHaveCount(0);
    await expect(front).toContainText("02 - Links");
    // Nothing open: a step back in the pane.
    expect(await page.evaluate(() => window.versoBack?.())).toBe(true);
    await expect(front).toContainText("01 - Guia");
    // And forward from the ⋯.
    await page.locator(".pane.focused .pane-fold").click();
    await menu.getByRole("menuitem", { name: /^Avançar/ }).click();
    await expect(front).toContainText("02 - Links");
  });
});

test.describe("on an Android phone", () => {
  test.skip(({ viewport }) => viewport.width > 760, "the pill is a phone's");
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  test("the pill stands higher, clear of the gesture handle @layout", async ({ app, page }) => {
    await app.open();
    await expect(pill(page)).toBeVisible();
    const bar = await pill(page).boundingBox();
    expect(Math.round(page.viewportSize().height - (bar.y + bar.height))).toBe(24);
  });
});

test.describe("less transparency asked", () => {
  test.skip(({ viewport }) => viewport.width > 760, "the pill is a phone's");
  test("the pill is the bar's paper, solid @layout", async ({ app, page, browserName }) => {
    test.skip(browserName !== "chromium", "the media feature is emulated through Chromium's DevTools protocol");
    await app.open();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
    await expect.poll(() => page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
    const look = await pill(page).evaluate((e) => {
      const s = getComputedStyle(e);
      const probe = document.createElement("div");
      probe.style.color = "var(--paper-2)";
      e.append(probe);
      const paper = getComputedStyle(probe).color;
      probe.remove();
      return { filter: s.backdropFilter, background: s.backgroundColor, paper };
    });
    expect(look.filter).toBe("none");
    expect(look.background).toBe(look.paper);
    await cdp.detach();
  });
});
