// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A video map whose scene hides nothing (the real-app test of 2026-11-21,
// B1 and I1; ADR 0121 item 9), as the server's end-to-end test: a real
// `verso serve`, a game master and a player in their own browsers. Her
// board plays the video from the scene's own address (`.verso-scene/…`),
// never by its file's name: the name is in nothing her page holds, her
// lists do not have it, and the file's own address is refused.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, seeBoard } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const VIDEO = "Mapas/zqcaverna.mp4";
const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Caverna", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, map: "mapa", grid: { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, snap: true } } } },
    { id: "mapa", type: "file", file: VIDEO, x: 0, y: 0, width: 600, height: 400 },
  ],
  edges: [],
});

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 1 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

test("a player plays an open video scene from the scene's address, never by the file's name", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `video-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Vídeo ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Vídeo ${tag}`, { timeout: 30_000 });
    // A short video the browser records itself (a canvas), so it plays.
    const webm = await gm.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 48;
      const x = c.getContext("2d");
      const rec = new MediaRecorder(c.captureStream(10), { mimeType: "video/webm" });
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.start();
      for (let i = 0; i < 10; i++) {
        x.fillStyle = `rgb(${i * 25},80,40)`;
        x.fillRect(0, 0, 64, 48);
        await new Promise((r) => setTimeout(r, 100));
      }
      rec.stop();
      await new Promise((r) => (rec.onstop = r));
      const buf = new Uint8Array(await new Blob(parts).arrayBuffer());
      let s = "";
      for (const b of buf) s += String.fromCharCode(b);
      return btoa(s);
    });
    expect(await invoke(gm, "create_file", { path: VIDEO, base64: webm })).toBe(VIDEO);
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(BOARD).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });

    await openBoard(ana.page, folder.id, "Cena");
    await seeBoard(ana.page);
    // Her board: the video at the scene's address.
    const video = ana.page.locator('[data-testid="board-video-map"] video');
    await expect(video).toHaveCount(1, { timeout: 30_000 });
    expect(await video.getAttribute("src")).toContain(".verso-scene");
    // The file's name in nothing her page holds; her lists without it; its
    // own address refused.
    expect(await ana.page.content()).not.toContain("zqcaverna");
    const files = await invoke(ana.page, "list_files", {});
    expect(JSON.stringify(files)).not.toContain("zqcaverna");
    const status = await ana.page.evaluate(async ([id, p]) => (await fetch(`/f/${encodeURIComponent(id)}/${p}`)).status, [folder.id, VIDEO]);
    expect(status).not.toBe(200);
    // The game master covers it whole: the address is refused at once.
    const src = await video.getAttribute("src");
    await invoke(gm, "write_text", {
      path: "Cena.canvas",
      text: JSON.stringify({
        ...JSON.parse(BOARD),
        verso: { version: 1, drawing: [{ id: "n1", type: "rectangle", x: 0, y: 0, width: 600, height: 400, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 0, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: true, customData: { verso: { fog: { of: "cena", n: 1, op: ["all", "cover"] } } } }] },
      }),
      revision: (await invoke(gm, "read_text", { path: "Cena.canvas" })).revision,
    });
    await expect.poll(() => ana.page.evaluate(async (u) => (await fetch(u)).status, src), { timeout: 30_000 }).not.toBe(200);
  } finally {
    for (const c of opened) await c.close();
  }
});
