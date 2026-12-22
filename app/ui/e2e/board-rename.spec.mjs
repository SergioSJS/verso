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

// The review of 2026-12-22: the same rename made in another window. The
// server tells it (`folder-changed` with `moved`), then the old name's room
// closes: the tab goes to the new name and nothing is said to be gone.
test("a board renamed in another window: the tab follows it, and the list has the new name @layout", async ({ app, page }, info) => {
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.asServer = true;
  });
  await app.writeOutside("Cena.canvas", BOARD);
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  const said = [];
  await page.exposeFunction("__saidNow", (s) => said.push(s));
  await page.evaluate(() => new MutationObserver(() => window.__saidNow(document.getElementById("status")?.textContent ?? "")).observe(document.getElementById("status"), { childList: true, characterData: true, subtree: true }));
  await page.evaluate(async () => {
    await window.__harness.core.rename("Cena.canvas", "Fortaleza.canvas");
    const index = { indexed: 0, unchanged: 0, removed: 0, placeholders: 0, problems: [], unwatched: null, unindexed: null };
    await window.__harness.emit("folder-changed", { key: "harness", changed: ["Fortaleza.canvas"], removed: ["Cena.canvas"], moved: [{ from: "Cena.canvas", to: "Fortaleza.canvas" }], listing: true, index });
    await window.__harness.emit("collab-closed", { path: "Cena.canvas" });
  });
  await expect(page.locator(".tab-name", { hasText: "Fortaleza" })).toHaveCount(1);
  await app.boardReady();
  await expect(page.locator(".load-failure")).toHaveCount(0);
  await expect(page.locator('#notes li[data-path="Fortaleza.canvas"]')).toHaveCount(1);
  await expect(page.locator('#notes li[data-path="Cena.canvas"]')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(said.filter((s) => /Erro|não encontrado|não foi possível|compartilhado/i.test(s)), `the status line said: ${said.join(" | ")}`).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/board-renamed-elsewhere-${info.project.name}.png` });
});

// The same review: the open board moved to the bin gave "Erro: Arquivo não
// encontrado. (read: …)" over a deletion that went as asked; and nothing
// said who was on it.
test("deleting the open board says who has it open, and no failure", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "the tree's menu is a computer's");
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.asServer = true;
  });
  await app.writeOutside("Cena.canvas", BOARD);
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await page.evaluate(() => window.__harness.rooms.present("Cena.canvas", "Bia"));
  await expect(page.locator("#live-state")).toHaveText("ao vivo, com Bia");
  // As on a server: the room closes before the answer.
  await page.evaluate(() => {
    const internals = window.__TAURI_INTERNALS__;
    const invoke = internals.invoke;
    internals.invoke = async (cmd, args) => {
      if (cmd !== "delete_entry") return invoke(cmd, args);
      const answer = await invoke(cmd, args);
      await window.__harness.emit("collab-closed", { path: args.path });
      await new Promise((r) => setTimeout(r, 300));
      return answer;
    };
  });
  const said = [];
  await page.exposeFunction("__saidNow", (s) => said.push(s));
  await page.evaluate(() => new MutationObserver(() => window.__saidNow(document.getElementById("status")?.textContent ?? "")).observe(document.getElementById("status"), { childList: true, characterData: true, subtree: true }));
  await page.locator('#notes li[data-path="Cena.canvas"] > button').click({ button: "right" });
  await page.getByRole("menuitem", { name: /lixeira|Apagar/ }).first().click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Aberto agora por: Bia.");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/board-delete-ask-${info.project.name}.png` });
  await dialog.getByRole("button", { name: /lixeira|Apagar/ }).click();
  await expect(page.locator(".tab-name", { hasText: "Cena" })).toHaveCount(0);
  await page.waitForTimeout(600);
  expect(said.filter((s) => /Erro|não encontrado|não foi possível|não pôde/i.test(s)), `the status line said: ${said.join(" | ")}`).toEqual([]);
});

// Deleted in another window: the tab says so in words, never the system's.
test("the open board deleted in another window: the tab and the line say it is gone, in words @layout", async ({ app, page }, info) => {
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.asServer = true;
  });
  await app.writeOutside("Cena.canvas", BOARD);
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await page.evaluate(async () => {
    await window.__harness.core.trash("Cena.canvas");
    const index = { indexed: 0, unchanged: 0, removed: 0, placeholders: 0, problems: [], unwatched: null, unindexed: null };
    await window.__harness.emit("folder-changed", { key: "harness", changed: [], removed: ["Cena.canvas"], moved: [], listing: true, index });
    await window.__harness.emit("collab-closed", { path: "Cena.canvas" });
  });
  await expect(page.locator(".load-failure")).toContainText("foi apagado ou movido");
  await expect(page.locator("#status")).not.toContainText("os error");
  await expect(page.locator("#status")).not.toContainText("Erro");
  await expect(page.locator('#notes li[data-path="Cena.canvas"]')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/board-deleted-elsewhere-${info.project.name}.png` });
});
