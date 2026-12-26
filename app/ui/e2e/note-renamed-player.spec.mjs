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
  await expect(page.locator(".leaf.veiling > *").first()).toHaveCSS("opacity", "0");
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

// The same play test, the words: what she typed as the name changed was
// dropped, and the next words went to the top of the sheet, where the caret
// had been put.
const renamedWhileWriting = async (app, page, { veil }) => {
  await app.open("?vault=empty");
  await page.evaluate(() => Object.assign(window.__harness.rooms, { up: true, asServer: true }));
  await app.writeOutside(OLD, "# Bia\n\nprimeira linha\n\nultima linha\n");
  await app.folderChanged([OLD], true);
  await app.quickOpen("Bia");
  await app.mode("Editar");
  const text = page.locator(".leaf:not([hidden]) .cm-content");
  await expect(text).toContainText("primeira linha");
  await page.evaluate(() => (window.__harness.rooms.joinDelay = 400));
  await text.getByText("primeira linha").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" e mais");
  await expect.poll(() => page.evaluate((p) => window.__harness.rooms.text(p), OLD)).toContain("primeira linha e mais");
  // The server writes the room, renames the file and closes the room.
  await page.evaluate(([from, to]) => {
    window.__harness.rooms.save(from);
    window.__harness.writeOutside(to, window.__harness.rooms.text(from));
    window.__harness.removeOutside(from);
    window.__harness.rooms.forget(from);
  }, [OLD, NEW]);
  await page.keyboard.type(" durante");
  await page.evaluate((p) => window.__harness.emit("collab-closed", { path: p }), OLD);
  await page.keyboard.type(" a troca");
  if (veil) {
    await page.evaluate((index) => window.__harness.emit("folder-changed", { key: "harness", changed: [], removed: [], moved: [], listing: true, index }), index);
    await page.keyboard.type(" do nome");
  }
  await page.evaluate(([from, to, index]) => void window.__harness.emit("folder-changed", { key: "harness", changed: [to], removed: [from], moved: [{ from, to }], listing: true, index }), [OLD, NEW, index]);
  await page.keyboard.type(" e depois");
  await expect.poll(() => tabs(page)).toEqual([expect.stringContaining("Beatriz")]);
  await expect(text).toContainText("e depois");
  await page.waitForTimeout(900);
  await page.keyboard.type(" dela.");
  const all = `# Bia\n\nprimeira linha e mais durante a troca${veil ? " do nome" : ""} e depois dela.\n\nultima linha\n`;
  await expect.poll(() => page.evaluate((p) => window.__harness.rooms.text(p), NEW)).toBe(all);
};

test("a note renamed by another while it is written keeps every word, the caret where it was", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "a keyboard's typing");
  await renamedWhileWriting(app, page, { veil: false });
});

test("the words typed while a player's tab waits for the word of the rename are kept too", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "a keyboard's typing");
  await renamedWhileWriting(app, page, { veil: true });
});

test("a room closed under the person writing, its note still there, keeps the words and the caret", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "a keyboard's typing");
  await app.open("?vault=empty");
  await page.evaluate(() => Object.assign(window.__harness.rooms, { up: true, asServer: true }));
  await app.writeOutside(OLD, "# Bia\n\nprimeira linha\n\nultima linha\n");
  await app.folderChanged([OLD], true);
  await app.quickOpen("Bia");
  await app.mode("Editar");
  const text = page.locator(".leaf:not([hidden]) .cm-content");
  await text.getByText("primeira linha").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" e mais");
  await expect.poll(() => page.evaluate((p) => window.__harness.rooms.text(p), OLD)).toContain("primeira linha e mais");
  await page.evaluate((p) => {
    window.__harness.rooms.save(p);
    window.__harness.rooms.forget(p);
    window.__harness.rooms.joinDelay = 400;
    void window.__harness.emit("collab-closed", { path: p });
  }, OLD);
  await page.keyboard.type(" durante");
  await page.waitForTimeout(900);
  await page.keyboard.type(" e depois.");
  await expect.poll(() => page.evaluate((p) => window.__harness.rooms.text(p), OLD)).toBe("# Bia\n\nprimeira linha e mais durante e depois.\n\nultima linha\n");
});
