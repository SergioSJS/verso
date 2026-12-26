// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The server updated under an open page (web/staleBuild.ts, the play test of
// 2026-12-22): a board opened for the first time asked for a piece the new
// server no longer had, and said "Abrindo o board…" for good. A piece that
// does not come is said in the pane, with a way to try again that works; a
// server that comes back on another build is said by the window, with the
// reload; and a piece missing then reloads the window by itself, which
// opens the board. The new build is played: the hello's commit is changed
// on its way to the page, and the board's pieces are answered 404.

import { expect, test } from "@playwright/test";
import { ADMIN, api, invoke, openFolder, openSheet, sheetDoc, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const BOARD = JSON.stringify({ nodes: [{ id: "zq", type: "text", text: "zq", x: 0, y: 0, width: 200, height: 80 }], edges: [] });

/** The page's link to the server, which can be cut, held down, and come
 *  back to a server of another build (`hello`: what its hello says else). */
async function link(page) {
  const live = new Set();
  const net = { commit: null, hello: {}, down: false, sent: [] };
  await page.routeWebSocket(/\/api\/ws/, (ws) => {
    if (net.down) return ws.close();
    const server = ws.connectToServer();
    live.add(ws);
    ws.onClose(() => {
      live.delete(ws);
      void server.close().catch(() => undefined);
    });
    ws.onMessage((m) => {
      if (typeof m === "string") net.sent.push(JSON.parse(m).cmd);
      server.send(m);
    });
    server.onMessage((m) => {
      if (net.commit && typeof m === "string" && m.includes('"hello"')) {
        const said = JSON.parse(m);
        if (said.hello) return ws.send(JSON.stringify({ ...said, hello: { ...said.hello, ...net.hello, commit: net.commit } }));
      }
      ws.send(m);
    });
  });
  net.cut = () => Promise.all([...live].map((ws) => ws.close()));
  net.stop = async () => {
    net.down = true;
    await page.context().setOffline(true);
    await net.cut();
    await page.evaluate(() => dispatchEvent(new Event("offline")));
  };
  net.start = async () => {
    net.down = false;
    await page.context().setOffline(false);
    await page.evaluate(() => dispatchEvent(new Event("online")));
  };
  return net;
}

/** The board's own pieces, while `gone.on`: the new server has none of them. */
async function pieces(page) {
  const gone = { on: true, asked: 0 };
  await page.route(/\/chunks\/view-[^/]+\.js/, (route) => {
    if (!gone.on) return route.continue();
    gone.asked++;
    return route.fulfill({ status: 404, body: "" });
  });
  return gone;
}

async function openBoard(page) {
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill("Mapa novo");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Mapa novo");
  await box.press("Enter");
}

const drawn = (page) => expect.poll(() => page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0), { timeout: 30_000 }).toBeGreaterThan(0);

/** The window on a folder with one board, not opened yet. */
async function folderWithBoard(page, info, name) {
  await page.addInitScript(() => (window.__VERSO_TEST__ = {}));
  await signedIn(page, ADMIN.email, ADMIN.password);
  const folder = await api(page, "POST", "/api/folders", { name: `${name} ${info.project.name} ${Date.now().toString(36)}` });
  await openFolder(page, folder.id);
  expect(await invoke(page, "create_file", { path: "Mapa novo.canvas", base64: Buffer.from(BOARD).toString("base64") })).toBe("Mapa novo.canvas");
  await expect(page.locator("#notes li").first()).toBeAttached({ timeout: 30_000 });
}

test("a board whose code does not come says so, and trying again opens it", async ({ page }, info) => {
  const gone = await pieces(page);
  await folderWithBoard(page, info, "Falta");
  await openBoard(page);
  const said = page.locator(".board-loading[role=alert]");
  await expect(said).toContainText("O board não abriu");
  expect(gone.asked).toBeGreaterThan(0);
  gone.on = false;
  // An engine that keeps the failure gets it by the reload of the second try.
  await expect(async () => {
    const again = said.getByRole("button", { name: "Tentar de novo" });
    if (await again.isVisible()) await again.click({ timeout: 2_000 });
    expect(await page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0)).toBeGreaterThan(0);
  }).toPass({ timeout: 40_000, intervals: [1_000, 2_000, 4_000] });
});

test("a server back on another build is said, with the reload; a piece missing then reloads by itself", async ({ page }, info) => {
  const net = await link(page);
  const gone = await pieces(page);
  await folderWithBoard(page, info, "Nova");
  const toast = page.locator(".notify-toasts").getByText("O servidor foi atualizado");
  net.commit = "deadbeef";
  await net.cut();
  await expect(toast).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window.__before = true));
  // The page the reload brings is the new server's own: its pieces are there.
  page.once("domcontentloaded", () => (gone.on = false));
  await openBoard(page);
  await expect.poll(() => page.evaluate(() => window.__before ?? null).catch(() => true), { timeout: 30_000 }).toBeNull();
  // The tab just opened is there, with its board; and nothing is left to say of the update.
  await drawn(page);
  await expect(toast).toHaveCount(0);
  await page.locator(".notify-bell:visible").first().click();
  await expect(page.getByRole("dialog", { name: /Notificações/ })).toBeVisible();
  await expect(page.getByText("O servidor foi atualizado")).toHaveCount(0);
});

/** A note open in the window, with what was typed in it while the server was
 *  away, and the server coming back as `hello` says. */
