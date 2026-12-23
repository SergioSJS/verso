// A board another tool wrote (a script, a generator) is out of its room until
// it is in Obsidian's layout (ADR 0057 point 13): a line over it says so, with
// the way out (leaves/boardRelayout.ts, the play test of 2026-12-22).

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const BOARD = "Praça.canvas";
/** Valid JSON Canvas in the layout a script writes. */
const MADE = JSON.stringify({ nodes: [{ id: "a", type: "text", text: "Alfa", x: 0, y: 0, width: 250, height: 60 }], edges: [] }, null, 2);

async function opened(app, page, live) {
  await app.open();
  if (live) {
    await page.evaluate(() => (window.__harness.rooms.up = true));
    await page.evaluate((st) => {
      window.__harness.core.handlers.folder_sync = () => st;
    }, SYNCED);
    await app.emit("sync-status", SYNCED);
  }
  await app.writeOutside(BOARD, MADE);
  await app.folderChanged([BOARD], true);
  await app.quickOpen("Praça");
  await app.boardReady();
}

test("a board from another tool says it is not live, and goes live once rewritten over its diff @layout", async ({ app, page }) => {
  await opened(app, page, true);
  const bar = page.locator(".board-relayout");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("não está ao vivo");
  expect(await app.calls("collab_join")).toHaveLength(0);
  expect(await app.file(BOARD), "opening writes nothing").toBe(MADE);
  await page.screenshot({ path: test.info().outputPath("bar.png") });

  // The question shows the diff; saying no leaves the file and the line.
  const go = bar.getByRole("button", { name: "Pôr ao vivo…" });
  await go.click();
  const ask = page.getByRole("dialog").filter({ hasText: "Reescrever no layout do Obsidian?" });
  await expect(ask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await expect(bar).toBeVisible();
  expect(await app.file(BOARD)).toBe(MADE);

  await go.click();
  await ask.getByRole("button", { name: "Reescrever e salvar" }).click();
  await expect(bar).toBeHidden();
  await expect.poll(async () => (await app.calls("collab_join")).length).toBe(1);
  await expect(page.locator("#live-state")).toHaveText("ao vivo, só você");
  const now = await app.file(BOARD);
  expect(now).not.toBe(MADE);
  expect(JSON.parse(now).nodes).toEqual(JSON.parse(MADE).nodes);
  await expect(page.locator(".board-card", { hasText: "Alfa" })).toBeVisible();
});

test("a folder of this computer has no room: nothing is said", async ({ app, page }) => {
  await opened(app, page, false);
  await expect(page.locator(".board-relayout")).toBeHidden();
});
