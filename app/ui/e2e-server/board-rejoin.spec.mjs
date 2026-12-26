// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A game master's edit right after he goes back to a board's tab (the
// scenario test of 2026-11-22 on universo-qa: from the Vila tab back to
// Masmorra he made a teleport pair, the server refused it with "join the
// note first", the board read anew, and the status said "A conexão caiu e
// a nota foi relida do servidor…" though the connection never dropped).
// Two board tabs, switched fast, the board's tab closed and opened again at
// once — its leave of the room and its join on their way together — and an
// edit made the moment each is shown: every edit reaches the file, the
// board is never read anew, and nothing is said of a dropped connection.
// The server's half: crates/verso-server/src/tests_board_rejoin.rs.

import { expect, test } from "@playwright/test";
import { ADMIN, api, invoke, signedIn, tryInvoke } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

/** A board with one card on it, as Obsidian lays one out. */
const board = (label) => JSON.stringify({ nodes: [{ id: `n-${label}`, type: "text", text: label, x: 0, y: 0, width: 240, height: 80 }], edges: [] });

/** A rectangle as Excalidraw keeps one. */
const rect = (id, x) => ({ id, type: "rectangle", x, y: 200, width: 80, height: 60, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 7, version: 1, versionNonce: 7, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false });

/** The board `name` opened in a tab of its own, its Excalidraw kept as
 *  `window.__boards[name]` (the test hook names only the last one drawn). */
async function open(page, name) {
  // The hook names the last board drawn: let go, so a closed tab's is never taken.
  await page.evaluate(() => (window.__VERSO_TEST__.board = null));
  await page.getByRole("treeitem", { name: `${name}.canvas` }).click();
  await page.waitForFunction(
    (n) => {
      const b = window.__VERSO_TEST__.board;
      if (!b || b.getAppState().width === 0 || !b.getSceneElements().some((e) => e.customData?.canvas?.text === n || JSON.stringify(e.customData ?? {}).includes(n))) return false;
      window.__boards ??= {};
      window.__boards[n] = b;
      return true;
    },
    name,
    { timeout: 30_000 },
  );
  // A tab of its own, kept: the next board opened is a tab beside it.
  const tab = page.locator(".pane .tab", { hasText: name }).filter({ visible: true }).first();
  if (await tab.count()) await tab.click({ button: "right" });
  else await page.locator(".pane.one-tab .leaf:not([hidden]) .leaf-head").first().click({ button: "right", position: { x: 12, y: 3 } });
  const keep = page.getByRole("menuitem", { name: /^Manter aberta/ });
  if (await keep.count()) await keep.click();
  else await page.keyboard.press("Escape");
}

/** The tab of `name`, brought to the front. */
const show = (page, name) => page.locator(".pane .tab", { hasText: name }).first().click();

/** A rectangle drawn on the board `name` at once, as the person's edit. */
const draw = (page, name, id, x) =>
  page.evaluate(
    ([n, e]) => {
      const b = window.__boards[n];
      b.updateScene({ elements: [...b.getSceneElements(), e] });
    },
    [name, rect(id, x)],
  );

/** The ids of the rectangles in the board's file. */
async function inFile(page, path) {
  const r = await tryInvoke(page, "read_text", { path });
  if (!r || r.error) return [];
  const file = JSON.parse(r.text);
  return (file.verso?.drawing ?? []).filter((e) => e.type === "rectangle" && !e.isDeleted).map((e) => e.id).sort();
}

test.describe("a game master's board tabs", () => {
  test.setTimeout(240_000);
  test.beforeEach(({}, info) => {
    test.skip(info.project.name === "phone", "tabs side by side on a large screen");
  });

  test("an edit made the moment a board's tab is back reaches the file, and no dropped connection is said", async ({ page }, info) => {
    await page.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
      // Every line the status bar says, kept.
      window.__said = [];
      addEventListener("DOMContentLoaded", () => {
        const s = document.getElementById("status");
        if (s) new MutationObserver(() => window.__said.push(s.textContent ?? "")).observe(s, { childList: true, characterData: true, subtree: true });
      });
    });
    await signedIn(page, ADMIN.email, ADMIN.password);
    const folder = await api(page, "POST", "/api/folders", { name: `Abas ${info.project.name}` });
    await page.goto(`/?folder=${folder.id}`);
    await expect(page.locator("#notes li, #notes").first()).toBeVisible({ timeout: 30_000 });
    for (const name of ["Masmorra", "Vila"]) {
      const laid = await invoke(page, "board_text", { json: board(name) });
      expect(await invoke(page, "create_file", { path: `${name}.canvas`, base64: Buffer.from(laid).toString("base64") })).toBe(`${name}.canvas`);
    }
    await page.goto(`/?folder=${folder.id}`);
    await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
    await open(page, "Masmorra");
    await open(page, "Vila");
    const masmorra = [];
    const vila = [];
    for (let round = 1; round <= 5; round++) {
      // Back to Masmorra, an edit at once; to Vila and back, again.
      await show(page, "Masmorra");
      await draw(page, "Masmorra", `m${round}a`, 100 * round);
      masmorra.push(`m${round}a`);
      await show(page, "Vila");
      await draw(page, "Vila", `v${round}`, 100 * round);
      vila.push(`v${round}`);
      await show(page, "Masmorra");
      await draw(page, "Masmorra", `m${round}b`, 100 * round + 40);
      masmorra.push(`m${round}b`);
      // Its tab closed and the board opened again at once: the leave of
      // its room and the join cross on their way; an edit the moment it is
      // drawn.
      await page.waitForTimeout(400);
      await page.locator(".pane .tab", { hasText: "Masmorra" }).first().locator(".tab-close").click();
      await expect(page.locator(".pane .tab", { hasText: "Masmorra" })).toHaveCount(0);
      await open(page, "Masmorra");
      await draw(page, "Masmorra", `m${round}c`, 100 * round + 80);
      masmorra.push(`m${round}c`);
    }
    await expect.poll(() => inFile(page, "Masmorra.canvas"), { timeout: 30_000 }).toEqual(masmorra.sort());
    await expect.poll(() => inFile(page, "Vila.canvas"), { timeout: 30_000 }).toEqual(vila.sort());
    const said = await page.evaluate(() => window.__said);
    expect(said.filter((s) => /conexão caiu|recusou/i.test(s))).toEqual([]);
  });
});
