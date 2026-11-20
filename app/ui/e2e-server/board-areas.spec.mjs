// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Area templates at a real table (ADR 0121 item 3, amended 2026-11-20; the
// maintainer's answers of 2026-11-19), against a real `verso serve`: a game
// master and two players who only see the board, Ana and Bia, in their own
// browsers, the mode rail on.
//
// - Ana places areas with the tool (Medir · Área), in a scene whose switch
//   "Players may annotate here" is off (answer 6) and into its fog
//   (answer 5): the game master's board holds each with her account as its
//   author and her name; hers never with the account.
// - Bia sees them, over the fog; she cannot move Ana's (answer 1): refused,
//   said.
// - The game master's area in a scene Ana is not served never reaches her
//   (a visibility canary).
// - The pause refuses Ana's new area (answer 6), said.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const FOG = { id: "nevoa", type: "rectangle", x: 0, y: 0, width: 8, height: 8, locked: true, opacity: 0, customData: { verso: { fog: { of: "cena", n: 1, op: ["rect", "cover", 420, 0, 280, 700] } } } };
const HIDDEN = { id: "zqarea", type: "rectangle", x: 1500, y: 100, width: 140, height: 140, locked: true, opacity: 0, frameId: "zqcovil", customData: { verso: { area: { of: "zqcovil", shape: "circle", at: [170, 170], size: 1, who: "zqmestre" } } } };
const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, annotate: "off", fogged: true } } },
    { id: "zqcovil", type: "group", label: "Zqcovil", x: 1400, y: 0, width: 700, height: 700, verso: { secret: true, scene: { version: 1, grid: GRID } } },
  ],
  edges: [],
  verso: { version: 1, drawing: [FOG, HIDDEN] },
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

const railOn = () => localStorage.setItem("verso.board.rail", "1");
const look = (page, scrollX, scrollY, zoom) => page.evaluate(([x, y, z]) => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: x, scrollY: y, zoom: { value: z } } }), [scrollX, scrollY, zoom]);
async function toPage(page, x, y) {
  const v = await page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return { x: s.scrollX, y: s.scrollY, z: s.zoom.value, left: s.offsetLeft, top: s.offsetTop };
  });
  return { x: (x + v.x) * v.z + v.left, y: (y + v.y) * v.z + v.top };
}
/** The areas a window's board holds: id, origin, who, author. */
const areas = (page) =>
  page.evaluate(() =>
    (window.__VERSO_TEST__?.board?.getSceneElementsIncludingDeleted() ?? [])
      .filter((e) => !e.isDeleted && e.customData?.verso?.area)
      .map((e) => ({ id: e.id, at: e.customData.verso.area.at, of: e.customData.verso.area.of, who: e.customData.verso.area.who ?? null, by: e.customData.verso.by ?? null })),
  );

/** Medir, then Área, on the rail. */
async function areaTool(page) {
  await page.getByTestId("board-rail").locator('[data-mode="measure"]').click();
  await page.getByTestId("board-measure-area").click();
  await expect(page.getByTestId("board-area")).toBeVisible();
}

test("players place areas over the fog whatever the annotation switch, change only their own, and the pause stops them", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(300_000);
  const tag = `areas-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await gm.context().addInitScript(railOn);
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Áreas ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Áreas ${tag}`, { timeout: 30_000 });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await ana.context.addInitScript(railOn);
    const bia = await account(browser, gm, { email: `bia-${tag}@verso.test`, name: "Bia", password: "a senha da bia", folder: folder.id, role: "reader" });
    opened.push(bia.context);
    await bia.context.addInitScript(railOn);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
    await openBoard(gm, folder.id, "Cena");
    await openBoard(ana.page, folder.id, "Cena");
    const her = ana.page;
    await expect(her.getByTestId("board-rail")).toBeVisible({ timeout: 30_000 });
    // The game master's area in the scene she is not served: never hers.
    await expect.poll(async () => (await areas(gm)).length, { timeout: 30_000 }).toBe(1);
    expect(await areas(her)).toEqual([]);

    // She places two areas, one in the lit half, one in the fog.
    await look(her, 50, 50, 1);
    await areaTool(her);
    for (const [x, y] of [
      [212, 208],
      [562, 208],
    ]) {
      const p = await toPage(her, x, y);
      await her.mouse.click(p.x, p.y);
    }
    await expect.poll(async () => (await areas(gm)).filter((a) => a.of === "cena").length, { timeout: 30_000 }).toBe(2);
    const held = (await areas(gm)).filter((a) => a.of === "cena");
    for (const a of held) {
      expect(a.who).toBe("Ana");
      expect(a.by).toMatch(/^[A-Za-z0-9_-]{8,}$/);
    }
    expect(held.map((a) => a.at).sort()).toEqual([
      [210, 210],
      [560, 210],
    ]);
    // Hers never carry the account; nor does anything she was told.
    for (const a of await areas(her)) expect(a.by).toBeNull();
    const hers = await her.evaluate(() => JSON.stringify(window.__VERSO_TEST__.board.getSceneElementsIncludingDeleted()));
    expect(hers).not.toContain(held[0].by);
    expect(hers).not.toContain("zqarea");
    expect(hers).not.toContain("zqmestre");

    // Bia sees both, the one in the fog too, never the hidden one.
    await openBoard(bia.page, folder.id, "Cena");
    await expect.poll(async () => (await areas(bia.page)).length, { timeout: 30_000 }).toBe(2);
    expect(JSON.stringify(await areas(bia.page))).not.toContain("zqmestre");
    // Her tool does not pick Ana's: a press on its origin says whose it is.
    await look(bia.page, 50, 50, 1);
    await areaTool(bia.page);
    const origin = await toPage(bia.page, 210, 210);
    await bia.page.mouse.click(origin.x, origin.y);
    await expect(bia.page.getByTestId("board-area-said")).toHaveText("Área de Ana");
    await expect(bia.page.getByTestId("board-area")).not.toHaveAttribute("data-picked", /.+/);
    // Sent all the same (a window that would): refused, said; his board keeps it where it was.
    const target = held[0].id;
    await bia.page.evaluate((i) => {
      const a = window.__VERSO_TEST__.board;
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === i ? { ...e, x: e.x + 70, customData: { ...e.customData, verso: { ...e.customData.verso, area: { ...e.customData.verso.area, at: [e.customData.verso.area.at[0] + 70, e.customData.verso.area.at[1]] } } }, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)),
        captureUpdate: "IMMEDIATELY",
      });
      const room = window.__VERSO_TEST__.boardRoom;
      room.scene(a.getSceneElementsIncludingDeleted(), a.getAppState().viewBackgroundColor, true);
      room.push();
    }, target);
    await expect(bia.page.locator("#status")).toHaveText("Só quem pôs esta área, ou o mestre, a muda.", { timeout: 30_000 });
    await bia.page.waitForTimeout(1000);
    expect((await areas(gm)).find((a) => a.id === target)?.at).toEqual(held[0].at);

    // Paused: her new area is refused, said; the game master holds still two.
    await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: true });
    const q = await toPage(her, 212, 488);
    await her.mouse.click(q.x, q.y);
    await expect(her.locator("#status")).toHaveText("O mestre pausou a cena: nada se move agora.", { timeout: 30_000 });
    await her.waitForTimeout(1000);
    expect((await areas(gm)).filter((a) => a.of === "cena").length).toBe(2);
    await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: false });
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
