// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The switcher opened before a file came to the folder (a server's list
// still on its way, another person's new note): its list stayed as it was
// until another letter was typed, and one with nothing in it was an empty
// box (the play test of 2026-12-22). It says nothing was found, and the file
// takes its place in the list as it comes, the chosen line still chosen.

import { expect, test } from "./fixtures.mjs";

test("a file that comes while the switcher is open is listed, and the choice stays", async ({ app, page }) => {
  await app.open("?vault=empty");
  await app.key("Mod+p");
  await page.getByRole("combobox", { name: "Abrir…" }).fill("zqfaro");
  const quick = page.locator(".quick:not([hidden])");
  const names = () => quick.locator(".quick-list li > button > span:not(.path)").allTextContents();
  await expect(quick.locator(".quick-none")).toHaveText("Nada encontrado.");
  await app.writeOutside("Zqfarol velho.md", "# Zqfarol velho\n");
  await app.folderChanged(["Zqfarol velho.md"], true);
  await expect.poll(names).toEqual(["Zqfarol velho"]);
  await expect(quick.locator(".quick-none")).toBeHidden();
  await app.writeOutside("Zqfarol novo.md", "# Zqfarol novo\n");
  await app.folderChanged(["Zqfarol novo.md"], true);
  await expect.poll(names).toEqual(["Zqfarol novo", "Zqfarol velho"]);
  await expect(quick.locator(".quick-list li.selected")).toContainText("Zqfarol velho");
  await page.keyboard.press("Enter");
  await expect(page.locator(".tab[aria-selected='true']")).toContainText("Zqfarol velho");
});

test("a folder with no note says so until its first one comes", async ({ app, page }) => {
  await app.open("?vault=empty");
  await expect(page.locator("#status")).toHaveText("Nenhuma nota");
  await app.writeOutside("Zqfarol.md", "# Zqfarol\n");
  await app.folderChanged(["Zqfarol.md"], true);
  // A player given their first files read "Nenhuma nota" for good (2026-12-22).
  await expect(page.locator("#status")).toHaveText("1 nota em dia");
});
