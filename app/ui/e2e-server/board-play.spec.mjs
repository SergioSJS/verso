// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Trazer todos aqui" (ADR 0121 item 13, step T7b; ADR 0124 item 2, Juntar)
// against a real `verso serve`: a game master and a player who only sees, in
// their own browsers. The player lands on the board itself, in Tokens mode
// (ADR 0124 R7: Jogar is gone). The game master brings everyone to a place:
// the player's window asks first, and with no answer in 5 s her camera moves
// there, with a way back; nothing hidden is told with it — no id, no note's
// name in anything the player's window holds, scene, presence or page. The
// player has no such button, and a "bring" a player forges in their own
// presence moves the game master's camera nowhere (the server relays it from
// no one else).

import { expect, test } from "@playwright/test";
import { seeBoard } from "./access-helpers.mjs";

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

const scene = (page) =>
  page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).map((e) => ({ id: e.id, type: e.type, canvas: e.customData?.canvas ?? null })));
const view = (page) =>
  page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return { x: s.scrollX, y: s.scrollY, z: s.zoom.value, w: s.width, h: s.height };
  });
/** The presence this window holds of the others, as text (what it was told). */
const heard = (page) => page.evaluate(() => JSON.stringify([...window.__VERSO_TEST__.boardRoom.awareness.getStates()].filter(([id]) => id !== window.__VERSO_TEST__.boardRoom.awareness.clientID)));

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 2800, height: 2000, verso: { scene: { version: 1, grid: GRID } } },
    { id: "livre", type: "file", file: "Livre.md", x: 100, y: 100, width: 250, height: 60 },
    { id: "t-face", type: "file", file: "Barao Secreto.md", x: 2100, y: 1500, width: 70, height: 70, verso: { token: { size: 1, name: "Vulto" } } },
    { id: "zqhid", type: "text", text: "zqescondido", x: 400, y: 100, width: 200, height: 60, verso: { secret: true } },
  ],
  edges: [],
});

test("the game master brings a player to a place: she is asked, then moved, and nothing hidden is told; the player cannot bring", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const opened = [];
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  try {
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: "Trazer" });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText("Trazer", { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Livre", text: "# Livre\n\npara todos\n" });
    await invoke(gm, "create_note", { name: "Barao Secreto", text: "# Barao Secreto\n\nsó o mestre\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Mesa.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Mesa.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const bruno = await account(browser, gm, { email: "bruno-trazer@verso.test", name: "Bruno", password: "a senha do bruno", folder: folder.id, role: "reader" });
    opened.push(bruno.context);
    const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Livre.md"], change: set("see", []) });
    await invoke(gm, "access_set", { paths: ["Mesa.canvas"], change: set("see", []) });
    await openBoard(gm, folder.id, "Mesa");
    await openBoard(bruno.page, folder.id, "Mesa");
    await seeBoard(bruno.page);
    await expect.poll(async () => (await scene(bruno.page)).map((e) => e.id).includes("t-face"), { timeout: 30_000 }).toBe(true);

    // The player has no button to bring everyone, on the bar or in the scene
    // chip's menu; the game master has.
    await expect(bruno.page.getByTestId("board-scene-bar-player")).toBeVisible();
    await expect(bruno.page.getByTestId("board-scene-bar-bring")).toHaveCount(0);
    await bruno.page.getByTestId("board-scene-bar-scene").click();
    await expect(bruno.page.getByTestId("board-scene-bar-scene-menu")).toBeVisible();
    await expect(bruno.page.getByTestId("board-scene-bar-scene-bring")).toHaveCount(0);
    await bruno.page.keyboard.press("Escape");
    await expect(gm.getByTestId("board-scene-bar-bring")).toBeVisible();

    // The game master looks at a far corner of the scene and brings everyone
    // there: Bruno's window asks; with no answer in 5 s it moves.
    await gm.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: -1900, scrollY: -1400, zoom: { value: 1 } } }));
    const home = await view(bruno.page);
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect(bruno.page.getByTestId("board-bring-ask")).toBeVisible({ timeout: 15_000 });
    // What the room told her, read while the bring stands (it is put down
    // a few seconds later, before her 5 s are up): no id, no name.
    const told = await heard(bruno.page);
    for (const leak of ["zqhid", "zqescondido", "Barao", "t-face", "cena"]) expect(told, leak).not.toContain(leak);
    expect(told).toContain('"bring"');
    await expect(bruno.page.getByTestId("board-bring-said")).toHaveText("O mestre moveu a sua visão.", { timeout: 15_000 });
    await expect
      .poll(
        async () => {
          const v = await view(bruno.page);
          return Math.abs(v.x - home.x) > 100 && -v.x <= 1900 + 10 && -v.y <= 1400 + 10 && -v.x + v.w / v.z >= 1900 + 200;
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    await expect(bruno.page.getByTestId("board-bring-ask")).toHaveCount(0);

    // Nothing hidden came with it: not in the scene, not in the presence, not in the words.
    const seen = JSON.stringify(await scene(bruno.page));
    for (const leak of ["zqhid", "zqescondido", "Barao"]) expect(seen, leak).not.toContain(leak);
    for (const leak of ["zqhid", "zqescondido", "Barao", "t-face", "cena"]) expect(await heard(bruno.page), leak).not.toContain(leak);
    expect(await bruno.page.locator(".board-canvas").innerText()).not.toContain("zqescondido");

    // The way back.
    await bruno.page.getByTestId("board-bring-back").click();
    await expect.poll(async () => Math.abs((await view(bruno.page)).x - home.x) < 1, { timeout: 15_000 }).toBe(true);

    // What the board shows Bruno is what it serves him (Jogar's own copy of
    // the scene is gone): one token, the faceless one, and the hidden card
    // and the note's name are nowhere in his page.
    expect((await scene(bruno.page)).filter((e) => e.canvas?.verso?.token).map((e) => e.id)).toEqual(["t-face"]);
    const page = await bruno.page.content();
    for (const leak of ["zqhid", "zqescondido", "Barao"]) expect(page, leak).not.toContain(leak);

    // A bring Bruno forges in his own presence is relayed to nobody: the game master's camera stays.
    const gmBefore = await view(gm);
    await bruno.page.evaluate(() => window.__VERSO_TEST__.boardRoom.awareness.setLocalStateField("bring", { rect: [10, 10, 100, 100], n: Date.now() }));
    await gm.waitForTimeout(2500);
    expect(await view(gm)).toEqual(gmBefore);
    await expect(gm.getByTestId("board-bring-back")).toHaveCount(0);
    await expect(gm.getByTestId("board-bring-ask")).toHaveCount(0);
    expect(await heard(gm)).not.toContain('"bring"');
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
