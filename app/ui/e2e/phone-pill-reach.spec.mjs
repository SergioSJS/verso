// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Nothing a finger presses lies under the phone's floating pill (the
// maintainer's variant B, 2026-12-07; css/pill.css). The page runs under the
// pill to the screen's foot, so whatever a view keeps at its foot — a hint,
// a bar of buttons, a banner — has to stand above it, and what scrolls has
// to keep room under its end. Found 2026-12-08: the data diagram's hint and
// its close sat under the pill. This walks every kind of view a phone
// opens, reads each one scrolled to its end, and asks, for every control on
// screen whose centre is at or below the pill's top and within its width,
// whether the point at its centre is the control's own. What pans (a
// diagram's boxes, a board) is left out: a finger moves it from under the
// pill. A board that draws has no pill (phone-pill.spec.mjs), and a phone
// has no verb to view a board as a reader (board/phoneVerbs.ts). Also: every sheet of the right panel has its own close in sight —
// the pill, and with it Painel, steps aside while a drawer is out.

import { expect, test } from "./fixtures.mjs";

test.skip(({ viewport }) => viewport.width > 760, "the pill is a phone's");

const pill = (page) => page.locator("nav.bottom-bar");
const SAMPLE = "Dados de Exemplo/npcs-da-campanha.json";

