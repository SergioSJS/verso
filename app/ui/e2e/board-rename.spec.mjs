// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The real-app retest of 2026-11-22: renaming the open board flashed
// "Erro: Arquivo não encontrado. (read: …)". On a server the board's room
// closes as the file leaves its old name, before the rename's answer comes
// back; the tab read the old name again and said the failure. The tab
// follows the rename's answer instead, as a note's does.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "owner", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const BOARD = '{\n\t"nodes":[\n\t\t{"id":"n1","type":"text","text":"Olá","x":0,"y":0,"width":200,"height":80}\n\t],\n\t"edges":[]\n}';

test("renaming the open board in its room says no failure and the tab follows the new name", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "the tree's menu is a computer's");
  await app.open("");
  await page.evaluate(() => (window.__harness.rooms.up = true));
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  await app.writeOutside("Cena.canvas", BOARD);
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  // As on a server: the room of the old name closes before the answer.
  await page.evaluate(() => {
    const internals = window.__TAURI_INTERNALS__;
    const invoke = internals.invoke;
    internals.invoke = async (cmd, args) => {
      if (cmd !== "rename_entry") return invoke(cmd, args);
      const answer = await invoke(cmd, args);
      await window.__harness.emit("collab-closed", { path: args.from });
      await new Promise((r) => setTimeout(r, 300));
      return answer;
    };
  });
  const said = [];
  await page.exposeFunction("__saidNow", (s) => said.push(s));
  await page.evaluate(() => new MutationObserver(() => window.__saidNow(document.getElementById("status")?.textContent ?? "")).observe(document.getElementById("status"), { childList: true, characterData: true, subtree: true }));
  const row = page.locator('#notes li[data-path="Cena.canvas"] > button');
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear" }).click();
  const field = page.locator("#notes input.rename");
  await expect(field).toBeVisible();
  await field.fill("Caverna");
  await field.press("Enter");
  await expect.poll(() => app.files()).toContain("Caverna.canvas");
  await expect(page.locator(".tab-name", { hasText: "Caverna" })).toHaveCount(1);
  await page.waitForTimeout(600);
  expect(said.filter((s) => /Erro|não encontrado|not found/i.test(s)), `the status line said: ${said.join(" | ")}`).toEqual([]);
});

// The scenario test of 2026-11-22: the field showed "Cena.canvas", and
// "Gruta.canvas" typed gave "Gruta.canvas.canvas". The field shows the name
// alone; the extension is kept whether typed or not.
test("a board's rename field shows its name without .canvas, and a typed .canvas is not doubled", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "the tree's menu is a computer's");
  await app.open("");
  await app.writeOutside("Cena.canvas", BOARD);
  await app.folderChanged(["Cena.canvas"], true);
  const rename = async (path) => {
    await page.locator(`#notes li[data-path="${path}"] > button`).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Renomear" }).click();
    const field = page.locator("#notes input.rename");
    await expect(field).toBeVisible();
    return field;
  };
  let field = await rename("Cena.canvas");
  await expect(field).toHaveValue("Cena");
  await field.fill("Gruta.canvas");
  await field.press("Enter");
  await expect.poll(() => app.files()).toContain("Gruta.canvas");
  expect(await app.files()).not.toContain("Gruta.canvas.canvas");
  field = await rename("Gruta.canvas");
  await field.fill("Caverna");
  await field.press("Enter");
  await expect.poll(() => app.files()).toContain("Caverna.canvas");
});
