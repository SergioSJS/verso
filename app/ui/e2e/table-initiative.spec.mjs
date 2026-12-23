// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's initiative list (ADR 0121 item 12, step T6), the window's part:
// the game master adds characters (a note by its name), orders them by
// buttons and by Alt with the arrow keys, ticks, shows and hides, clears the
// checks; a player's list holds only the shown entries, in order, by the
// token's public face, and is read-only. The commands are played by the
// harness (`src/harness/tableInitiative.ts`); the server's rules and canaries
// are `crates/verso-server/src/tests_table_initiative.rs`.

import { test, expect } from "./fixtures.mjs";

const BOARD = JSON.stringify({
  nodes: [
    { id: "t1", type: "file", file: "Mundo/Sentinela.md", x: 0, y: 0, width: 70, height: 70, verso: { token: { size: 1, name: "Vulto" } } },
  ],
  edges: [],
});

async function furnish(app, query) {
  await app.open(query);
  const files = { "Mundo/Sentinela.md": "# Sentinela\n", "Mundo/Barão.md": "# Barão\n", "Mundo/Ficha da Bia.md": "# Ficha da Bia\n", "Mundo/Fichas.canvas": BOARD };
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(files), true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    for (const p of ["Mundo/Sentinela.md", "Mundo/Fichas.canvas"]) c.notes.set(p, { path: p, released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Barão.md", { path: "Mundo/Barão.md", released: false, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Ficha da Bia.md", { path: "Mundo/Ficha da Bia.md", released: true, secret_name: false, grant: { kind: "player", account: "acc-bia" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

async function openTable(app) {
  const page = app.page;
  if (page.viewportSize()?.width < 700) {
    if (!(await page.locator("body.right-open").count())) await page.locator(".bar-right").click();
  } else await page.evaluate(() => document.body.classList.remove("no-right"));
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  return page.locator(".table-initiative");
}

const names = (list) => list.locator(".table-initiative-text").allTextContents();

test("the game master adds, orders by keys, ticks, hides and clears; nothing goes to the log", async ({ app }) => {
  await furnish(app, "?vault=empty&table=owner");
  const list = await openTable(app);
  await expect(list).toBeVisible();
  await expect(list).toContainText("Ninguém na lista");
  // Nobody to clear, nobody to move.
  await expect(list.getByRole("button", { name: "Limpar os checks" })).toBeHidden();
  await expect(list.getByText(/Alt com as setas/)).toBeHidden();
  const field = list.getByLabel("Nota a pôr na iniciativa");
  for (const n of ["Sentinela", "Barão", "Ficha da Bia"]) {
    await field.fill(n);
    await list.getByRole("button", { name: "Acrescentar", exact: true }).click();
    await expect(list.locator(".table-initiative-row")).toHaveCount(["Sentinela", "Barão", "Ficha da Bia"].indexOf(n) + 1);
  }
  await expect.poll(() => names(list)).toEqual(["Sentinela", "Barão", "Ficha da Bia"]);
  await expect(list.getByText(/Alt com as setas/)).toBeVisible();
  // Hidden by default, a player's own sheet shown.
  await expect(list.getByRole("button", { name: "Sentinela: os jogadores não veem esta entrada" })).toHaveAttribute("aria-pressed", "false");
  await expect(list.getByRole("button", { name: "Ficha da Bia: os jogadores veem esta entrada" })).toHaveAttribute("aria-pressed", "true");
  // What a player would be told, as the contract says: a note the players see is told by its name, a hidden one to nobody.
  const meta = (n) => list.locator(".table-initiative-row", { hasText: n }).locator(".table-initiative-meta");
  await expect(meta("Sentinela")).toHaveText("os jogadores veem: Sentinela");
  await expect(meta("Ficha da Bia")).toHaveText("os jogadores veem: Ficha da Bia");
  await expect(meta("Barão")).toHaveText("os jogadores não veem: escondido no board ou sem rosto público");
  // The last up by the button, then the first down by the keys; focus stays on the entry.
  await list.getByRole("button", { name: "Subir Ficha da Bia" }).click();
  await expect.poll(() => names(list)).toEqual(["Sentinela", "Ficha da Bia", "Barão"]);
  const bia = list.getByRole("checkbox", { name: "Ficha da Bia: já agiu" });
  await expect(bia).toBeFocused();
  await app.page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => names(list)).toEqual(["Ficha da Bia", "Sentinela", "Barão"]);
  await expect(bia).toBeFocused();
  await expect(list.locator(".table-initiative-said")).toHaveText("Ficha da Bia: posição 1 de 3.");
  // Ticks and clear.
  await bia.check();
  await expect(list.locator(".table-initiative-row.is-acted")).toHaveCount(1);
  await list.getByRole("button", { name: "Limpar os checks" }).click();
  await expect(list.locator(".table-initiative-row.is-acted")).toHaveCount(0);
  // Show, then take one off.
  await list.getByRole("button", { name: "Sentinela: os jogadores não veem esta entrada" }).click();
  await expect(list.getByRole("button", { name: "Sentinela: os jogadores veem esta entrada" })).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: "Tirar Barão da lista" }).click();
  await expect.poll(() => names(list)).toEqual(["Ficha da Bia", "Sentinela"]);
  // The same note twice is refused, and said.
  await field.fill("Sentinela");
  await list.getByRole("button", { name: "Acrescentar", exact: true }).click();
  await expect(list.locator(".table-initiative-said")).toContainText("Não foi acrescentada: já está na lista.");
  // None of it is the log's.
  expect((await app.calls("table_say")).length + (await app.calls("table_roll")).length).toBe(0);
});

test("names go in one after another from the keys; what is being typed lives through a change of somebody else", async ({ app }) => {
  await furnish(app, "?vault=empty&table=owner");
  const list = await openTable(app);
  const field = list.getByLabel("Nota a pôr na iniciativa");
  await field.fill("Sentinela");
  await app.page.keyboard.press("Enter");
  await expect(list.locator(".table-initiative-row")).toHaveCount(1);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await app.page.keyboard.type("Bar");
  // Another game master's window puts one in meanwhile.
  await app.page.evaluate(() => window.__harness.core.handlers["table_initiative_edit"]({ table: "Mundo", change: { kind: "add", note: "Mundo/Ficha da Bia.md", board: null, token: null } }));
  await expect(list.locator(".table-initiative-row")).toHaveCount(2);
  await expect(field).toBeFocused();
  await app.page.keyboard.type("ão");
  await expect(field).toHaveValue("Barão");
  await app.page.keyboard.press("Enter");
  await expect.poll(() => names(list)).toEqual(["Sentinela", "Ficha da Bia", "Barão"]);
  // The keys on a row's button stay on it through the redraw.
  const show = list.getByRole("button", { name: /^Sentinela: os jogadores/ });
  await show.focus();
  await app.page.keyboard.press("Enter");
  await expect(show).toHaveAttribute("aria-pressed", "true");
  await expect(show).toBeFocused();
});

test("a player's list: only the shown, in order, by the public face, read-only; a hidden change changes nothing", async ({ app }) => {
  await furnish(app, "?vault=empty&table=player&side=server&role=reader");
  // The game master's changes, played on the server's side of the harness.
  await app.page.evaluate(() => {
    const h = window.__harness;
    h.campaign.viewer = "owner";
    const edit = (change) => h.core.handlers["table_initiative_edit"]({ table: "Mundo", change });
    edit({ kind: "add", note: null, board: "Mundo/Fichas.canvas", token: "t1" });
    edit({ kind: "add", note: "Mundo/Barão.md", board: null, token: null });
    edit({ kind: "add", note: "Mundo/Sentinela.md", board: null, token: null });
    edit({ kind: "show", id: 1, shown: true });
    edit({ kind: "show", id: 2, shown: true });
    edit({ kind: "check", id: 2, acted: true });
    h.campaign.viewer = "player";
  });
  const list = await openTable(app);
  await expect(list).toBeVisible();
  // The token's face, never the note's name; the hidden note has no face: not listed.
  await expect.poll(() => names(list)).toEqual(["Vulto"]);
  await expect(list).not.toContainText("Barão");
  await expect(list).not.toContainText("Sentinela");
  await expect(list.locator(".table-initiative-row button")).toHaveCount(0);
  // A mark she reads, not a box that looks ready for a tap (2026-12-22).
  await expect(list.getByRole("checkbox")).toHaveCount(0);
  const row = list.locator(".table-initiative-row");
  await expect(row).toContainText("ainda não agiu");
  await expect(row.locator(".table-initiative-mark .icon")).toHaveCount(0);
  await row.click({ force: true });
  expect((await app.calls("table_initiative_edit")).length).toBe(0);
  // A tick of the game master's, told: the list changes live.
  await app.page.evaluate(() => {
    const h = window.__harness;
    h.campaign.viewer = "owner";
    h.core.handlers["table_initiative_edit"]({ table: "Mundo", change: { kind: "check", id: 1, acted: true } });
    h.campaign.viewer = "player";
  });
  await expect(row).toContainText("já agiu");
  await expect(row).not.toContainText("ainda não");
  await expect(row.locator(".table-initiative-mark .icon")).toHaveCount(1);
});

test("on a phone every control of the list is at least 44 px @layout", async ({ app }) => {
  await app.page.setViewportSize({ width: 390, height: 844 });
  await furnish(app, "?vault=empty&table=owner");
  const list = await openTable(app);
  await list.getByLabel("Nota a pôr na iniciativa").fill("Sentinela");
  await list.getByRole("button", { name: "Acrescentar", exact: true }).click();
  await expect(list.locator(".table-initiative-row")).toHaveCount(1);
  for (const b of await list.getByRole("button").all()) {
    const box = await b.boundingBox();
    expect(box.height, await b.getAttribute("aria-label")).toBeGreaterThanOrEqual(43.5);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  const wide = await app.page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(390);
});
