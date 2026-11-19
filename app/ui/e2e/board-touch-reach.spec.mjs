// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A finger on the Prepare board at a low zoom (the polish round of
// 2026-11-19: a token shrank with the map and a phone's finger missed it):
// a token, a door button and a teleport point (in its editor) answer a
// finger 44 px across at any zoom, as in Play (board/playHit.ts), and are
// drawn as before. A tap 18 px off a token 10 px across selects it, a drag
// from there moves it as far as the finger goes; a tap on a door right
// beside the token is the token's (a token always wins over a door); a tap
// 16 px off a door far from every token opens it; in the teleport editor a
// tap 19 px off a point picks it. A phone (390 × 844), in Chromium, whose
// touch screen Playwright drives.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
// zqnear stands right beside the token t1; zqdoor far from every token.
const WALLS = { version: 1, segments: [{ id: "zqwall", line: [700, 0, 700, 1000] }, { id: "zqdoor", line: [700, 420, 700, 490], door: {} }, { id: "zqnear", line: [215, 140, 215, 210], door: {} }] };
const TELEPORTS = [{ id: "tp-aaaaaaaa", at: [1015, 805], to: "tp-bbbbbbbb", shown: true }, { id: "tp-bbbbbbbb", at: [1225, 805], to: "tp-aaaaaaaa", shown: true }];
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID, walls: WALLS, teleports: TELEPORTS } } };
const TOKEN = { id: "t1", type: "file", file: "Heroina.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } };

function layout(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => layout(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + layout(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}

async function openBoard(app) {
  await app.open("?vault=empty");
  await app.writeOutside("Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await app.writeOutside("Cena.canvas", layout({ nodes: [GROUP, TOKEN], edges: [] }));
  await app.folderChanged(["Heroina.md", "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The board at `zoom`, the board point (cx, cy) in the middle of the pane. */
const view = (page, zoom, cx, cy) =>
  page.evaluate(([z, x, y]) => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    a.updateScene({ appState: { zoom: { value: z }, scrollX: st.width / (2 * z) - x, scrollY: st.height / (2 * z) - y, selectedElementIds: {} } });
  }, [zoom, cx, cy]);
const selected = (page) => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds));
const tokenAt = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")).then((e) => ({ x: e.x, y: e.y }));

test.describe("a finger on the Prepare board", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test.beforeEach(async ({}, info) => {
    test.skip(info.project.name !== "chromium", "Playwright's touch screen is Chromium's");
  });

  test("a small token and a door answer 44 px across; a token wins over the door beside it", async ({ app, page }) => {
    await openBoard(app);
    await view(page, 0.15, 400, 300);
    await page.waitForTimeout(200);
    const t = await app.centerOf("t1");
    const near = page.locator('.board-door[data-door="zqnear"]');
    const door = page.locator('.board-door[data-door="zqdoor"]');
    await expect(near).toBeVisible();
    // Drawn as before: a token 10.5 px across, a door button of 12 px.
    expect((await near.boundingBox()).width).toBeLessThanOrEqual(13);

    // A tap 18 px left of the token's middle: the token.
    await page.touchscreen.tap(t.x - 18, t.y);
    await expect.poll(() => selected(page)).toEqual(["t1"]);
    await view(page, 0.15, 400, 300);
    await page.waitForTimeout(500);

    // A tap on the door right beside the token: the token, the door untouched.
    const nearWas = await near.getAttribute("data-state");
    const nb = await near.boundingBox();
    await page.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2);
    await expect.poll(() => selected(page)).toEqual(["t1"]);
    await page.waitForTimeout(400);
    await expect(near).toHaveAttribute("data-state", nearWas);
    await view(page, 0.15, 400, 300);
    await page.waitForTimeout(500);

    // A tap 16 px above a door far from every token: it opens.
    const was = await door.getAttribute("data-state");
    const db = await door.boundingBox();
    await page.touchscreen.tap(db.x + db.width / 2, db.y + db.height / 2 - 16);
    await expect(door).not.toHaveAttribute("data-state", was);
    expect(await selected(page)).toEqual([]);
  });

  test("a drag that starts 18 px off a small token moves it as far as the finger goes", async ({ app, page }) => {
    await openBoard(app);
    await view(page, 0.15, 400, 300);
    await page.waitForTimeout(200);
    const t = await app.centerOf("t1");
    const from = await tokenAt(page);
    const cdp = await page.context().newCDPSession(page);
    const at = (x, y) => [{ x, y, id: 1 }];
    const [x0, y0] = [t.x - 18, t.y + 4];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(x0, y0) });
    // 10 steps of 6 px: 60 px, 400 board units at 15 %.
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x0 + 6 * i, y0) });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect.poll(async () => (await tokenAt(page)).x - from.x).toBeGreaterThan(300);
    const to = await tokenAt(page);
    expect(to.x - from.x).toBeLessThan(500);
    expect(Math.abs(to.y - from.y)).toBeLessThan(71);
  });

  test("in the teleport editor a tap 19 px off a point picks it", async ({ app, page }) => {
    await openBoard(app);
    // On the bar itself, or behind its ⋯ when the bar is full.
    const tool = page.getByTestId("board-scene-bar").getByTestId("board-scene-bar-teleports");
    if (await tool.isVisible()) await tool.click();
    else {
      await page.getByTestId("board-scene-bar-more").click();
      await page.getByTestId("board-scene-bar-more-menu").getByTestId("board-scene-bar-teleports").click();
    }
    await expect(page.getByTestId("board-teleports")).toBeVisible();
    await view(page, 0.3, 1015, 805);
    await page.waitForTimeout(200);
    const p = await app.toPage(1015, 805);
    await page.touchscreen.tap(p.x, p.y + 19);
    await expect(page.getByTestId("board-tp-picked")).toHaveAttribute("data-picked", "tp-aaaaaaaa");
  });
});
