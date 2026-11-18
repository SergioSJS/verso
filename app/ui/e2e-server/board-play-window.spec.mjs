// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The player window (ADR 0121 item 13, step T7b') against a real `verso serve`:
// the game master chooses a player for the scene he is looking at and a second
// window opens, the lens's page for a screen. It shows the scene as that player
// is served it — the hidden card, the hidden note's name and the faceless token
// are nowhere in the window —, has no way back to a board, and follows "Bring
// everyone here": the game master looks at a far corner, brings, and the
// window's camera goes there.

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

test("the game master opens the player window for Bruno: his scene, nothing hidden, and a bring moves it", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const opened = [];
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  // Every file the windows ask for by a name with a file's extension comes
  // back as that file, never as the window's page (`/v/excalidraw/index.css`
  // was answered text/html).
  const htmlForAsset = [];
  gm.context().on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (/\.(css|js|mjs|json|map|woff2?|ttf|png|svg|ico|mp3|wasm)$/i.test(path) && (r.headers()["content-type"] ?? "").startsWith("text/html")) htmlForAsset.push(path);
  });
  try {
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: "Janela" });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText("Janela", { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Livre", text: "# Livre\n\npara todos\n" });
    await invoke(gm, "create_note", { name: "Barao Secreto", text: "# Barao Secreto\n\nsó o mestre\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Mesa.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Mesa.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const bruno = await account(browser, gm, { email: "bruno-janela@verso.test", name: "Bruno", password: "a senha do bruno", folder: folder.id, role: "reader" });
    opened.push(bruno.context);
    const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Livre.md"], change: set("see", []) });
    await invoke(gm, "access_set", { paths: ["Mesa.canvas"], change: set("see", []) });
    await openBoard(gm, folder.id, "Mesa");

    // The game master looks at the corner of the scene he wants the screen on.
    await gm.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: -1900, scrollY: -1400, zoom: { value: 1 } } }));
    const button = gm.getByTestId("board-scene-bar-window");
    await expect(button).toBeVisible({ timeout: 30_000 });
    const [window2] = await Promise.all([gm.context().waitForEvent("page", { timeout: 30_000 }), (async () => {
      await button.click();
      await gm.getByRole("menuitem", { name: "Bruno" }).click();
    })()]);
    opened.push(window2.context());
    await window2.waitForLoadState("domcontentloaded");
    expect(new URL(window2.url()).pathname).toMatch(/^\/v\//);
    expect(window2.url()).toContain("#play=");

    // It shows the scene as Bruno is served it, on a screen of its own, saying whose eyes.
    const stage = window2.getByTestId("board-play-stage");
    await expect(stage).toBeVisible({ timeout: 60_000 });
    await expect(window2.getByTestId("board-play-as")).toHaveText("Vendo como Bruno");
    await expect(window2.getByTestId("board-play-prepare")).toHaveCount(0);
    await expect(window2.getByTestId("board-play-full")).toBeVisible();
    await expect(window2.getByTestId("board-play-token")).toHaveCount(1);
    const html = await window2.content();
    for (const leak of ["zqhid", "zqescondido", "Barao"]) expect(html, leak).not.toContain(leak);

    // The screen is the scene's alone: the play view covers the whole page, and
    // no part of the app's frame (the right column, the tabs, the status bar)
    // stands over the stage (the real-server round of 2026-11-18: the stage ran
    // under the right column).
    const vp = window2.viewportSize();
    const box = await window2.locator(".board-play").boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width: vp.width, height: vp.height });
    const sb = await stage.boundingBox();
    expect(Math.round(sb.x + sb.width)).toBe(vp.width);
    const onTop = await window2.evaluate(({ x0, y0, x1, y1 }) =>
      [[x0 + 4, y0 + 4], [x1 - 4, y0 + 4], [x0 + 4, y1 - 4], [x1 - 4, y1 - 4], [(x0 + x1) / 2, (y0 + y1) / 2]].map(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e?.closest(".board-play") ? "play" : `${e?.tagName}.${e?.className}`;
      }), { x0: sb.x, y0: sb.y, x1: sb.x + sb.width, y1: sb.y + sb.height });
    expect(onTop).toEqual(["play", "play", "play", "play", "play"]);
    for (const chrome of ["aside.right", ".work > .spaces", ".work > .status-bar", "#ribbon"]) await expect(window2.locator(chrome)).toBeHidden();
    // Its board's styles are a stylesheet, from the site's root, not the page
    // answered in their place under /v/.
    const css = await window2.evaluate(() => {
      const link = document.querySelector("link[data-board-css]");
      let rules = 0;
      try {
        rules = link?.sheet?.cssRules.length ?? 0;
      } catch {}
      return { path: link ? new URL(link.href).pathname : null, rules };
    });
    expect(css.path).toBe("/excalidraw/index.css");
    expect(css.rules).toBeGreaterThan(0);
    expect(htmlForAsset, "an asset answered with a page").toEqual([]);

    // Bring everyone here: the window's camera goes to the place the game master was looking at.
    const zoom = async () => Number(await stage.getAttribute("data-zoom"));
    const scroll = async () => (await stage.getAttribute("data-scroll")).split(",").map(Number);
    const z0 = await zoom();
    const s0 = await scroll();
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect(window2.getByTestId("board-bring-said")).toHaveText("O mestre moveu a sua visão.", { timeout: 20_000 });
    await expect.poll(async () => (await zoom()) > z0 * 1.2 && Math.abs((await scroll())[0] - s0[0]) > 50, { timeout: 15_000 }).toBe(true);
    const html2 = await window2.content();
    for (const leak of ["zqhid", "zqescondido", "Barao"]) expect(html2, leak).not.toContain(leak);
    // The way back stays one click away.
    await window2.getByTestId("board-bring-back").click();
    await expect.poll(zoom, { timeout: 15_000 }).toBeCloseTo(z0, 2);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
