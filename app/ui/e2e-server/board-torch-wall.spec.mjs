// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The edge of what a torch lights, where its circle meets a wall, in the
// game master's own masks as in a player's (the maintainer, 2026-11-23: "a
// visão de mestre ainda tem a quina na sombra"; "por que o mestre não usa a
// mesma função do jogador?"): with a token picked, and in fog mode, his
// masks are drawn by the same functions and round at the lights' reach as
// hers are — no ramp over the lit floor beside the wall, no teeth in the
// arc. Read from the veil's own canvas (`board-scene-grid`).

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 64, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
// A room 512 wide, its floor wall 224 below Bia's torch (reach 256): the
// circle meets the wall, the side walls out of reach.
const BOARD = JSON.stringify({
  nodes: [
    {
      id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: 1024, height: 768,
      verso: { scene: { version: 1, grid: GRID, vision: {}, light: "dark",
        walls: { version: 1, segments: [{ id: "zqw1", line: [64, 64, 960, 64] }, { id: "zqw2", line: [960, 64, 960, 640] }, { id: "zqw3", line: [960, 640, 64, 640] }, { id: "zqw4", line: [64, 640, 64, 64] }] } } },
    },
    { id: "t-ana", type: "file", file: "Ana.md", x: 128, y: 128, width: 64, height: 64, verso: { token: { size: 1, name: "Ana" } } },
    { id: "t-bia", type: "file", file: "Bia.md", x: 480, y: 384, width: 64, height: 64, verso: { token: { size: 1, name: "Bia", light: { bright: 3, dim: 6 } } } },
  ],
  edges: [],
});
const SHEET = (n, hp) => `# ${n}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${n}\nhp: ${hp}\nhp_current: ${hp}\n\`\`\`\n`;

const ids = (page) => page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).filter((e) => !e.isDeleted).map((e) => e.id));
const at = (page, id) => page.evaluate((i) => {
  const e = window.__VERSO_TEST__?.board?.getSceneElements().find((x) => x.id === i && !x.isDeleted);
  return e ? [e.x, e.y] : null;
}, id);

async function openBoard(page, folder) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill("Cena");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Cena");
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The table: the game master on the board, Ana and Bia reading the folder,
 *  each editing her sheet. */
async function table(browser, gm, info, label) {
  const tag = `${label}-${info.project.name}${info.repeatEachIndex ? `-${info.repeatEachIndex}` : ""}`;
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  await signedIn(gm, ADMIN.email, ADMIN.password);
  const folder = await api(gm, "POST", "/api/folders", { name: `Roda ${tag}` });
  await gm.goto(`/?folder=${folder.id}`);
  await expect(gm.locator("#folder")).toHaveText(`Roda ${tag}`, { timeout: 30_000 });
  await invoke(gm, "create_note", { name: "Ana", text: SHEET("Ana", 20) });
  await invoke(gm, "create_note", { name: "Bia", text: SHEET("Bia", 16) });
  const laid = await invoke(gm, "board_text", { json: BOARD });
  expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
  await invoke(gm, "campaign_make", { root: "" });
  const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
  const bia = await account(browser, gm, { email: `bia-${tag}@verso.test`, name: "Bia", password: "a senha da bia", folder: folder.id, role: "reader" });
  const status = await invoke(gm, "campaign_status", {});
  const id = (name) => status.players.find((p) => p.name === name).id;
  const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
  await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see", []) });
  await invoke(gm, "access_set", { paths: ["Ana.md"], change: set("see", [{ account: id("Ana"), level: "edit" }]) });
  await invoke(gm, "access_set", { paths: ["Bia.md"], change: set("see", [{ account: id("Bia"), level: "edit" }]) });
  await openBoard(gm, folder.id);
  await openBoard(ana.page, folder.id);
  await openBoard(bia.page, folder.id);
  return { folder, ana, bia };
}


/** The veil's alpha at board points on the screen, on the grid's canvas. */
const veil = (page, points) =>
  page.evaluate((pts) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-grid"]');
    const dpr = c.width / c.getBoundingClientRect().width;
    const z = s.zoom.value * dpr;
    const g = c.getContext("2d");
    // Those on the screen (a phone's shows part of the room).
    return pts
      .map(([x, y]) => [Math.round((x + s.scrollX) * z), Math.round((y + s.scrollY) * z)])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < c.width && y < c.height)
      .map(([x, y]) => g.getImageData(x, y, 1, 1).data[3]);
  }, points);

const O = [512, 416];
const R = 256;
const FLOOR = 640;
const MEETS = Math.sqrt(R * R - (FLOOR - O[1]) ** 2);
/** Clear of the grid's lines (one each 64). */
const offLine = (v) => Math.min(v % 64, 64 - (v % 64)) > 5;
const floor = [];
for (let x = Math.ceil(O[0] - MEETS + 16); x <= O[0] + MEETS - 16; x += 3) if (offLine(x)) floor.push([x, FLOOR - 7]);
const arc = (r) => {
  const out = [];
  for (let a = 182; a < 358; a += 0.5) {
    const [x, y] = [O[0] + r * Math.cos((a * Math.PI) / 180), O[1] + r * Math.sin((a * Math.PI) / 180)];
    if (offLine(x) && offLine(y)) out.push([x, y]);
  }
  return out;
};

async function round(page, what) {
  const inside = await veil(page, [[O[0] + 24, O[1] + 120]]);
  const at = await veil(page, floor);
  expect(at.length, "the floor is on the screen").toBeGreaterThan(20);
  expect(Math.max(...at), `${what}: the floor beside the wall is clear to the circle (${at.join(",")})`).toBeLessThanOrEqual(inside[0] + 20);
  const lit = await veil(page, arc(R - 11));
  expect(Math.max(...lit), `${what}: the arc is clear inside the circle, with no notch`).toBeLessThanOrEqual(inside[0] + 20);
  const dark = await veil(page, arc(R + 3));
  expect(Math.min(...dark), `${what}: and veiled past it, with no tooth`).toBeGreaterThan(inside[0] + 30);
}

test("a torch's circle meets a wall with no ramp, in the game master's masks as in a player's", async ({ browser, page: gm }, info) => {
  test.setTimeout(180_000);
  const { ana, bia } = await table(browser, gm, info, "roda");
  try {
    await expect.poll(() => ids(bia.page), { timeout: 30_000 }).toEqual(expect.arrayContaining(["t-bia"]));
    const look = (page, sel) =>
      page.evaluate((id) => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - 512, scrollY: s.height / 2 - 400, selectedElementIds: id ? { [id]: true } : {} } });
      }, sel);
    const steady = async (page, what) => expect(() => round(page, what)).toPass({ timeout: 20_000 });
    for (const [page, sel] of [[gm, "t-bia"], [bia.page, null]]) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await look(page, sel);
    }
    await steady(gm, "a token picked");
    await gm.getByTestId("board-scene-bar-fog-mode").click();
    await steady(gm, "a token picked in fog mode");
    await look(gm, null);
    await steady(gm, "fog mode");
    await steady(bia.page, "the player's");
  } finally {
    await ana.context.close().catch(() => {});
    await bia.context.close().catch(() => {});
  }
});
