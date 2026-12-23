// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's initiative list (ADR 0121 item 12, step T6; Q9, Q15), as the
// server's end-to-end test: a real `verso serve`, a game master and a player
// in their own browsers. The game master adds three tokens (one of a note
// the player does not see, with a public face; one of that note with no face;
// one of a note the player sees) and shows two: the player's Table panel lists
// only the shown ones, in order, by the public face — never the note's name,
// a hidden entry, a position or a count — and hears of a change only when its
// own list changed. The game master ticks and clears: the player follows.

import { expect, test } from "@playwright/test";

const ADMIN = { email: "admin@verso.test", password: "uma senha bem longa" };

async function enter(page) {
  for (let i = 0; ; i++) {
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/signin" && r.request().method() === "POST", { timeout: 30_000 });
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const res = await answer;
    if (res.status() !== 429 || i === 10) return res;
    const body = await res.json().catch(() => ({}));
    await page.waitForTimeout((body.retry ?? 1) * 1000);
  }
}

async function signedIn(page, email, password) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/signin/);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  const res = await enter(page);
  expect(res.status()).toBe(200);
  await page.waitForURL((u) => !u.pathname.startsWith("/signin"), { timeout: 30_000 });
  await page.waitForLoadState("networkidle", { timeout: 30_000 });
}

async function api(page, method, path, data) {
  const state = await (await page.request.get("/api/state")).json();
  const res = await page.request.fetch(path, { method, data, headers: { "x-verso-csrf": state.csrf ?? "", origin: new URL(page.url()).origin } });
  expect(res.ok(), `${method} ${path}: ${await res.text()}`).toBeTruthy();
  return res.json();
}

/** A command of the contract, as the window sends it; the error, if it is one. */
const invoke = (page, cmd, args = {}) =>
  page.evaluate(
    async ([c, a]) => {
      try {
        return await window.__TAURI_INTERNALS__.invoke(c, a);
      } catch (e) {
        return { error: e };
      }
    },
    [cmd, args],
  );

/** An account made from an invitation link, in a context whose windows can be read (`__VERSO_TEST__`). */
async function account(browser, gm, { email, name, password, folder, role }) {
  const made = await api(gm, "POST", "/api/admin/invitations", { email, folder, role });
  const context = await browser.newContext({ locale: "pt-BR" });
  await context.addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  const page = await context.newPage();
  await page.goto(made.link);
  await page.getByLabel("Nome").fill(name);
  await page.getByLabel("Senha nova").fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).not.toHaveURL(/invite/);
  await page.waitForLoadState("networkidle", { timeout: 30_000 });
  return { context, page };
}

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The board's scene in a window, as a test reads it. */
const scene = (page) =>
  page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).map((e) => ({ id: e.id, type: e.type, x: e.x, y: e.y, locked: e.locked === true, text: e.text, canvas: e.customData?.canvas ?? null })));

const BOARD = JSON.stringify({
  nodes: [
    { id: "t-face", type: "file", file: "Barao Secreto.md", x: 0, y: 0, width: 70, height: 70, verso: { token: { size: 1, name: "Vulto" } } },
    { id: "t-none", type: "file", file: "Barao Secreto.md", x: 140, y: 0, width: 70, height: 70, verso: { token: { size: 1 } } },
    { id: "t-open", type: "file", file: "Livre.md", x: 280, y: 0, width: 70, height: 70, verso: { token: { size: 1, name: "Sentinela" } } },
  ],
  edges: [],
});

test("a player's initiative list holds only the shown entries, by their public face, and follows the game master's ticks", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const opened = [];
  try {
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: "Iniciativa" });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText("Iniciativa", { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Livre", text: "# Livre\n\npara todos\n" });
    await invoke(gm, "create_note", { name: "Barao Secreto", text: "# Barao Secreto\n\nsó o mestre\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Mesa.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Mesa.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const bruno = await account(browser, gm, { email: "bruno-iniciativa@verso.test", name: "Bruno", password: "a senha do bruno", folder: folder.id, role: "reader" });
    opened.push(bruno.context);
    const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Livre.md"], change: set("see", []) });
    await invoke(gm, "access_set", { paths: ["Mesa.canvas"], change: set("see", []) });
    await bruno.page.goto(`/?folder=${folder.id}`);
    await expect(bruno.page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });

    const edit = (change) => invoke(gm, "table_initiative_edit", { table: "", change });
    for (const token of ["t-face", "t-none", "t-open"]) {
      const r = await edit({ kind: "add", note: null, board: "Mesa.canvas", token });
      expect(r.error, JSON.stringify(r)).toBeUndefined();
    }
    const mine = () => invoke(bruno.page, "table_initiative", { table: "" });
    // All hidden: nothing, and no count.
    expect((await mine()).entries).toEqual([]);
    const listed = await invoke(gm, "table_initiative", { table: "" });
    const id = (t) => listed.entries[["t-face", "t-none", "t-open"].indexOf(t)].id;
    // Shown: the face with a hidden note, and the one with none (it stays hidden), and the open one.
    for (const t of ["t-face", "t-none", "t-open"]) await edit({ kind: "show", id: id(t), shown: true });
    await edit({ kind: "move", id: id("t-open"), to: 0 });
    await edit({ kind: "check", id: id("t-face"), acted: true });
    const seen = await mine();
    expect(seen.entries.map((e) => [e.name, e.acted])).toEqual([["Sentinela", false], ["Vulto", true]]);
    expect(seen.entries.map((e) => e.id)).toEqual([1, 2]);
    expect(JSON.stringify(seen)).not.toContain("Barao");
    expect(JSON.stringify(seen)).not.toContain("t-none");
    // A player cannot change it.
    const refused = await invoke(bruno.page, "table_initiative_edit", { table: "", change: { kind: "clear" } });
    expect(refused.error?.kind ?? refused.error).toBeTruthy();
    // The panel in his window.
    if (await bruno.page.locator("body.no-right").count()) await bruno.page.evaluate(() => document.body.classList.remove("no-right"));
    await bruno.page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
    const list = bruno.page.locator(".table-initiative");
    await expect(list).toContainText("Vulto", { timeout: 30_000 });
    await expect(list).not.toContainText("Barao");
    await expect(list.locator(".table-initiative-row")).toHaveCount(2);
    // The game master's tick comes to him live; a hidden entry's does not change his list.
    await edit({ kind: "check", id: id("t-none"), acted: true });
    await edit({ kind: "check", id: id("t-open"), acted: true });
    // For a player it is a mark, not a box to tick (2026-12-22).
    const sentinel = list.locator(".table-initiative-row", { hasText: "Sentinela" });
    await expect(sentinel).toContainText("já agiu", { timeout: 30_000 });
    await expect(list.getByRole("checkbox")).toHaveCount(0);
    // Clear: neither has the mark.
    await edit({ kind: "clear" });
    await expect(sentinel).not.toContainText("já agiu", { timeout: 30_000 });
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
