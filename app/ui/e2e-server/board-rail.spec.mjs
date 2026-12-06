// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail at a real table (ADR 0124, steps R1 and R2, and the ping),
// against a real `verso serve`: a game master and a player who only sees
// the board and edits her sheet, in their own browsers (the rail is always
// on since R7).
//
// - She lands on the board in Tokens mode (no Jogar view) and drags her own
//   token on the board: the drop is a judged move, the game master's board
//   follows; through the wall it is refused.
// - His ping in the scene she sees reaches her window as a ring; his ping
//   in a scene she is not served reaches nothing of hers, not even its id
//   in the presence her window holds (a visibility canary).
// - "Trazer todos aqui": her window asks; Não keeps her view where it was;
//   with no answer in 5 s her view moves.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, walls: { version: 1, segments: [{ id: "zqwall", line: [350, 0, 350, 700] }] } } } },
    { id: "t-ana", type: "file", file: "Ficha.md", x: 210, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
    { id: "zqcovil", type: "group", label: "Zqcovil", x: 1400, y: 0, width: 700, height: 700, verso: { secret: true, scene: { version: 1, grid: GRID } } },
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
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

const xOf = (page) => page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().find((e) => e.id === "t-ana")?.x);
const view = (page) =>
  page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return { x: s.scrollX, y: s.scrollY, z: s.zoom.value, left: s.offsetLeft, top: s.offsetTop };
  });
/** A point of the board on the page. */
async function toPage(page, x, y) {
  const v = await view(page);
  return { x: (x + v.x) * v.z + v.left, y: (y + v.y) * v.z + v.top };
}
/** The presence this window holds of the others, as text (what it was told). */
const heard = (page) => page.evaluate(() => JSON.stringify([...window.__VERSO_TEST__.boardRoom.awareness.getStates()].filter(([id]) => id !== window.__VERSO_TEST__.boardRoom.awareness.clientID)));
const look = (page, scrollX, scrollY, zoom) => page.evaluate(([x, y, z]) => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: x, scrollY: y, zoom: { value: z } } }), [scrollX, scrollY, zoom]);

