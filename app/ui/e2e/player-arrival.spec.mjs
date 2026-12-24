// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's first minutes at a table (the VTT review of 2026-12-22): a
// window with no tab lands on the board the table is playing, her token in
// view; with nowhere to play, on the table's page. Never on what she may not
// see, never over a tab she has. `@layout`: the phone is where it was seen.

import { expect, test } from "./fixtures.mjs";
import { boardOf, layout, shoot } from "./board-rail-kit.mjs";
import { drawDungeon } from "./board-vtt-dungeon.mjs";

const RELEASED = (path) => ({ path, released: true, secret_name: false, grant: { kind: "none" } });

/** A player's folder with a table at Mundo and two boards, no tab open. */
async function table(app, { now = null, boards = true, hide = null, board = boardOf({ two: true }) } = {}) {
  const { page } = app;
  await app.open("?vault=empty&table=player");
  await app.writeOutside("Mundo/Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await app.writeOutside("Mundo/Pista.md", "# Pista\n");
  const files = ["Mundo/Heroina.md", "Mundo/Pista.md"];
  if (boards) {
    await drawDungeon(page, "Mundo/mapa.png");
    await app.writeOutside("Mundo/Cena.canvas", layout(board));
    await app.writeOutside("Mundo/Atlas.canvas", layout({ nodes: [{ id: "a", type: "text", text: "Atlas do mundo", x: 0, y: 0, width: 300, height: 120 }], edges: [] }));
    files.push("Mundo/Cena.canvas", "Mundo/Atlas.canvas", "Mundo/mapa.png");
  }
  await app.folderChanged(files, true);
  await page.evaluate(([place, released, hidden]) => {
    const h = window.__harness;
    h.campaign.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    for (const n of released) if (n.path !== hidden) h.campaign.notes.set(n.path, n);
    h.campaign.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "player", account: "acc-ana" } });
    h.campaign.sets.set("Mundo/Heroina.md", { whole: "see", rows: new Map([["acc-ana", "edit"]]) });
    h.play.now = place;
  }, [now, files.map(RELEASED), hide]);
}

/** The folder opened again: what the window does when the server's folder comes in. */
const enter = (app) => app.emit("folder-handed", "main");
const front = (page) => page.locator(".pane .leaf:not([hidden])");
const tabs = (page) => page.evaluate(() => document.querySelectorAll(".pane .tab").length);

test("a player with no tab lands on the board the table plays, her token in view @layout", async ({ app, page }, info) => {
  await table(app, { now: { board: "Mundo/Cena.canvas", scene: "torre" } });
  await enter(app);
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await app.boardReady();
  await app.settledView();
  // Her token of that scene is on the screen, large enough to be hers.
  await expect.poll(() => page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const t = a.getSceneElements().find((e) => JSON.stringify([e.id, e.customData ?? {}]).includes('"t2"'));
    if (!t) return "no token";
    const x = (t.x + s.scrollX) * s.zoom.value;
    const y = (t.y + s.scrollY) * s.zoom.value;
    return x > 0 && y > 0 && x < s.width && y < s.height && t.width * s.zoom.value >= 24;
  })).toBe(true);
  expect(await tabs(page)).toBe(1);
  // As told: no word of a call, nothing to go back to.
  await expect(page.getByTestId("board-called-note")).toHaveCount(0);
  await shoot(page, info, "arrival-board");
});

// An iPad's browser, 2026-12-23: the table plays where the game master looks,
// and her token was in the other scene of that board. Every first visit came
// in at his scene, with a note that hers was elsewhere; a reload took her to it.
test("the game master in another scene of the board: she comes in at her own token @layout", async ({ app, page }) => {
  const two = boardOf({ two: true });
  await table(app, { now: { board: "Mundo/Cena.canvas", scene: "torre" }, board: { ...two, nodes: two.nodes.filter((n) => n.id !== "t2") } });
  await enter(app);
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await app.boardReady();
  await app.settledView();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const t = a.getSceneElements().find((e) => JSON.stringify([e.id, e.customData ?? {}]).includes('"t1"'));
    if (!t) return "no token";
    const x = (t.x + s.scrollX) * s.zoom.value;
    const y = (t.y + s.scrollY) * s.zoom.value;
    return x > 0 && y > 0 && x < s.width && y < s.height && t.width * s.zoom.value >= 24;
  })).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1)?.scene)).toBe("cena");
});

// The same browser: the board takes the focus as it lands, with no press yet,
// and a dark frame stood around the map until the first tap.
test("on a touch screen no focus frame stands around the board she comes in at, until a real key @layout", async ({ app, page }) => {
  await table(app, { now: { board: "Mundo/Cena.canvas", scene: "torre" } });
  test.skip(!(await page.evaluate(() => matchMedia("(hover: none) and (pointer: coarse)").matches)), "a touch screen's");
  await enter(app);
  await app.boardReady();
  const layer = page.getByTestId("board-tokens-mode");
  await expect(layer).toBeFocused();
  const frame = () => layer.evaluate((e) => getComputedStyle(e).boxShadow);
  await expect.poll(frame).toBe("none");
  // A tablet's keyboard: the frame is how it says where the keys go.
  await page.keyboard.press("Shift");
  await expect(layer).toBeFocused();
  if (await layer.evaluate((e) => e.matches(":focus-visible"))) await expect.poll(frame).not.toBe("none");
});

