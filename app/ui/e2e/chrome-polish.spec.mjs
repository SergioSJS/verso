// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The frame gives the room back (the maintainer's decisions of 2026-11-20
// on the space audit; ADR 0076, "The chrome gives the room back"): a pane
// with one tab keeps its tab bar (2026-12-10) unless the setting hides it,
// its tools ending the tab's header row then; a
// note's header is one row, no row under it for properties it has not; up to 1100 px the
// file list and the ribbon are a drawer; focus mode; the board's foot; a
// centred column. Every hide has its way back, tested here.

import { test, expect } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";

const desktop = (info) => ["chromium", "webkit"].includes(info.project.name);
const NOTE = ["# Mesa", "", ...Array.from({ length: 40 }, (_, i) => `Linha ${i + 1} da mesa, com palavras bastantes para uma linha inteira de texto corrido.\n`)].join("\n");

async function longNote(app, path = "Comece aqui.md") {
  await app.writeOutside(path, NOTE);
  await app.folderChanged([path], true);
}

const order = (page, sel) => page.locator(sel).evaluateAll((bs) => bs.filter((b) => b.getClientRects().length > 0).map((b) => b.getAttribute("aria-label") || b.title));

/** Settings › Editor › "Hide the tab bar with a single tab", flipped. */
async function flipHideOneTab(app, page) {
  await app.key("Mod+,");
  await page.locator(".settings-nav-item", { hasText: "Editor" }).click();
  await page.locator(".setting", { has: page.locator(".setting-title", { hasText: /^Esconder a barra de abas com uma aba só$/ }) }).locator("label.switch").click();
  await page.keyboard.press("Escape");
}

// The maintainer, 2026-12-10: a tab dragged to the side left a tab alone in
// each pane, and both bars went.
test("the tab bar stays with one tab: alone, in each pane of a split, and after the second pane closes", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await page.setViewportSize({ width: 1440, height: 900 });
  // Kept from before the bar stayed: the old default, in everyone's storage.
  await page.addInitScript(() => {
    if (!localStorage.getItem("verso.settings")) localStorage.setItem("verso.settings", JSON.stringify({ oneTabBar: false }));
  });
  await app.open();
  await app.quickOpen("00 - Bem-vindo");
  const panes = page.locator(".pane");
  const whole = async (n) => {
    await expect(panes).toHaveCount(n);
    for (let i = 0; i < n; i++) {
      await expect(panes.nth(i).locator("> .tabs")).toBeVisible();
      await expect(panes.nth(i).locator("> .tabs .tab")).toHaveCount(1);
      await expect(panes.nth(i).locator("> .tabs .pane-tools")).toBeVisible();
    }
    await expect(page.locator(".leaf-head .pane-tools")).toHaveCount(0);
  };
  await whole(1);
  // A second tab, dragged to the right half: a pane of its own.
  await app.tabMenu();
  await page.getByRole("menuitem", { name: "Duplicar aba" }).click();
  const tabs = page.locator(".pane .tab");
  await expect(tabs).toHaveCount(2);
  const from = await tabs.nth(1).boundingBox();
  const body = await page.locator(".pane-body").first().boundingBox();
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 60, { steps: 5 });
  await page.mouse.move(body.x + body.width - 40, body.y + body.height / 2, { steps: 10 });
  await page.mouse.up();
  await whole(2);
  // Its tab's × closes the pane with it; the other keeps its bar.
  await panes.nth(1).locator(".tab").hover();
  await panes.nth(1).locator(".tab .tab-close").click();
  await whole(1);
});

