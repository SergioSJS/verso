// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The player window (ADR 0121 item 13, step T7b'; ADR 0124 R6, the TV)
// against a real `verso serve`: the game master chooses a player for the
// scene he is looking at and a second window opens, the lens's page for a
// screen. It is the board itself as that player is served it — the hidden
// card, the hidden note's name and the faceless token's note are nowhere in
// the window —, read-only (a drag or a right click on a token changes
// nothing, here or in the room), with no rail, no top bar and nothing of the
// app's frame over it, and follows "Trazer todos aqui" at once, with no
// question and no way back: the game master looks at a far corner, brings,
// and the window's camera goes there.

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

/** A point of the board on the page. */
async function toPage(page, x, y) {
  const s = await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board.getAppState();
    return { x: a.scrollX, y: a.scrollY, z: a.zoom.value, left: a.offsetLeft, top: a.offsetTop };
  });
  return { x: (x + s.x) * s.z + s.left, y: (y + s.y) * s.z + s.top };
}
/** Every element's place, as text: what an edit would change. */
const places = (page) => page.evaluate(() => JSON.stringify(window.__VERSO_TEST__.board.getSceneElements().filter((e) => !e.isDeleted).map((e) => [e.id, e.x, e.y, e.width, e.height])));
const LEAKS = ["zqhid", "zqescondido", "Barao"];

test("the game master opens the player window for Bruno: the board as he is served it, nothing hidden, read-only, and a bring moves it at once", async ({ browser, page: gm }, info) => {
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

    // It is the board as Bruno is served it, on a screen of its own, saying whose eyes.
    await expect(window2.getByTestId("board-tv-bar")).toBeVisible({ timeout: 60_000 });
    await expect(window2.getByTestId("board-tv-as")).toHaveText("Vendo como Bruno");
    await expect(window2.getByTestId("board-tv-full")).toBeVisible();
    await window2.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
    // No rail, no top bar, no way to a board of its own, nothing of Jogar.
    for (const id of ["board-rail", "board-rail-sub", "board-scene-bar", "board-scene-bar-player", "board-scene-bar-window", "board-scene-bar-bring", "board-rail-stack", "board-play", "board-play-stage"]) await expect(window2.getByTestId(id), id).toHaveCount(0);
    await expect(window2.locator(".excalidraw .App-toolbar").filter({ visible: true })).toHaveCount(0);
    await expect(window2.locator(".board-tokens-mode")).toHaveCount(1);
    // Its scene: the free card and the faceless token, never the hidden card nor the token's note.
    const els = await scene(window2);
    expect(els.map((e) => e.id)).toContain("livre");
    expect(els.filter((e) => e.canvas?.verso?.token).map((e) => e.id)).toEqual(["t-face"]);
    for (const leak of LEAKS) expect(JSON.stringify(els), leak).not.toContain(leak);
    const html = await window2.content();
    for (const leak of LEAKS) expect(html, leak).not.toContain(leak);

    // The screen is the board's alone: its root covers the whole page, and
    // no part of the app's frame (the right column, the tabs, the status bar)
    // stands over it (the real-server round of 2026-11-18: Jogar's stage ran
    // under the right column).
    const vp = window2.viewportSize();
    expect(await window2.locator(".board-root").boundingBox()).toEqual({ x: 0, y: 0, width: vp.width, height: vp.height });
    const onTop = await window2.evaluate(({ w, h }) =>
      [[8, 8], [w / 2, 8], [8, h - 8], [w - 8, h - 8], [w / 2, h / 2]].map(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e?.closest(".board-root") ? "board" : `${e?.tagName}.${e?.className}`;
      }), { w: vp.width, h: vp.height });
    expect(onTop).toEqual(["board", "board", "board", "board", "board"]);
    const corner = await window2.getByTestId("board-tv-bar").boundingBox();
    expect(await window2.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="board-tv-bar"]') !== null, [corner.x + corner.width / 2, corner.y + corner.height / 2])).toBe(true);
    for (const chrome of ["aside.right", ".work > .spaces", ".work > .status-bar", "#ribbon"]) await expect(window2.locator(chrome)).toBeHidden();
    await expect(window2.locator(".pane .tab-name").filter({ visible: true })).toHaveCount(0);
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

    // Bring everyone here: the window's camera goes to the place the game
    // master was looking at, at once — no question, no way back (nobody
    // stands at the TV). Anything of a bring's notes that ever appears in
    // the window is counted.
    await window2.evaluate(() => {
      window.__NOTES__ = [];
      const ids = ["board-bring-ask", "board-bring-back", "board-bring-said"];
      new MutationObserver(() => {
        for (const id of ids) if (document.querySelector(`[data-testid="${id}"]`) && !window.__NOTES__.includes(id)) window.__NOTES__.push(id);
      }).observe(document.body, { childList: true, subtree: true });
    });
    const v0 = await view(window2);
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect.poll(async () => {
      const v = await view(window2);
      return v.z > v0.z * 1.2 && Math.abs(v.x - v0.x) > 50;
    }, { timeout: 15_000 }).toBe(true);
    // It is where he looked: the rectangle from (1900, 1400) in view.
    const v1 = await view(window2);
    expect(-v1.x).toBeLessThanOrEqual(1900 + 10);
    expect(-v1.y).toBeLessThanOrEqual(1400 + 10);
    expect(-v1.x + v1.w / v1.z).toBeGreaterThanOrEqual(1900 + 200);
    await window2.waitForTimeout(1500);
    expect(await window2.evaluate(() => window.__NOTES__)).toEqual([]);
    for (const id of ["board-bring-ask", "board-bring-no", "board-bring-back"]) await expect(window2.getByTestId(id), id).toHaveCount(0);
    expect(JSON.stringify(await scene(window2)), "the scene after a bring").not.toMatch(/zqhid|zqescondido|Barao/);
    const html2 = await window2.content();
    for (const leak of LEAKS) expect(html2, leak).not.toContain(leak);

    // It cannot edit: a drag that starts on the token, and a right click on
    // it, change nothing — not its board, not the room's (the game master's).
    const gmBefore = await places(gm);
    const before = await places(window2);
    const tok = await toPage(window2, 2135, 1535);
    expect(tok.x).toBeGreaterThan(0);
    expect(tok.x).toBeLessThan(vp.width);
    expect(tok.y).toBeGreaterThan(0);
    expect(tok.y).toBeLessThan(vp.height);
    await window2.mouse.move(tok.x, tok.y);
    await window2.mouse.down();
    for (let i = 1; i <= 8; i++) await window2.mouse.move(tok.x - 20 * i, tok.y - 10 * i);
    await window2.mouse.up();
    const tok2 = await toPage(window2, 2135, 1535);
    await window2.mouse.click(tok2.x, tok2.y, { button: "right" });
    await expect(window2.getByTestId("board-token-panel")).toHaveCount(0);
    await expect(window2.getByTestId("board-tokens-ghost")).toHaveCount(0);
    expect(await window2.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds).filter((k) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[k]))).toEqual([]);
    await gm.waitForTimeout(1500);
    expect(await places(window2)).toBe(before);
    expect(await places(gm)).toBe(gmBefore);
    for (const leak of LEAKS) expect(await window2.content(), leak).not.toContain(leak);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