test("with no board told, the table's first board she sees; none hidden from her is opened @layout", async ({ app, page }) => {
  // Atlas comes first in the list, and is hidden from her.
  await table(app, { hide: "Mundo/Atlas.canvas" });
  await enter(app);
  await app.boardReady();
  expect(await page.evaluate(() => window.__harness.calls.filter((c) => c.cmd === "read_text").map((c) => c.args.path))).not.toContain("Mundo/Atlas.canvas");
  await expect(front(page)).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1)?.board)).toBe("Mundo/Cena.canvas");
});

test("with no board at all, the table's page, where Entrar na Mesa is @layout", async ({ app, page }, info) => {
  await table(app, { boards: false });
  await enter(app);
  await expect(page.getByRole("button", { name: "Entrar na Mesa" })).toBeVisible();
  await shoot(page, info, "arrival-page");
});

test("a player who has a tab stays on it", async ({ app, page }) => {
  await table(app, { now: { board: "Mundo/Cena.canvas", scene: null } });
  await page.evaluate(() => window.__harness.emit("campaign-changed", { paths: [] }));
  await app.quickOpen("Pista");
  await expect(front(page)).toContainText("Pista");
  // The layout is kept a moment after the change.
  await expect.poll(() => page.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith("verso.spaces:") && v.includes("Pista")))).toBe(true);
  const asked = await page.evaluate(() => window.__harness.calls.filter((c) => c.cmd === "table_dashboard").length);
  await enter(app);
  await expect(front(page)).toContainText("Pista");
  await page.waitForTimeout(500);
  expect(await tabs(page)).toBe(1);
  expect(await page.evaluate(() => window.__harness.calls.filter((c) => c.cmd === "table_dashboard").length)).toBe(asked);
});

// The review of 2026-12-22: the window opened again with her sheet in front;
// she came to the board later and met the whole map, her token 10 px wide.
test("a board that waited in a tab behind lands on her token when she comes to it @layout", async ({ app, page }, info) => {
  await table(app, { now: { board: "Mundo/Cena.canvas", scene: null } });
  await page.evaluate(() => window.__harness.emit("campaign-changed", { paths: [] }));
  await app.quickOpen("Heroina");
  const kept = () => page.evaluate(() => Object.entries(localStorage).find(([k, v]) => k.startsWith("verso.spaces:") && v.includes("Heroina"))?.[0]);
  await expect.poll(kept).toBeTruthy();
  // The board in a tab before hers, as this window (just loaded) never showed it.
  await page.evaluate((k) => {
    const o = JSON.parse(localStorage.getItem(k));
    const pane = o.spaces[0].layout.tabs ? o.spaces[0].layout : o.spaces[0].layout.children[0];
    pane.tabs = [{ path: "Mundo/Cena.canvas", kind: "board", pinned: false }, pane.tabs.find((t) => t.path.includes("Heroina"))];
    pane.active = 1;
    localStorage.setItem(k, JSON.stringify(o));
  }, await kept());
  await enter(app);
  await expect(front(page)).toContainText("Heroína");
  // Longer than a landing waits for her tokens.
  await page.waitForTimeout(4500);
  await page.evaluate(() => document.querySelectorAll(".pane .tab")[0].click());
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const t = a.getSceneElements().find((e) => JSON.stringify([e.id, e.customData ?? {}]).includes('"t1"'));
    if (!t) return "no token";
    const x = (t.x + s.scrollX) * s.zoom.value;
    const y = (t.y + s.scrollY) * s.zoom.value;
    return x > 0 && y > 0 && x < s.width && y < s.height && t.width * s.zoom.value >= 24;
  })).toBe(true);
  await shoot(page, info, "arrival-behind");
});

// On a real phone, 2026-12-23: the first opening after an install was slower
// than the landing's wait, and she was left on the whole map.
for (const moved of [false, true]) {
  test(moved ? "whose the tokens are known late, and she looked elsewhere meanwhile: she stays @layout" : "whose the tokens are known late: she is taken to hers then @layout", async ({ app, page }) => {
    await table(app, { now: { board: "Mundo/Cena.canvas", scene: null } });
    const own = (how) => page.evaluate((h) => window.__harness.campaign.sets.set("Mundo/Heroina.md", { whole: "see", rows: new Map([["acc-ana", h]]) }), how);
    await own("see");
    await enter(app);
    await expect(page.getByTestId("board-rail")).toBeVisible();
    await app.boardReady();
    await app.settledView();
    const view = () => page.evaluate(() => {
      const s = window.__VERSO_TEST__.board.getAppState();
      return [s.scrollX, s.scrollY, s.zoom.value].map((n) => Math.round(n * 100) / 100).join(" ");
    });
    await page.waitForTimeout(2500);
    if (moved) await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      a.updateScene({ appState: { scrollX: a.getAppState().scrollX + 200 } });
    });
    await page.waitForTimeout(2500);
    const before = await view();
    await own("edit");
    await page.evaluate(() => window.__harness.emit("access-changed", { paths: ["Mundo/Heroina.md"] }));
    await expect(page.getByTestId("board-rail-mine")).toBeVisible();
    if (moved) {
      await page.waitForTimeout(600);
      expect(await view()).toBe(before);
    } else {
      await expect.poll(view).not.toBe(before);
      await expect.poll(() => page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const t = a.getSceneElements().find((e) => JSON.stringify([e.id, e.customData ?? {}]).includes('"t1"'));
        const x = (t.x + s.scrollX) * s.zoom.value;
        const y = (t.y + s.scrollY) * s.zoom.value;
        return x > 0 && y > 0 && x < s.width && y < s.height && t.width * s.zoom.value >= 24;
      })).toBe(true);
    }
  });
}
