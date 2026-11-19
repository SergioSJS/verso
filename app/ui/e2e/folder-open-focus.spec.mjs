// The focus a folder gives the search when it opens is never taken from
// what the person opened meanwhile (open.ts showFolder, screen/openFocus.ts
// watchPerson). Seen in the server suite's share-board spec in WebKit
// (2026-11-19): the share's folder opened a second time, her ⌘P and the
// board's name went to the switcher while it came in, and at its end the
// search took the focus — her Enter went there and opened the tree's first
// file (Livre.md) instead of the board.

import { test, expect } from "./fixtures.mjs";

test("a name typed in the switcher while the folder opens keeps the focus: Enter opens it, not the search's first row", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "⌘O and ⌘P from a keyboard");
  await app.open("?vault=empty");
  await app.writeOutside("Aaa.md", "# Aaa\n\nprimeira da árvore\n");
  await app.writeOutside("Quadro.md", "# Quadro\n\no que ela quer\n");
  await app.folderChanged(["Aaa.md", "Quadro.md"], true);
  await expect(page.locator('#notes li[data-path="Quadro.md"]')).toBeVisible();

  // The folder opened again (⌘O), its files a moment late, as a server's are.
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    const was = h["list_entries"];
    window.__slowDone = false;
    let once = true;
    h["list_entries"] = (a) => {
      if (!once) return was(a);
      once = false;
      return new Promise((done) => setTimeout(() => {
        done(was(a));
        window.__slowDone = true;
      }, 1500));
    };
  });
  const asked = (await app.calls("list_entries")).length;
  await app.key("Mod+o");
  await expect.poll(async () => (await app.calls("list_entries")).length).toBeGreaterThan(asked);

  // Meanwhile she opens the switcher and types the name.
  await app.key("Mod+p");
  const field = page.getByRole("combobox", { name: "Abrir…" });
  await expect(field).toBeFocused();
  await field.fill("Quadro");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Quadro");

  // The folder is in: the switcher still has her name and the focus.
  await page.waitForFunction(() => window.__slowDone === true);
  await page.waitForTimeout(300);
  await expect(field).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator('.tab[aria-selected="true"]').first()).toContainText("Quadro");
  await expect(page.locator(".tab").filter({ hasText: "Aaa" })).toHaveCount(0);
});