test("with the bar hidden for one tab, by the setting: its tools end the header row in the bar's order, and a second tab brings the bar back", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await app.open();
  const bar = page.locator(".pane.focused > .tabs");
  // The bar's own tools, in its order, before any tab.
  const before = await order(page, ".pane.focused > .tabs .pane-tools > button");
  await app.quickOpen("00 - Bem-vindo");
  await expect(bar).toBeVisible();
  await flipHideOneTab(app, page);
  await expect(bar).toBeHidden();
  const head = page.locator(".pane.focused .leaf:not([hidden]) .leaf-head");
  await expect(head.locator(".pane-tools")).toBeVisible();
  expect(await order(page, ".pane.focused .leaf:not([hidden]) .leaf-head .pane-tools > button")).toEqual(before);
  // One row: the title, the modes and the tools share their middle line.
  // Read together once the title's face has come: the title is drawn first
  // in the fallback face, on one line, and wraps to two when Fraunces
  // arrives; read one by one, the title's middle could be the first line's
  // and the modes' the second's (19.8 px apart, WebKit, 2026-11-24).
  const mids = await head.evaluate(async (h) => {
    h.querySelector(".note-title").getBoundingClientRect();
    await document.fonts.ready;
    const mid = (sel) => {
      const b = h.querySelector(sel).getBoundingClientRect();
      return b.y + b.height / 2;
    };
    return { title: mid(".note-title"), modes: mid(".modes"), tools: mid(".pane-tools") };
  });
  expect(Math.abs(mids.modes - mids.title)).toBeLessThan(14);
  expect(Math.abs(mids.tools - mids.title)).toBeLessThan(14);
  // Back and forward: the top row's, for the focused pane (2026-12-06).
  await app.quickOpen("01 - Guia");
  await expect(bar).toBeHidden();
  await page.locator("#nav-back").click();
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .note-title")).toContainText("Bem-vindo");
  // A second tab: the bar comes back, with its tools.
  await page.locator(".pane.focused .leaf:not([hidden]) .leaf-head .pane-tools .pane-new").click();
  await expect(bar).toBeVisible();
  await expect(bar.locator(".pane-tools")).toBeVisible();
  await expect(page.locator(".leaf-head .pane-tools")).toHaveCount(0);
  await app.key("Mod+w");
  await expect(bar).toBeHidden();
  await flipHideOneTab(app, page);
  await expect(bar).toBeVisible();
});

test("a note's header is one row: the path only in a subfolder, Add property among its tools while there is none", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await app.open();
  await longNote(app);
  await longNote(app, "Lugares/Sub/Fundo.md");
  await app.quickOpen("Comece aqui");
  const head = page.locator(".pane.focused .leaf:not([hidden]) .note-head");
  await expect(head.locator(".crumbs")).toBeHidden();
  // No properties: no row of theirs, the button among the title's tools.
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .props.empty")).toBeHidden();
  await head.locator(".note-title").hover();
  const add = head.getByRole("button", { name: "Adicionar propriedade" });
  await expect(add).toHaveCSS("opacity", "1");
  await add.click();
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .props .prop.kind-new input").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .props.empty")).toBeHidden();
  // The palette's command opens the new property's row.
  await app.command("Adicionar propriedade");
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .props .prop.kind-new input").first()).toBeFocused();
  await page.keyboard.press("Escape");
  // The row stays at the top while the text scrolls under it, the title smaller.
  const sheet = page.locator(".pane.focused .leaf:not([hidden]) .note-sheet");
  const big = await head.locator(".note-title").evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  await sheet.evaluate((e) => e.scrollTo(0, 600));
  await expect(head).toHaveClass(/stuck/);
  const top = await head.evaluate((e) => e.getBoundingClientRect().top - e.parentElement.getBoundingClientRect().top);
  expect(Math.abs(top)).toBeLessThan(.5);
  expect(await head.locator(".note-title").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeLessThan(big);
  await expect(head.locator(".modes")).toBeVisible();
  // A note in a subfolder shows its path above the title.
  await app.quickOpen("Fundo");
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .note-head .crumbs")).toBeVisible();
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .note-head .crumbs")).toContainText("Sub");
});

test("the pointer over a note's header never moves its text, at the top or in the middle of it, and Add property works from both", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a pointer's hover");
  await app.open();
  await longNote(app);
  await app.quickOpen("Comece aqui");
  const leaf = page.locator(".pane.focused .leaf:not([hidden])");
  const head = leaf.locator(".note-head");
  const sheet = leaf.locator(".note-sheet");
  for (const scroll of [0, 600]) {
    await page.mouse.move(5, 500);
    await sheet.evaluate((e, top) => e.scrollTo(0, top), scroll);
    if (scroll) await expect(head).toHaveClass(/stuck/);
    // The text's place and the scroll at every frame while the pointer
    // comes over the header, crosses its lower edge and leaves.
    await leaf.evaluate((el) => {
      const s = el.querySelector(".note-sheet");
      const p = el.querySelector(".preview");
      const seen = (window.__places = new Set());
      const look = () => {
        seen.add(`${Math.round(p.getBoundingClientRect().top)} ${Math.round(s.scrollTop)} ${s.scrollHeight}`);
        if (window.__places === seen) requestAnimationFrame(look);
      };
      look();
    });
    const r = await head.boundingBox();
    const x = r.x + 60;
    for (const y of [r.y + r.height / 2, r.y + r.height - 2, r.y + r.height + 6, r.y + r.height - 2, r.y + r.height + 14]) {
      await page.mouse.move(x, y, { steps: 3 });
      await page.waitForTimeout(200);
    }
    await page.mouse.move(5, 500);
    await page.waitForTimeout(1000);
    const places = await page.evaluate(() => {
      const all = [...window.__places];
      window.__places = null;
      return all;
    });
    expect(places).toHaveLength(1);
  }
  // From the middle of the text too, the new row opens in sight.
  await head.hover();
  await head.getByRole("button", { name: "Adicionar propriedade" }).click();
  const input = leaf.locator(".props .prop.kind-new input").first();
  await expect(input).toBeFocused();
  await expect
    .poll(async () => {
      const [i, h] = [await input.boundingBox(), await head.boundingBox()];
      return i !== null && h !== null && i.y >= h.y + h.height - 1;
    })
    .toBe(true);
});

