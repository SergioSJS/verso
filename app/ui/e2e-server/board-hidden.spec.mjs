// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Hiding a drawn element from the players (ADR 0121 step T5, item 6's "new
// items hidden" mode, decided 2026-11-16), as the server's end-to-end test:
// a real `verso serve`, a game master and a player who only sees, in their
// own browsers. With the mode on the game master draws; the player's window
// never holds the element, at any moment (every element that ever came into
// his scene is recorded); the file keeps it, marked; shown, it appears on
// his board; hidden again, it is gone.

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

/** A point of the board, on the page. */
async function onBoard(page, x, y) {
  const v = await page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return { scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value, left: s.offsetLeft, top: s.offsetTop };
  });
  return { x: (x + v.scrollX) * v.zoom + v.left, y: (y + v.scrollY) * v.zoom + v.top };
}

/** The board's nodes, laid out by the core (a room is only for a board in that layout). */
const BOARD = JSON.stringify({
  nodes: [
    { id: "livre", type: "file", file: "Livre.md", x: 0, y: 0, width: 250, height: 60 },
    { id: "outro", type: "file", file: "Livre.md", x: 300, y: 0, width: 250, height: 60 },
  ],
  edges: [],
});

test("with New items hidden on, what the game master draws reaches no player, at any moment, until he shows it", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "the board is drawn with a pointer, and a room follows a window in front");
  test.setTimeout(240_000);
  const opened = [];
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  try {
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: "Escondido" });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText("Escondido", { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Livre", text: "# Livre\n\npara todos\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Mesa.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Mesa.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const bruno = await account(browser, gm, { email: "bruno-escondido@verso.test", name: "Bruno", password: "a senha do bruno", folder: folder.id, role: "reader" });
    opened.push(bruno.context);
    const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Livre.md"], change: set("see", []) });
    await invoke(gm, "access_set", { paths: ["Mesa.canvas"], change: set("see", []) });
    await openBoard(gm, folder.id, "Mesa");
    await openBoard(bruno.page, folder.id, "Mesa");
    // Bruno only sees: in a read-only shadow, which records every element
    // that ever came into his scene, from now on.
    const joined = await invoke(bruno.page, "collab_join", { path: "Mesa.canvas" });
    expect(joined.read_only).toBe(true);
    await bruno.page.evaluate(() => {
      const board = window.__VERSO_TEST__.board;
      window.__everSeen = new Set(board.getSceneElementsIncludingDeleted().map((e) => e.id));
      board.onChange((els) => {
        for (const e of els) window.__everSeen.add(e.id);
      });
    });
    const everSeen = () => bruno.page.evaluate(() => [...window.__everSeen]);
    const baseline = await everSeen();

    // The mode is off, pressed state said; turned on, it is said in the toolbar.
    const mode = gm.getByTestId("board-tool-new-hidden");
    await expect(mode).toHaveAttribute("aria-pressed", "false");
    await mode.click();
    await expect(mode).toHaveAttribute("aria-pressed", "true");

    // He draws a rectangle with the tool.
    const before = new Set((await scene(gm)).map((e) => e.id));
    const free = await onBoard(gm, 0, 400);
    await gm.mouse.click(free.x, free.y);
    await gm.keyboard.press("r");
    const a = await onBoard(gm, 100, 300);
    const b = await onBoard(gm, 300, 420);
    await gm.mouse.move(a.x, a.y);
    await gm.mouse.down();
    await gm.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 });
    await gm.mouse.move(b.x, b.y, { steps: 6 });
    await gm.mouse.up();
    await gm.keyboard.press("Escape");
    const drawn = (await scene(gm)).find((e) => e.type === "rectangle" && !before.has(e.id));
    expect(drawn).toBeTruthy();

    // The room writes the file with it, hidden: the file and the game
    // master's own board say so.
    await expect
      .poll(
        async () => {
          const doc = JSON.parse((await invoke(gm, "read_text", { path: "Mesa.canvas" })).text);
          return (doc.verso?.drawing ?? []).find((d) => d.id === drawn.id)?.customData?.verso?.secret ?? null;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await expect(gm.locator(`.board-hidden-mark[data-id="${drawn.id}"]`)).toBeVisible();
    // Long enough for every update and save to have gone to every shadow.
    await bruno.page.waitForTimeout(4000);
    // Over the whole period: Bruno's scene never held it, not for a frame.
    expect(await everSeen()).not.toContain(drawn.id);
    expect((await everSeen()).sort()).toEqual(baseline.slice().sort());
    expect((await scene(bruno.page)).some((e) => e.id === drawn.id)).toBe(false);

    // The game master shows it: Bruno sees it.
    // On its left edge: an unfilled rectangle is not hit in its middle.
    const at = await onBoard(gm, 100, 360);
    await gm.mouse.click(at.x, at.y);
    await gm.mouse.click(at.x, at.y, { button: "right" });
    await expect(gm.getByTestId("board-menu-hide")).toContainText("Mostrar aos jogadores");
    await gm.getByTestId("board-menu-hide").click();
    await expect.poll(async () => (await scene(bruno.page)).some((e) => e.id === drawn.id), { timeout: 30_000 }).toBe(true);
    // And hidden again: gone from his board.
    await gm.mouse.click(at.x, at.y, { button: "right" });
    await gm.getByTestId("board-menu-hide").click();
    await expect.poll(async () => (await scene(bruno.page)).some((e) => e.id === drawn.id && !e.isDeleted), { timeout: 30_000 }).toBe(false);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