async function typedWhileAway(page, info, name, hello) {
  const net = await link(page);
  await signedIn(page, ADMIN.email, ADMIN.password);
  const folder = await api(page, "POST", "/api/folders", { name: `${name} ${info.project.name} ${Date.now().toString(36)}` });
  await openFolder(page, folder.id);
  await invoke(page, "create_note", { name: "Diario", text: "# Diario\n\n" });
  await expect(page.locator("#notes li").first()).toBeAttached({ timeout: 30_000 });
  await openSheet(page, "Diario");
  const typed = async (words) => {
    await page.locator(".leaf:not([hidden]) .cm-content").click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(words);
  };
  await typed("com o servidor");
  const file = async () => (await invoke(page, "read_note", { path: "Diario.md" })).text;
  await expect.poll(file, { timeout: 20_000 }).toContain("com o servidor");
  await page.evaluate(() => (window.__before = true));
  await net.stop();
  await page.waitForTimeout(500);
  await typed(" e sem ele");
  net.commit = "deadbeef";
  net.hello = hello;
  net.sent.length = 0;
  await net.start();
  return { file, net };
}

// The upgrade test of 2026-12-24: the page reloaded at once on a contract of
// another build, and what was typed while the server was being updated, which
// was in the page alone, went with it.
test("what was typed while the server was being updated stays, goes to it, and the reload is offered", async ({ page }, info) => {
  const { file } = await typedWhileAway(page, info, "Atualizado", { contract: "0123456789abcdef" });
  await expect(page.locator(".notify-toasts").getByText("O servidor foi atualizado")).toBeVisible({ timeout: 30_000 });
  await expect.poll(file, { timeout: 30_000 }).toContain("com o servidor e sem ele");
  expect(await sheetDoc(page)).toContain("com o servidor e sem ele");
  expect(await page.evaluate(() => window.__before ?? null), "the page was never reloaded by itself").toBe(true);
});

test("a server too far from the page is said, and what is on the screen stays to be copied", async ({ page }, info) => {
  const { net } = await typedWhileAway(page, info, "Longe", { contract: "0123456789abcdef", contractVersion: 9 });
  await expect(page.getByText("O servidor está numa versão diferente desta página.").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4_000);
  expect(await page.evaluate(() => window.__before ?? null)).toBe(true);
  expect(net.sent.filter((cmd) => cmd !== "open_server_folder"), "nothing is said to a server too far to be spoken with").toEqual([]);
  expect(await sheetDoc(page)).toContain("com o servidor e sem ele");
});

// The rehearsal of 2026-12-25: at a table a computer serves, the notice that
// it is offline loaded the page anew as soon as the computer was back, before
// what was typed meanwhile had gone to it.
test("the notice that the table is offline goes by itself, and what was typed goes to the server", async ({ page }, info) => {
  const net = await link(page);
  // The server is a computer that serves, to this page; cut off, it asks and
  // nobody answers (the route's own fetch is not the page's: it would) — not
  // before the words are typed: the notice takes the keyboard as it comes,
  // and in a quick browser it came before the first letter.
  let typed;
  const words = new Promise((done) => (typed = done));
  await page.route("**/api/state", async (route) => {
    if (net.down) await words;
    const r = net.down ? null : await route.fetch().catch(() => null);
    if (!r) return route.abort();
    await route.fulfill({ response: r, json: { ...(await r.json()), local: true } });
  });
  await signedIn(page, ADMIN.email, ADMIN.password);
  const folder = await api(page, "POST", "/api/folders", { name: `Mesa ${info.project.name} ${Date.now().toString(36)}` });
  await openFolder(page, folder.id);
  await invoke(page, "create_note", { name: "Diario", text: "# Diario\n\n" });
  await expect(page.locator("#notes li").first()).toBeAttached({ timeout: 30_000 });
  await openSheet(page, "Diario");
  await page.locator(".leaf:not([hidden]) .cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.evaluate(() => (window.__before = true));
  await net.stop();
  await page.keyboard.type("dito sem a mesa");
  expect(await sheetDoc(page)).toContain("dito sem a mesa");
  typed();
  const box = page.getByRole("alertdialog", { name: "A mesa está offline" });
  await expect(box).toBeVisible({ timeout: 40_000 });
  // The computer answers again, and the page has not heard of it: pressed.
  net.down = false;
  await page.context().setOffline(false);
  if (await box.isVisible()) await box.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5_000 }).catch(() => undefined);
  await expect(box).toHaveCount(0, { timeout: 40_000 });
  await expect.poll(async () => (await invoke(page, "read_note", { path: "Diario.md" })).text, { timeout: 40_000 }).toContain("dito sem a mesa");
  expect(await page.evaluate(() => window.__before ?? null), "the page was never loaded anew").toBe(true);
});

// The same test: a browser that kept the main script of the build before
// asks for a piece that is gone, and each reload found the same copy.
test("a main script kept from the build before is fetched anew, and the window opens", async ({ page }) => {
  let anew = false;
  await page.route(/\/main\.js$/, (route) => {
    if (route.request().resourceType() === "fetch") anew = true;
    if (anew) return route.continue();
    return route.fulfill({ contentType: "text/javascript", body: 'import "/chunks/gone-00000000.js";' });
  });
  await signedIn(page, ADMIN.email, ADMIN.password).catch(() => undefined);
  await page.goto("/");
  await expect(page.getByText("Escolha uma pasta deste servidor.")).toBeVisible({ timeout: 40_000 });
  expect(anew).toBe(true);
});
