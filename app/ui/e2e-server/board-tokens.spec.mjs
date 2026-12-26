// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens on the board (ADR 0121 step T4, Q12), as the server's end-to-end
// test: a real `verso serve`, a game master and a player who only sees, in
// their own browsers. The game master places a token of a note the player
// does not see, with a public face: the player's window holds only the
// face — its name on the token, never the note's name or path, anywhere in
// his scene — and a token with no face is not there at all. The game master
// releases the note: the player sees the token whole, the note's own name.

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
    { id: "livre", type: "file", file: "Livre.md", x: 0, y: 300, width: 250, height: 60 },
    { id: "t-face", type: "file", file: "Barao Secreto.md", x: 0, y: 0, width: 70, height: 70, verso: { token: { size: 1, name: "Vulto" } } },
    { id: "t-none", type: "file", file: "Barao Secreto.md", x: 140, y: 0, width: 70, height: 70, verso: { token: { size: 1 } } },
  ],
  edges: [],
});

test("a token of a hidden note reaches a player only as its public face, and whole once the note is released", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const opened = [];
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  try {
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: "Tokens" });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText("Tokens", { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Livre", text: "# Livre\n\npara todos\n" });
    await invoke(gm, "create_note", { name: "Barao Secreto", text: "# Barao Secreto\n\nsó o mestre\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Mesa.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Mesa.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const bruno = await account(browser, gm, { email: "bruno-tokens@verso.test", name: "Bruno", password: "a senha do bruno", folder: folder.id, role: "reader" });
    opened.push(bruno.context);
    const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Livre.md"], change: set("see", []) });
    await invoke(gm, "access_set", { paths: ["Mesa.canvas"], change: set("see", []) });
    await openBoard(gm, folder.id, "Mesa");
    await openBoard(bruno.page, folder.id, "Mesa");

    // The game master's own board: both tokens, the note's name on them.
    await expect(gm.locator('[data-testid="board-token"][data-token="t-face"]')).toHaveAttribute("aria-label", /Barao Secreto/, { timeout: 30_000 });
    await expect(gm.locator('[data-token="t-none"]')).toHaveCount(1);

    // Bruno's: the face alone, the faceless token not at all.
    await expect.poll(async () => (await scene(bruno.page)).map((e) => e.id).sort(), { timeout: 30_000 }).toEqual(["livre", "t-face"]);
    const seen = JSON.stringify(await scene(bruno.page));
    expect(seen).not.toContain("Barao");
    expect(seen).not.toContain("t-none");
    const face = (await scene(bruno.page)).find((e) => e.id === "t-face");
    expect(face.canvas.type).toBe("text");
    expect(face.canvas.verso.token.name).toBe("Vulto");
    const token = bruno.page.locator('[data-testid="board-token"][data-token="t-face"]');
    await expect(token).toHaveAttribute("aria-label", /Vulto/);
    expect(await token.getAttribute("aria-label")).not.toContain("Barao");
    expect(await bruno.page.locator(".board-canvas").innerText()).not.toContain("Barao");
    const read = await invoke(bruno.page, "read_text", { path: "Mesa.canvas" });
    expect(read.text).not.toContain("Barao");
    expect(read.text).not.toContain("t-none");

    // The game master releases the note: the token is Bruno's whole.
    await invoke(gm, "access_set", { paths: ["Barao Secreto.md"], change: set("see", []) });
    const whole = async () => {
      const els = await scene(bruno.page);
      return els.find((e) => e.id === "t-face")?.canvas?.file === "Barao Secreto.md" && els.some((e) => e.id === "t-none");
    };
    try {
      await expect.poll(whole, { timeout: 30_000 }).toBe(true);
    } catch {
      // His window follows the board anew when it opens it again.
      await openBoard(bruno.page, folder.id, "Mesa");
      await expect.poll(whole, { timeout: 30_000 }).toBe(true);
    }
    await expect(token).toHaveAttribute("aria-label", /Barao Secreto/, { timeout: 30_000 });
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