test("a wide pane centres the note's column: the row, the properties and the text", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "a width of the window");
  await page.setViewportSize({ width: 1920, height: 1000 });
  await app.open();
  await longNote(app);
  await app.quickOpen("Comece aqui");
  const sheet = page.locator(".pane.focused .leaf:not([hidden]) .note-sheet");
  await expect.poll(async () => {
    const m = await sheet.evaluate((s) => {
      const r = s.getBoundingClientRect();
      const p = s.querySelector(".preview").getBoundingClientRect();
      return { left: p.left - r.left, right: r.right - p.right };
    });
    return Math.abs(m.left - m.right);
  }).toBeLessThan(60);
  const head = await page.locator(".pane.focused .leaf:not([hidden]) .note-head .title-row").boundingBox();
  const text = await page.locator(".pane.focused .leaf:not([hidden]) .preview").boundingBox();
  expect(Math.abs(head.x - text.x)).toBeLessThan(24);
});

test("the properties' lines end where the text does, at every text width, in Reading and in Edit", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a width of the window");
  await page.setViewportSize({ width: 1920, height: 1000 });
  await app.open();
  await app.writeOutside("Larga.md", `---\nestado: rascunho\n---\n\n${"Palavras bastantes para encher a linha inteira do texto. ".repeat(12)}\n`);
  await app.folderChanged(["Larga.md"], true);
  await app.quickOpen("Larga");
  const leaf = page.locator(".pane.focused .leaf:not([hidden])");
  const apart = (text) => leaf.evaluate((el, sel) => Math.abs(el.querySelector(".props").getBoundingClientRect().right - el.querySelector(sel).getBoundingClientRect().right), text);
  // The rows keep the interface's font and size.
  const row = await leaf.locator(".props > .prop").first().evaluate((e) => [getComputedStyle(e).fontFamily, getComputedStyle(document.body).fontFamily, parseFloat(getComputedStyle(e).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize)]);
  expect(row[0]).toBe(row[1]);
  expect(row[2]).toBeCloseTo(0.84, 2);
  for (const [mode, text] of [["Leitura", ".preview p"], ["Editar", ".editor .cm-content"]]) {
    await leaf.locator(".modes button", { hasText: mode }).click();
    await expect(leaf.locator(text).first()).toBeVisible();
    for (const measure of [null, "narrow", "medium", "standard", "large", "full"]) {
      await page.evaluate((m) => (m ? (document.documentElement.dataset.measure = m) : delete document.documentElement.dataset.measure), measure);
      await expect.poll(() => apart(text), `${mode}, ${measure ?? "the theme's"}`).toBeLessThan(1.5);
    }
    await page.evaluate(() => delete document.documentElement.dataset.measure);
    await page.evaluate(() => (document.documentElement.dataset.lineWidth = "narrow"));
    await expect.poll(() => apart(text), `${mode}, a theme's narrow`).toBeLessThan(1.5);
    await page.evaluate(() => delete document.documentElement.dataset.lineWidth);
  }
});

