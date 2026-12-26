// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The still frame of a video map, made for the players: no list shows it,
// and it goes where its video goes (the maintainer, 2026-12-23).

import { test, expect } from "./fixtures.mjs";

const row = (page, path) => page.locator(`#notes li[data-path="${path}"]`);

test("a video's still is in no list; renamed or deleted, the video takes it along", async ({ app, page }) => {
  await app.open("?vault=empty");
  for (const p of ["caverna.mp4", "caverna.mp4.poster.jpg", "filme.poster.jpg", "Nota.md"]) await app.writeOutside(p, "x");
  await app.folderChanged(["caverna.mp4", "caverna.mp4.poster.jpg", "filme.poster.jpg", "Nota.md"], true);
  await expect(row(page, "caverna.mp4")).toBeVisible();
  // A picture of the same kind of name with no video is a file like any other.
  await expect(row(page, "filme.poster.jpg")).toBeVisible();
  await expect(row(page, "caverna.mp4.poster.jpg")).toHaveCount(0);
  await app.key("Mod+p");
  await page.keyboard.type("caverna");
  await expect(page.locator(".quick-list li")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await row(page, "caverna.mp4").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear" }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("gruta");
  await page.keyboard.press("Enter");
  await expect(row(page, "gruta.mp4")).toBeVisible();
  await expect.poll(() => app.file("gruta.mp4.poster.jpg")).toBe("x");
  expect(await app.file("caverna.mp4.poster.jpg")).toBeNull();
  await expect(row(page, "gruta.mp4.poster.jpg")).toHaveCount(0);
  await row(page, "gruta.mp4").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mover para a lixeira" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Mover para a lixeira" }).click();
  await expect(row(page, "gruta.mp4")).toHaveCount(0);
  expect(await app.file("gruta.mp4.poster.jpg")).toBeNull();
  await expect(row(page, "gruta.mp4.poster.jpg")).toHaveCount(0);
});
