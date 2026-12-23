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
import { ADMIN, api, invoke, openFolder, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const BOARD = JSON.stringify({ nodes: [{ id: "zq", type: "text", text: "zq", x: 0, y: 0, width: 200, height: 80 }], edges: [] });

/** The page's link to the server, which can be cut, and come back to a
 *  server of another build. */
async function link(page) {
  const live = new Set();
  const net = { commit: null };
  await page.routeWebSocket(/\/api\/ws/, (ws) => {
    const server = ws.connectToServer();
    live.add(ws);
    ws.onClose(() => {
      live.delete(ws);
      void server.close().catch(() => undefined);
    });
    server.onMessage((m) => {
      if (net.commit && typeof m === "string" && m.includes('"hello"')) {
        const said = JSON.parse(m);
        if (said.hello) return ws.send(JSON.stringify({ ...said, hello: { ...said.hello, commit: net.commit } }));
      }
      ws.send(m);
    });
  });
  net.cut = () => Promise.all([...live].map((ws) => ws.close()));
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