test("the rail at a table: her drag on the board is judged, the pings reach only what she sees, Trazer todos aqui asks her", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `rail-${info.project.name}${info.repeatEachIndex ? `-${info.repeatEachIndex}` : ""}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Trilho ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Trilho ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    await openBoard(gm, folder.id, "Cena");
    await openBoard(ana.page, folder.id, "Cena");
    const her = ana.page;

    // She lands on the board in Tokens mode; no Jogar view is drawn.
    await expect(her.getByTestId("board-rail")).toBeVisible({ timeout: 30_000 });
    await expect(her.getByTestId("board-play")).toHaveCount(0);
    await expect(her.getByTestId("board-rail-tokens")).toHaveAttribute("aria-pressed", "true");
    await expect(gm.getByTestId("board-rail")).toBeVisible();
    // Her secret scene is never on her board.
    await expect.poll(async () => her.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "t-ana")), { timeout: 30_000 }).toBe(true);
    expect(await her.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "zqcovil"))).toBe(false);

    // Her drag on the board: one cell left, judged, his board follows.
    await look(her, 100, 100, 1);
    await look(gm, 50, 100, 0.5);
    const from = await toPage(her, 245, 315);
    await her.mouse.move(from.x, from.y);
    await her.mouse.down();
    for (let i = 1; i <= 6; i++) await her.mouse.move(from.x - (70 * i) / 6, from.y);
    await expect(her.getByTestId("board-tokens-distance")).toHaveText(/^1,5\s?m$/);
    await her.mouse.up();
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(140);
    // Through the wall (x = 350): refused, the token stays.
    const at = await toPage(her, 175, 315);
    await her.mouse.move(at.x, at.y);
    await her.mouse.down();
    for (let i = 1; i <= 8; i++) await her.mouse.move(at.x + (280 * i) / 8, at.y);
    await her.mouse.up();
    await her.waitForTimeout(1500);
    expect(await xOf(gm)).toBe(140);

    // His ping in the scene she sees: a ring on her board.
    await gm.getByTestId("board-tokens-mode").focus();
    const spot = await toPage(gm, 500, 500);
    await gm.mouse.move(spot.x, spot.y);
    await gm.keyboard.press("k");
    await expect(gm.getByTestId("board-ping")).toHaveCount(1);
    await expect(her.getByTestId("board-ping")).toHaveCount(1, { timeout: 15_000 });
    await expect(her.getByTestId("board-ping-said")).toContainText("marcou um ponto");
    await expect(her.getByTestId("board-ping")).toHaveCount(0, { timeout: 6_000 });
    // His ping in the scene she is not served: nothing of it reaches her.
    await expect(gm.getByTestId("board-ping")).toHaveCount(0, { timeout: 6_000 });
    const hidden = await toPage(gm, 1700, 300);
    await gm.mouse.move(hidden.x, hidden.y);
    await gm.keyboard.press("k");
    await expect(gm.getByTestId("board-ping")).toHaveCount(1);
    await her.waitForTimeout(2000);
    await expect(her.getByTestId("board-ping")).toHaveCount(0);
    expect(await heard(her)).not.toContain("zqcovil");

    // Trazer todos aqui: she says Não, and stays.
    await look(gm, -1000, -600, 1);
    const home = await view(her);
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect(her.getByTestId("board-bring-ask")).toBeVisible({ timeout: 15_000 });
    await expect(her.getByTestId("board-bring-left")).toHaveText(/^[1-5] s$/);
    await her.getByTestId("board-bring-no").click();
    await her.waitForTimeout(6000);
    expect(await view(her)).toEqual(home);
    await expect(her.getByTestId("board-bring-ask")).toHaveCount(0);
    // Again, and she answers nothing: in 5 s her view moves.
    await gm.waitForTimeout(4500);
    await look(gm, -900, -500, 1);
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect(her.getByTestId("board-bring-ask")).toBeVisible({ timeout: 15_000 });
    await expect(her.getByTestId("board-bring-said")).toHaveText("O mestre moveu a sua visão.", { timeout: 15_000 });
    await expect.poll(async () => Math.abs((await view(her)).x - home.x) > 100, { timeout: 15_000 }).toBe(true);
    await expect(her.getByTestId("board-bring-ask")).toHaveCount(0);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});

// ADR 0124 R4 (Juntar, decided 2026-11-19): "Trazer todos aqui" also calls
// the players who are elsewhere. On another board, her window asks first
// (Não and the seconds); with no answer it opens the board and lands on the
// place he called her to (the maintainer, 2026-11-20), on the board; a call to a scene she is not served is sent her nothing (he is told who was left out) and she stays. Her scene chip lists only
// the scenes she is served (a visibility canary: the secret scene's name
// never reaches her).
test("Juntar: a player on another board is asked, then lands where he called her; a scene she is not served keeps her; her chip lists only her scenes", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(180_000);
  const tag = `juntar-${info.project.name}${info.repeatEachIndex ? `-${info.repeatEachIndex}` : ""}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Juntar ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Juntar ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    const other = await invoke(gm, "board_text", { json: JSON.stringify({ nodes: [{ id: "n1", type: "text", text: "Outro lugar", x: 0, y: 0, width: 200, height: 80 }, { id: "n2", type: "text", text: "Mais", x: 400, y: 0, width: 200, height: 80 }], edges: [] }) });
    expect(await invoke(gm, "create_file", { path: "Outro.canvas", base64: Buffer.from(other).toString("base64") })).toBe("Outro.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await ana.context.addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas", "Outro.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    await openBoard(gm, folder.id, "Cena");
    const her = ana.page;
    // Her chip on the scene board: her scenes only.
    await openBoard(her, folder.id, "Cena");
    await expect(her.getByTestId("board-rail")).toBeVisible({ timeout: 30_000 });
    await her.getByTestId("board-scene-bar-scene").click();
    await expect(her.getByTestId("board-scene-bar-scene-menu").getByRole("menuitemradio")).toHaveCount(1);
    expect(await her.getByTestId("board-scene-bar-scene-menu").textContent()).not.toContain("Zqcovil");
    await her.keyboard.press("Escape");
    // Elsewhere: the other board, no scene there.
    await her.keyboard.press("ControlOrMeta+p");
    const box = her.getByRole("combobox", { name: "Abrir…" });
    await box.fill("Outro");
    await expect(her.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Outro");
    await box.press("Enter");
    await expect.poll(() => her.evaluate(() => window.__VERSO_TEST__.board?.getSceneElements().some((e) => e.id === "n1") ?? false), { timeout: 30_000 }).toBe(true);
    // His list knows she is elsewhere.
    await gm.waitForTimeout(1500);
    await expect(gm.getByTestId("board-scene-bar")).toContainText("Em outra: Ana (Outro)");
    // Trazer todos aqui: she is asked; Não keeps her on the other board.
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect(her.getByTestId("table-call-ask")).toBeVisible({ timeout: 15_000 });
    await her.getByTestId("table-call-no").click();
    await her.waitForTimeout(6000);
    expect(await her.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "n1"))).toBe(true);
    // Called to a scene she is not served (his view on the secret Zqcovil):
    // sent nothing, and she stays on the other board.
    const centre = async (page, cx, cy, z) => {
      const s = await page.evaluate(() => window.__VERSO_TEST__.board.getAppState());
      await look(page, s.width / (2 * z) - cx, s.height / (2 * z) - cy, z);
    };
    await centre(gm, 1750, 350, 1);
    await gm.waitForTimeout(800);
    await gm.getByTestId("board-scene-bar-bring").click();
    // The server sends her nothing (decided 2026-12-06): he is told who was
    // left out, and to show the scene first; she sees no notice, no question.
    await expect(gm.locator("#status")).toContainText("Ana não vê esta cena: mostre a cena aos jogadores primeiro", { timeout: 15_000 });
    await expect(her.getByTestId("table-call-unseen")).toHaveCount(0);
    await expect(her.getByTestId("table-call-ask")).toHaveCount(0);
    await her.waitForTimeout(6000);
    await expect(her.getByTestId("table-call-unseen")).toHaveCount(0);
    await expect(her.getByTestId("table-call-ask")).toHaveCount(0);
    expect(await her.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "n1"))).toBe(true);
    expect(await heard(her)).not.toContain("zqcovil");
    // Again, on a spot of the Cripta away from her token, no answer: the
    // scene's board opens, her view centred on the place he
    // called her to — not on her token (the maintainer, 2026-11-20).
    // He looks at it close (zoom 3): her view of the place then leaves her
    // token's whole square out by more than 50 units each way; at zoom 2 her
    // view's edge passed 11 units from the token's middle.
    await centre(gm, 560, 560, 3);
    await gm.waitForTimeout(800);
    await gm.getByTestId("board-scene-bar-bring").click();
    await expect(her.getByTestId("table-call-ask")).toBeVisible({ timeout: 15_000 });
    await expect(her.getByTestId("table-call-ask")).toHaveCount(0, { timeout: 10_000 });
    await expect.poll(() => her.evaluate(() => window.__VERSO_TEST__.board?.getSceneElements().some((e) => e.id === "t-ana") ?? false), { timeout: 30_000 }).toBe(true);
    await expect(her.getByTestId("board-play")).toHaveCount(0);
    // Her camera at rest, on the place. This board was shown in her window
    // before: it opens where she last looked (on her token) and glides there
    // (380 ms); a read during the glide sees a camera on its way, its middle
    // near the place but its zoom still short — one such read saw her token
    // (a full server run, 2026-11-24).
    const cam = () => her.evaluate(() => {
      const s = window.__VERSO_TEST__.board.getAppState();
      return { x: s.scrollX, y: s.scrollY, z: s.zoom.value, w: s.width, h: s.height };
    });
    let rest = null;
    await expect.poll(async () => {
      const a = await cam();
      await her.waitForTimeout(300);
      const b = await cam();
      if (JSON.stringify(a) !== JSON.stringify(b)) return "moving";
      rest = b;
      const mid = { x: b.w / (2 * b.z) - b.x, y: b.h / (2 * b.z) - b.y };
      return Math.hypot(mid.x - 560, mid.y - 560) < 40 ? "on the place" : `at ${Math.round(mid.x)}, ${Math.round(mid.y)}`;
    }, { timeout: 15_000 }).toBe("on the place");
    // Centred on it, not only near: the landing is kept on the place when
    // the board grows just after it (765 then 791 px high left her middle
    // 7.6 units off, 2026-11-24).
    const mid = { x: rest.w / (2 * rest.z) - rest.x, y: rest.h / (2 * rest.z) - rest.y };
    expect(Math.hypot(mid.x - 560, mid.y - 560), `her view's middle ${JSON.stringify(mid)}`).toBeLessThan(2);
    // Her token's square (210, 280 to 280, 350) lies wholly outside her view.
    const shown = { left: -rest.x, top: -rest.y, right: rest.w / rest.z - rest.x, bottom: rest.h / rest.z - rest.y };
    const seen = 280 > shown.left && 210 < shown.right && 350 > shown.top && 280 < shown.bottom;
    expect(seen, `her token is not where he called her (her view ${JSON.stringify(shown)})`).toBe(false);
    expect(await heard(her)).not.toContain("zqcovil");
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
