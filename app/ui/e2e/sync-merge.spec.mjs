// Walkthrough, section 10, step 7: a note edited offline on two devices is
// merged by block (ADR 0122). The harness has no server and merges
// nothing: a test says a merge as the host would — the log's line, the
// list, the view and the undo — and checks what the window shows of it.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], log: [], last: "2026-11-15T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null, cloud_only: [] };

const MERGE = { id: 7, path: "Sessao.md", at: "2026-11-15T12:00:00Z", here: 2, there: 1, conflicts: 1, by: "Ana, MacBook", undone: null };

const VIEW = {
  merge: MERGE,
  base: "# Sessao\n\num\n\ndois\n",
  current: true,
  pieces: [
    { text: "# Sessao\n\n", origin: null },
    { text: "um, daqui\n", origin: "here" },
    { text: "\n", origin: null },
    { text: "> [!conflict] Os dois lados mudaram isto\n> **No servidor — Ana, MacBook**\n>\n> dois B\n>\n> **Neste aparelho — Mac**\n>\n> dois A\n", origin: "conflict" },
  ],
};

async function openSync(app) {
  await app.key("Mod+,");
  await app.page.locator(".settings-nav-item", { hasText: "Sincronizar" }).click();
}

test("a merge by block is said in the log, seen piece by piece and undone", async ({ app }) => {
  await app.open();
  const log = [
    { at: "2026-11-15T12:00:00Z", what: "merged", path: "Sessao.md", other: null, by: "Ana", device: "MacBook", merge: { id: 7, here: 2, there: 1, conflicts: 1 }, why: null },
    { at: "2026-11-15T11:59:00Z", what: "conflict", path: "Mapa.canvas", other: "Mapa (conflito, Mac, 2026-11-15 11.59).canvas", by: null, device: null, merge: null, why: "no_base" },
  ];
  await app.page.evaluate(
    ({ st, merge, view }) => {
      const h = window.__harness.core.handlers;
      let undone = false;
      h.folder_sync = () => st;
      h.folder_sync_merges = () => [undone ? { ...merge, undone: "2026-11-15T12:05:00Z" } : merge];
      h.folder_sync_merge_view = () => view;
      h.folder_sync_merge_undo = () => {
        undone = true;
        return "Sessao (conflito, Mac, 2026-11-15 12.05).md";
      };
    },
    { st: { ...SYNCED, log }, merge: MERGE, view: VIEW },
  );
  await app.emit("sync-status", { ...SYNCED, log });
  await openSync(app);

  // The section lists the merge, its counts and the conflict box it left.
  const item = app.page.locator(".sync-merge", { hasText: "Sessao.md" });
  await expect(app.page.getByRole("heading", { name: "Juntadas por bloco" })).toBeVisible();
  await expect(item).toContainText("2 trechos daqui, 1 do servidor.");
  await expect(item).toContainText("com a versão de Ana, MacBook");
  await expect(item.locator(".sync-merge-conflict")).toContainText("quadro “conflito”");

  // The log says the counts, and why a copy was made all the same.
  await app.page.locator(".sync-history > summary").click();
  await expect(app.page.locator('.sync-ledger li[data-what="merged"]')).toContainText("por bloco: 2 daqui, 1 do servidor, 1 em conflito");
  await expect(app.page.locator('.sync-ledger li[data-what="conflict"]')).toContainText("sem a versão de antes guardada neste aparelho");

  // See what was merged: each changed piece under its side, the rest folded.
  const see = item.getByRole("button", { name: "Ver o que foi juntado" });
  await see.click();
  await expect(see).toHaveAttribute("aria-expanded", "true");
  await expect(item.locator('.sync-merge-piece[data-origin="here"] .sync-merge-from')).toHaveText("Daqui");
  await expect(item.locator('.sync-merge-piece[data-origin="conflict"]')).toContainText("dois B");
  await expect(item.locator(".sync-merge-same").first()).toContainText("sem mudança");

  // Undo asks, then the merge is said undone.
  await item.getByRole("button", { name: "Desfazer a junção" }).click();
  await app.page.getByRole("alertdialog").getByRole("button", { name: "Desfazer a junção" }).click();
  await expect.poll(() => app.calls("folder_sync_merge_undo").then((c) => c.map((a) => a.id))).toEqual([7]);
  await expect(app.page.locator(".sync-merge", { hasText: "Sessao.md" })).toContainText("Desfeita em");
  await expect(app.page.locator(".sync-merge", { hasText: "Sessao.md" }).getByRole("button", { name: "Desfazer a junção" })).toHaveCount(0);
});

test("a note changed since its merge offers no undo, and says why", async ({ app }) => {
  await app.open();
  await app.page.evaluate(
    ({ st, merge, view }) => {
      const h = window.__harness.core.handlers;
      h.folder_sync = () => st;
      h.folder_sync_merges = () => [merge];
      h.folder_sync_merge_view = () => ({ ...view, current: false });
    },
    { st: SYNCED, merge: { ...MERGE, conflicts: 0 }, view: VIEW },
  );
  await app.emit("sync-status", SYNCED);
  await openSync(app);
  const item = app.page.locator(".sync-merge", { hasText: "Sessao.md" });
  await item.getByRole("button", { name: "Ver o que foi juntado" }).click();
  await expect(item).toContainText("A nota mudou depois da junção");
  await expect(item.getByRole("button", { name: "Desfazer a junção" })).toHaveCount(0);
  // On a phone, the buttons stay in reach.
  await app.page.setViewportSize({ width: 390, height: 844 });
  const open = item.getByRole("button", { name: "Abrir a nota" });
  await open.scrollIntoViewIfNeeded();
  await expect(open).toBeInViewport();
});