// The maintainer, 2026-12-16 and 17: a line of the text showed between the
// tabs, or the toolbar, and the header, at some zooms of the window. The
// header and the search in the note are outside what scrolls: the text's box
// begins where they end, whatever the size of a pixel.
test("a note's header and its search stand above what scrolls, under the tabs in Reading and under the toolbar in Edit", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await app.open();
  await longNote(app, "Lugares/Sub/Fundo.md");
  await app.quickOpen("Fundo");
  const leaf = page.locator(".pane.focused .leaf:not([hidden])");
  const look = () => leaf.evaluate((el) => {
    const box = (sel) => el.querySelector(sel).getBoundingClientRect();
    const head = el.querySelector(".note-head");
    const sheet = el.querySelector(".note-sheet");
    const over = el.querySelector(".toolbar").offsetHeight > 0 ? box(".toolbar").bottom : el.getBoundingClientRect().top;
    return { inside: sheet.contains(head), above: box(".note-head").top - over, search: box(".note-search").top - box(".note-head").bottom, below: box(".note-sheet").top - box(".note-search").bottom, searchHeight: box(".note-search").height };
  });
  for (const [mode, bar] of [["Leitura", ".verso-reading-search"], ["Editar", ".verso-search-bar"]]) {
    await leaf.locator(".modes button", { hasText: mode }).click();
    await expect(leaf.locator(mode === "Leitura" ? ".preview" : ".editor").first()).toBeVisible();
    await leaf.locator(".note-sheet").evaluate((e) => e.scrollTo(0, 600));
    await expect(leaf.locator(".note-head")).toHaveClass(/stuck/);
    for (const open of [false, true]) {
      if (open) {
        if (mode === "Editar") await leaf.locator(".cm-content").first().focus();
        await app.key("Mod+f");
        await expect(leaf.locator(bar)).toBeVisible();
      }
      const at = await look();
      expect(at.inside, mode).toBe(false);
      expect(Math.abs(at.search), mode).toBeLessThan(0.1);
      expect(Math.abs(at.below), mode).toBeLessThan(0.1);
      if (mode === "Leitura") expect(Math.abs(at.above), mode).toBeLessThan(0.1);
      if (open) expect(at.searchHeight, mode).toBeGreaterThan(20);
      await info.attach(`head-${mode}${open ? "-search" : ""}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    await page.keyboard.press("Escape");
    await expect(leaf.locator(bar)).toHaveCount(0);
  }
});

test("the header getting smaller as the text scrolls, and whole again at its top, never moves the text, with properties or without", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await app.open();
  await app.writeOutside("Sem.md", NOTE);
  await app.writeOutside("Com.md", `---\nestado: rascunho\n---\n\n${NOTE}`);
  await app.folderChanged(["Sem.md", "Com.md"], true);
  for (const name of ["Sem", "Com"]) {
    await app.quickOpen(name);
    const leaf = page.locator(".pane.focused .leaf:not([hidden])");
    await expect(leaf.locator(".note-title")).toHaveText(name);
    const head = leaf.locator(".note-head");
    for (const [mode, text] of [["Leitura", ".preview"], ["Editar", ".editor"]]) {
      await leaf.locator(".modes button", { hasText: mode }).click();
      await expect(leaf.locator(text).first()).toBeVisible();
      // The text's place in the sheet, whatever the scroll.
      const place = () => leaf.evaluate((el, sel) => el.querySelector(sel).getBoundingClientRect().top + el.querySelector(".note-sheet").scrollTop, text);
      const to = (top) => leaf.locator(".note-sheet").evaluate((e, y) => e.scrollTo(0, y), top);
      await to(0);
      await expect(head).not.toHaveClass(/stuck/);
      const before = await place();
      await to(300);
      await expect(head).toHaveClass(/stuck/);
      expect(Math.abs((await place()) - before), `${name}, ${mode}: stuck`).toBeLessThan(1);
      await to(0);
      await expect(head).not.toHaveClass(/stuck/);
      expect(Math.abs((await place()) - before), `${name}, ${mode}: whole again`).toBeLessThan(1);
    }
  }
});

test("up to 1100 px the file list is a drawer with the ribbon at its top, in the ribbon's order; Escape and a click beside close it", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await app.open();
  await page.setViewportSize({ width: 1440, height: 900 });
  const ribbonOrder = await order(page, ".ribbon .ribbon-item");
  expect((await page.locator("aside.side").boundingBox()).x).toBeGreaterThanOrEqual(0);
  for (const width of [1100, 900, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator("aside.side")).toBeHidden();
    await expect(page.locator(".ribbon")).toBeHidden();
    const pane = await page.locator(".pane").first().boundingBox();
    expect(pane.x, `${width} px: the work takes the window's width`).toBeLessThan(2);
    await page.locator("#toggle-side").click();
    await expect(page.locator("aside.side")).toBeVisible();
    await expect(page.locator(".ribbon")).toBeVisible();
    await expect(page.locator("#toggle-side")).toHaveAttribute("aria-expanded", "true");
    await page.locator("aside.side").evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    await page.waitForTimeout(250);
    const ribbon = await page.locator(".ribbon").boundingBox();
    const side = await page.locator("aside.side").boundingBox();
    expect(Math.abs(ribbon.x - side.x)).toBeLessThan(2);
    // Under the drawer's top row, where its toggle stays (2026-12-06).
    const topRow = await page.locator("aside.side > .side-top").boundingBox();
    expect(Math.abs(ribbon.y - (topRow.y + topRow.height))).toBeLessThan(2);
    // Its icons wrap with the drawer's width: every one inside it, none scrolled away.
    for (const b of await page.locator(".ribbon .ribbon-item").all()) {
      const r = await b.boundingBox();
      expect(r.x + r.width).toBeLessThanOrEqual(side.x + side.width + 1);
      expect(r.y + r.height).toBeLessThanOrEqual(ribbon.y + ribbon.height + 1);
    }
    expect(await order(page, ".ribbon .ribbon-item")).toEqual(ribbonOrder);
    // A row opens its note and the drawer leaves.
    if (width === 900) {
      await page.locator("#notes").getByText("01 - Guia de Markdown e Sintaxe.md").click();
      await expect(page.locator("aside.side")).toBeHidden();
      await page.locator("#toggle-side").click();
      await expect(page.locator("aside.side")).toBeVisible();
    }
    // A click beside it closes it; Escape from inside it too.
    if (width === 768) {
      await page.locator("#notes button").first().focus();
      await page.keyboard.press("Escape");
      // The focus goes back to the toggle in sight, the top row's.
      await expect(page.locator("#toggle-side")).toBeFocused();
    } else await page.mouse.click(width - 40, 400);
    await expect(page.locator("aside.side")).toBeHidden();
    await expect(page.locator("#toggle-side")).toHaveAttribute("aria-expanded", "false");
    await page.screenshot({ path: info.outputPath(`side-toggle-${width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("aside.side")).toBeVisible();
  await expect(page.locator(".ribbon")).toBeVisible();
  // With the ribbon its own column, one files button: the top row's, over the
  // ribbon (2026-12-06; the ribbon's own was a second one), in sight to bring
  // the list back.
  await expect(page.locator('.ribbon .ribbon-item[data-id="files"]')).toHaveCount(0);
  const files = page.locator("#toggle-side");
  await files.click();
  await expect(page.locator("aside.side")).toBeHidden();
  await expect(files).toBeVisible();
  await expect(files).toHaveAttribute("aria-expanded", "false");
  await page.screenshot({ path: info.outputPath("side-toggle-1440-hidden.png") });
  await files.click();
  await expect(page.locator("aside.side")).toBeVisible();
});

test("focus mode: its keys hide the ribbon, the list, the tabs and the status bar, said in a toast; the corner, the keys and the palette bring them back; kept for the window", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await app.open();
  await app.quickOpen("01 - Guia");
  await app.tabMenu();
  await page.getByRole("menuitem", { name: "Duplicar aba" }).click();
  const chrome = [".ribbon", "aside.side", ".pane.focused > .tabs", ".status-bar"];
  for (const s of chrome) await expect(page.locator(s)).toBeVisible();
  await app.key("Mod+Shift+f");
  for (const s of chrome) await expect(page.locator(s)).toBeHidden();
  await expect(page.locator(".notify-toast", { hasText: "Modo foco ligado" })).toBeVisible();
  const exit = page.locator(".focus-exit");
  await expect(exit).toBeVisible();
  await expect(exit).toHaveAttribute("aria-label", /Sair do modo foco/);
  // The work keeps its header row, its modes in reach.
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .modes")).toBeVisible();
  // Kept for this folder's window.
  await page.reload();
  await page.waitForFunction(() => window.__harness?.ready === true);
  await expect(page.locator(".focus-exit")).toBeVisible();
  await expect(page.locator(".status-bar")).toBeHidden();
  await page.locator(".focus-exit").click();
  for (const s of [".ribbon", "aside.side", ".status-bar"]) await expect(page.locator(s)).toBeVisible();
  await expect(page.locator("#status")).toHaveText("Modo foco desligado");
  // The palette's way.
  await app.command("Modo foco");
  await expect(page.locator(".status-bar")).toBeHidden();
  await app.command("Sair do modo foco");
  await expect(page.locator(".status-bar")).toBeVisible();
});

test("the board's foot: no undo, redo or ? of Excalidraw's, and the line of what to do leaves after its 6 s", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await furnish(app, { seat: "owner" });
  for (const sel of [".undo-redo-buttons", ".help-icon"]) await expect(page.locator(`.board-canvas ${sel}`)).toBeHidden();
  // The board's own Desfazer is in its row.
  await expect(page.getByTestId("board-play-undo").or(page.locator('[data-testid="board-scene-bar-more"]')).first()).toBeVisible();
  await app.railMode("notes");
  const hint = page.locator(".board-edit-foot .board-edit-hint").first();
  await expect(hint).toBeVisible();
  await page.waitForTimeout(6800);
  await expect(hint).toBeHidden();
  // A new mode says its line again.
  await app.railMode("tokens");
  await expect(page.locator(".board-edit-foot .board-edit-hint").first()).toBeVisible();
});

test("a phone shows the note's title once, in its top bar; the title's tools are in the ⋯ sheet, in the row's order @layout", async ({ app, page }, info) => {
  test.skip(!info.project.name.startsWith("phone"), "a phone");
  await app.open();
  await app.quickOpen("00 - Bem-vindo");
  await expect(page.locator(".pane.focused .phone-title-name")).toContainText("00 - Bem-vindo ao Verso");
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .note-title")).toBeHidden();
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .note-head")).toBeHidden();
  await page.locator(".pane.focused .phone-title").click();
  const verbs = page.locator(".phone-sheet .phone-sheet-note .phone-sheet-verb");
  await expect(verbs.first()).toBeVisible();
  const ids = await verbs.evaluateAll((bs) => bs.map((b) => b.dataset.verb));
  const want = ["sticker", "rename", "cover", "bookmark", "access", "property"].filter((v) => ids.includes(v));
  expect(ids).toEqual(want);
  expect(ids).toContain("bookmark");
  expect(ids).toContain("property");
  await page.locator('.phone-sheet [data-verb="bookmark"]').click();
  await expect(page.locator(".phone-sheet")).toHaveCount(0);
});

test("split view at 1440, the bar hidden for one tab: each pane's one tab puts its tools in its own row; the tabs' menu opens over both", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "a width of the window");
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
  await app.quickOpen("00 - Bem-vindo");
  await flipHideOneTab(app, page);
  await app.key("Mod+\\");
  await app.quickOpen("01 - Guia");
  const panes = page.locator(".pane");
  await expect(panes).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await expect(panes.nth(i).locator("> .tabs")).toBeHidden();
    await expect(panes.nth(i).locator(".leaf:not([hidden]) .leaf-head .pane-tools")).toBeVisible();
  }
  const a = await panes.nth(0).locator(".leaf:not([hidden]) .leaf-head").boundingBox();
  const b = await panes.nth(1).locator(".leaf:not([hidden]) .leaf-head").boundingBox();
  expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1);
  // The ⋯ of the tabs, from the left pane's row: its menu on top of everything.
  // (The pane's one ⋯, beside its "+", 2026-12-06.)
  await panes.nth(0).locator(".leaf:not([hidden]) .leaf-head .pane-tools button[aria-haspopup='menu']").filter({ visible: true }).first().click();
  const menu = page.locator(".menu").last();
  await expect(menu).toBeVisible();
  const on = await menu.evaluate((m) => {
    const r = m.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + 10);
    return Boolean(at && m.contains(at));
  });
  expect(on).toBe(true);
  await page.keyboard.press("Escape");
});

// The real-app retest of 2026-11-22: on a board, Ctrl+Shift+F opened the
// board's search (Excalidraw takes ⌘F with Shift too) instead of focus mode.
test("on a board, focus mode's keys are focus mode, not the board's search", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a computer's window");
  await furnish(app);
  // The keys on the board itself, as after a click on it.
  await page.locator(".board-tokens-mode").first().focus();
  await app.key("Mod+Shift+f");
  await expect(page.locator(".status-bar")).toBeHidden();
  // The board's search field did not take the keys.
  expect(await page.evaluate(() => document.activeElement instanceof HTMLInputElement)).toBe(false);
  await page.locator(".focus-exit").click();
  await expect(page.locator(".status-bar")).toBeVisible();
});
