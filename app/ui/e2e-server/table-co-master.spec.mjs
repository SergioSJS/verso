// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The co-game-master (ADR 0121 item 22, step T9c), as the server's end-to-end
// test: a real `verso serve`, a game master and a player in their own
// browsers. The game master marks the player **Co-mestre** with the switch
// under her rights (by keyboard; on the phone at 390 x 844 with no sideways
// scroll); the player is told her role, is served the hidden note, and still
// changes nothing of the table; unmarked by the same switch, she is a player
// again at once.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, entries, invoke, signedIn, tryInvoke } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

test("the game master marks a player co-game-master by keyboard; she is told, served the hidden note, and turned back into a player by the same switch", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name === "webkit", "the same page as chromium; the phone project runs webkit at 390 x 844");
  test.setTimeout(240_000);
  const tag = `co-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Co-mestre ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Co-mestre ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Livre", text: "# Livre\n\npara todos\n" });
    await invoke(gm, "create_note", { name: "Segredo", text: "# Segredo\n\nso o mestre zqsegredo\n" });
    await invoke(gm, "campaign_make", { root: "" });
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Livre.md"], change: set("see") });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await ana.page.goto(`/?folder=${folder.id}`);
    await expect(ana.page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
    // A player: the hidden note is not there, and she marks no one.
    expect(await entries(ana.page)).not.toContain("Segredo.md");
    const status = await invoke(gm, "campaign_status", {});
    const anaId = status.players.find((p) => p.name === "Ana").id;
    const asked = await tryInvoke(ana.page, "table_rights_set", { root: "", accounts: [anaId], right: "co_master", on: true });
    expect(asked.error, JSON.stringify(asked)).toBeTruthy();

    // The game master's switch, under Ana's rights.
    await gm.evaluate(() => document.body.classList.remove("no-right"));
    await gm.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
    await invoke(gm, "campaign_settings", { root: "", open: true, logMax: null, imageMax: null });
    await gm.getByRole("button", { name: "Abrir a janela da Mesa" }).click();
    const dialog = gm.locator(".campaign-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Ana tem \d de 4 direitos/ }).click({ timeout: 15_000 });
    const sw = dialog.getByRole("switch", { name: "Ana é co-mestre da mesa" });
    await expect(sw).toBeVisible({ timeout: 15_000 });
    await expect(sw).not.toBeChecked();
    // Not one of the four rights: the count stays "n de 4".
    await expect(dialog.getByRole("button", { name: /^Ana tem 0 de 4 direitos/ })).toBeVisible();
    if (info.project.name === "phone") {
      // 390 x 844: the row is a real target and nothing scrolls sideways.
      const row = await sw.locator("xpath=ancestor::label").boundingBox();
      expect(row?.height ?? 0).toBeGreaterThanOrEqual(32);
      expect(await gm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
    }
    const feedback = dialog.locator(".cd-role .cd-feedback");
    await sw.focus();
    await gm.keyboard.press("Space");
    await expect(sw).toBeChecked();
    await expect(feedback).toContainText("Salvo");
    await expect(dialog.locator(".cd-role-badge:not([hidden])")).toHaveText("Co-mestre");

    // Ana is told her role, and is served the hidden note (live, no reload).
    await expect.poll(async () => (await invoke(ana.page, "campaign_status", {})).tables[0].co_master, { timeout: 20_000 }).toBe(true);
    await expect.poll(() => entries(ana.page), { timeout: 20_000 }).toContain("Segredo.md");
    const hers = await tryInvoke(ana.page, "read_note", { path: "Segredo.md" });
    expect(JSON.stringify(hers)).toContain("zqsegredo");
    // She still changes nothing of the table, and deletes nothing.
    for (const [cmd, args] of [
      ["table_rights_set", { root: "", accounts: [anaId], right: "images", on: true }],
      ["campaign_settings", { root: "", open: false, logMax: null, imageMax: null }],
      ["delete_note", { path: "Segredo.md" }],
    ]) {
      const r = await tryInvoke(ana.page, cmd, args);
      expect(r.error, `${cmd}: ${JSON.stringify(r)}`).toBeTruthy();
    }
    expect(await entries(gm)).toContain("Segredo.md");

    // The same switch takes it back: a player again at once.
    await sw.focus();
    await gm.keyboard.press("Space");
    await expect(sw).not.toBeChecked();
    await expect(feedback).toContainText("Salvo");
    await expect(dialog.locator(".cd-role-badge:not([hidden])")).toHaveCount(0);
    await expect.poll(async () => (await invoke(ana.page, "campaign_status", {})).tables[0].co_master, { timeout: 20_000 }).toBe(false);
    await expect.poll(() => entries(ana.page), { timeout: 20_000 }).not.toContain("Segredo.md");
    const gone = await tryInvoke(ana.page, "read_note", { path: "Segredo.md" });
    expect(gone.error, JSON.stringify(gone)).toBeTruthy();
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