/** Every scroller at its end, two frames to lay out what that brings. */
async function toEnds(page) {
  await page.evaluate(async () => {
    for (const s of document.querySelectorAll("*")) {
      const o = getComputedStyle(s).overflowY;
      if ((o === "auto" || o === "scroll") && s.scrollHeight > s.clientHeight + 1) s.scrollTop = s.scrollHeight;
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/** The controls the pill takes from the finger, as `view: what (what the point hits)`. */
async function underPill(page, view) {
  await toEnds(page);
  return page.evaluate((view) => {
    const bar = document.querySelector("nav.bottom-bar");
    if (!bar?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return [];
    const p = bar.getBoundingClientRect();
    const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? `.${e.className.trim().split(/\s+/).join(".")}` : ""}${e.getAttribute("aria-label") ? `[${e.getAttribute("aria-label")}]` : ""}`;
    const out = [];
    const controls = document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link], [role=menuitem], [role=switch], [role=checkbox]");
    for (const c of controls) {
      if (c.closest(".bottom-bar")) continue;
      // What pans moves out from under the pill with a finger.
      if (c.closest(".dg-layer, .excalidraw, .board-canvas, svg.graph, .board-token, .board-pin")) continue;
      if (!c.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const r = c.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (y < p.top || y >= innerHeight || x < p.left || x > p.right) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === c || c.contains(hit))) continue;
      out.push(`${view}: ${name(c)} (${hit ? name(hit) : "nothing"})`);
    }
    return out;
  }, view);
}

test("nothing a finger presses lies under the pill, in any view a phone opens @layout", async ({ app, page }) => {
  // Some twenty views, one after the other.
  test.slow();
  // Each view on its own: one that fails leaves the walk going. Asked again
  // for a while: a note whose PDF or picture comes in after it was scrolled
  // is no longer at its end (2026-12-26).
  const softly = expect.configure({ soft: true });
  const check = (view) => softly.poll(() => underPill(page, view), { timeout: 5000 }).toEqual([]);
  await app.open();

  // A long note in reading, and in editing with the keyboard down.
  await app.quickOpen("29 - Verso no Celular");
  await expect(page.locator(".leaf:not([hidden]) .preview").first()).toBeVisible();
  await expect(pill(page)).toBeVisible();
  await check("note, reading");
  await app.key("Mod+e");
  await expect(page.locator(".pane.focused .cm-content").first()).toBeVisible();
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await expect(pill(page)).toBeVisible();
  await check("note, editing");
  await app.key("Mod+e");

  // Sheets, oracles, tables drawn in a note; a base; a folder's page.
  for (const name of ["23 - Fichas", "24 - Oráculos", "22 - Dados e Tabelas", "17 - Diagramas Mermaid", "18 - Documentos e Mídia"]) {
    await app.quickOpen(name);
    await expect(page.locator(".leaf:not([hidden]) .preview").first()).toBeVisible();
    await check(`note ${name}`);
  }
  await app.quickOpen("Projetos");
  await expect(page.locator(".leaf:not([hidden]) .base-host").first()).toBeVisible();
  await check("base");

  // The vault's graph, with and without its controls.
  await app.command("Grafo do cofre");
  await expect(page.locator(".leaf:not([hidden]) .graph-body").first()).toBeVisible();
  await check("graph");

  // A data file as its diagram, the hint still there.
  await app.quickOpen("npcs-da-campanha.json");
  await page.locator(".leaf:visible .data-modes button[data-mode=diagram]").click();
  await expect(page.locator(".leaf:visible .dg-hint")).toBeVisible();
  await check("data diagram");

  // An image and a PDF.
  await app.quickOpen("servidor-primeiro-acesso.png");
  await expect(page.locator(".leaf:not([hidden]) .image-box").first()).toBeVisible();
  await check("image");
  await app.quickOpen("manual-verso.pdf");
  await expect(page.locator(".leaf:not([hidden]) .pdf-scroll").first()).toBeVisible();
  await expect(page.locator(".leaf:not([hidden]) .pdf-scroll canvas").first()).toBeVisible({ timeout: 15_000 });
  await check("pdf");

  // A folder's own page, opened from its row in the file list.
  await pill(page).locator(".bar-files").click();
  await expect(page.locator("body.side-open")).toHaveCount(1);
  await page.locator('#notes summary[data-folder="Campanha Fractal"] button.folder-page').click();
  if (await page.locator("body.side-open").count()) await page.evaluate(() => window.versoBack?.());
  await expect(page.locator("body.side-open")).toHaveCount(0);
  await expect(pill(page)).toBeVisible();
  await check("folder page");

  // Settings and the palette stand over the pill (a note in front).
  await app.quickOpen("00 - Bem-vindo");
  await expect(pill(page)).toBeVisible();
  await app.key("Mod+,");
  await expect(page.locator(".settings-nav-item").first()).toBeVisible();
  await check("settings, its sections");
  await page.locator(".settings-nav-item").first().click();
  await expect(page.locator(".settings-body").first()).toBeVisible();
  await check("settings, a section");
  await page.locator(".settings-close").filter({ visible: true }).first().click();
  await expect(page.locator(".settings-body").first()).toBeHidden();
  await pill(page).locator(".bar-commands").click();
  await expect(page.locator(".quick.palette:not([hidden])")).toBeVisible();
  await check("palette");
  await page.keyboard.press("Escape");
});

test("every sheet of the right panel closes from a button in sight, the pill out of the way meanwhile @layout", async ({ app, page }) => {
  await app.open();
  await app.quickOpen("00 - Bem-vindo");
  const close = page.locator("#right-close");
  const tabs = page.locator("#right-tabs [role=tab]:visible");
  await pill(page).locator(".bar-right").click();
  await expect(page.locator("body.right-open")).toHaveCount(1);
  const names = await tabs.evaluateAll((ts) => ts.map((t) => t.getAttribute("aria-label") ?? t.textContent ?? ""));
  expect(names.length).toBeGreaterThan(3);
  for (let i = 0; i < names.length; i++) {
    if (!(await page.locator("body.right-open").count())) await pill(page).locator(".bar-right").click();
    await tabs.nth(i).click();
    await page.locator("aside.right").evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    await expect(pill(page), names[i]).toBeHidden();
    await expect(close, names[i]).toBeVisible();
    await expect(close).toHaveAccessibleName("Ocultar painel da direita");
    // In reach: the point at its centre is its own.
    const own = await close.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(hit && (hit === b || b.contains(hit)));
    });
    expect(own, names[i]).toBe(true);
    await close.click();
    await expect(page.locator("body.right-open"), names[i]).toHaveCount(0);
    await expect(pill(page)).toBeVisible();
  }
});
