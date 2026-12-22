// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play test of 2026-12-22 on a real server: the game master renamed the
// sheet a player was writing in, and her tab turned into "Sem acesso", with
// "a aba foi junto" said under it. The list without the old name came before
// the word of the rename, and the window took it for an access withdrawn.
// Now the tab waits a moment for that word, showing nothing meanwhile; a file
// truly withdrawn still leaves it.

import { test, expect } from "./fixtures.mjs";

const OLD = "Mundo/Bia.md";
const NEW = "Mundo/Beatriz.md";
const index = { indexed: 0, unchanged: 0, removed: 0, placeholders: 0, problems: [], unwatched: null, unindexed: null };

const seated = async (app, page) => {
  await app.open("?vault=empty&table=player");
  await app.writeOutside(OLD, "# Bia\n\nbatedora zqmarca\n");
  await app.writeOutside("Mundo/Ata.md", "# Ata\n");
  await page.evaluate((paths) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    for (const path of paths) c.notes.set(path, { path, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, [OLD, NEW, "Mundo/Ata.md"]);
  await app.folderChanged([OLD, "Mundo/Ata.md"], true);
  await app.quickOpen("Bia");
  await expect(page.locator(".leaf:not([hidden])")).toContainText("zqmarca");
};
const tabs = (page) => page.locator(".tab-list .tab").allTextContents();

test("a sheet renamed by another while a player has it open: her tab goes with it, though the list came first", async ({ app, page }) => {
  await seated(app, page);
  // The old name gone from the list, the word of the rename not here yet.
  await page.evaluate(([from, to]) => {
    window.__harness.writeOutside(to, "# Bia\n\nbatedora zqmarca\n");
    window.__harness.removeOutside(from);
  }, [OLD, NEW]);
  await page.evaluate((index) => window.__harness.emit("folder-changed", { key: "harness", changed: [], removed: [], moved: [], listing: true, index }), index);
  // Nothing of the file shows while it waits.
  await expect(page.locator(".leaf.veiling")).toHaveCount(1);
  await expect(page.getByText("zqmarca").first()).toBeHidden();
  await page.evaluate(([from, to, index]) => window.__harness.emit("folder-changed", { key: "harness", changed: [to], removed: [from], moved: [{ from, to }], listing: true, index }), [OLD, NEW, index]);
  await expect.poll(() => tabs(page)).toEqual([expect.stringContaining("Beatriz")]);
  await expect(page.locator(".leaf:not([hidden])")).toContainText("zqmarca");
  await page.waitForTimeout(2500);
  await expect(page.locator(".leaf.unshared")).toHaveCount(0);
  await expect(page.locator(".leaf:not([hidden])")).toContainText("zqmarca");
});

test("a file withdrawn from a player still leaves its tab, also right after a rename", async ({ app, page }) => {
  await seated(app, page);
  await page.evaluate(([from, to, index]) => {
    window.__harness.writeOutside(to, "# Bia\n\nbatedora zqmarca\n");
    window.__harness.removeOutside(from);
    return window.__harness.emit("folder-changed", { key: "harness", changed: [to], removed: [from], moved: [{ from, to }], listing: true, index });
  }, [OLD, NEW, index]);
  await expect.poll(() => tabs(page)).toEqual([expect.stringContaining("Beatriz")]);
  // Withdrawn while the tab is still arriving at its new name.
  await page.evaluate(([to, index]) => {
    window.__harness.removeOutside(to);
    return window.__harness.emit("folder-changed", { key: "harness", changed: [], removed: [to], moved: [], listing: true, index });
  }, [NEW, index]);
  await expect(page.locator(".leaf.unshared")).toHaveCount(1, { timeout: 5000 });
  await expect(page.getByText("zqmarca")).toHaveCount(0);
  expect((await tabs(page)).join()).toContain("Sem acesso");
});
