// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The maintainer's test of 2026-11-18 on a real server, its findings about
// the token's HUD and the notices (ADR 0121 items 4 and 13):
// - the HP pill lay over "Esconder dos jogadores" (half of it on a desktop,
//   nearly all on a phone): at every zoom, on the board and in Play, no part
//   of the HUD lies over another, over the token or over a bar on the pane;
// - a token under a bar on the pane's top (Alt-drag to the top) keeps its
//   HUD under the bar;
// - "Bloqueado" stayed, in the status bar and over the board, after the
//   next steps were taken, and when the Névoa tool opened, with the
//   "Paredes" tooltip of a button that slid under the resting pointer.

import { test, expect } from "./fixtures.mjs";
import { hudRound } from "./hud.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
// A wall right of the token: a step to the right is refused.
const WALLS = { version: 1, segments: [{ id: "parede", line: [210, 0, 210, 1000] }] };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID, walls: WALLS } } };
const TOKEN = { id: "t1", type: "file", file: "Goblin.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1 } } };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n\n```statblock\nlayout: cairn-monster\nname: Goblin\nhp: 12\nhp_current: 7\n```\n";
const BLOCKED = "Bloqueado: o token não pode ir até lá.";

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
  await app.open("");
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside("Cena.canvas", layout({ nodes: [SCENE, TOKEN], edges: [] }));
  await app.folderChanged(["Goblin.md", "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The board's view: the token's middle at (`px`, `py`) of the canvas, at `zoom`. */
const viewAt = (page, zoom, px, py) =>
  page.evaluate(
    ([z, x, y]) => {
      const a = window.__VERSO_TEST__.board;
      const e = a.getSceneElements().find((q) => q.id === "t1");
      a.updateScene({ appState: { zoom: { value: z }, scrollX: x / z - (e.x + e.width / 2), scrollY: y / z - (e.y + e.height / 2) } });
    },
    [zoom, px, py],
  );

const SHOTS = process.env.SHOTS;

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("the HUD at every zoom, on the board and in Play: no part over another, over the token or over a bar", async ({ app, page }, info) => {
      await openBoard(app);
      const kind = size ? "phone" : "desktop";
      const token = page.locator('[data-testid="board-token"][data-token="t1"]');
      const hud = page.getByTestId("board-token-panel");
      await app.select("t1");
      await expect(hud).toBeVisible();
      await expect(page.getByTestId("board-token-panel-value")).toHaveText("7 / 12");
      await expect(page.getByTestId("board-token-panel-hide")).toBeVisible();
      const pane = await page.locator(".board-canvas").boundingBox();
      // A token of 21 px to one of 112: the column of two is taller than
      // the smaller ones, and the pill clears it.
      for (const zoom of [0.3, 0.45, 0.6, 0.8, 1, 1.6]) {
        await viewAt(page, zoom, pane.width / 2, pane.height / 2);
        await page.waitForTimeout(120);
        if ((await hud.getAttribute("data-mode")) !== "ring") continue;
        await hudRound(page, token, ".board-canvas");
        if (SHOTS && info.project.name === "chromium" && zoom === 0.45) await page.screenshot({ path: `${SHOTS}/hud-board-small-${kind}.png` });
      }
      // Under the board's own tools at the pane's top: the HUD under them.
      await viewAt(page, 0.6, pane.width / 2, 24);
      await page.waitForTimeout(500);
      await expect(hud).toHaveAttribute("data-mode", "ring");
      await hudRound(page, token, ".board-canvas");
      if (SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${SHOTS}/hud-board-top-${kind}.png` });

      // In Play: the same, at Play's zoom and zoomed out.
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
      await viewAt(page, 1, pane.width / 2, pane.height / 2);
      if (size) await app.boardVerb("play", "board-scene-bar-play");
      else await page.getByTestId("board-scene-bar-play").click();
      const play = page.getByTestId("board-play");
      await expect(play).toBeVisible();
      const ptok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
      await expect(ptok).toBeVisible();
      const b = await ptok.boundingBox();
      if (size) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      const phud = play.getByTestId("board-token-panel");
      for (let i = 0; i < 3; i++) {
        await expect(phud).toBeVisible();
        if ((await phud.getAttribute("data-mode")) === "ring") await hudRound(page, ptok, '[data-testid="board-play-stage"]', play);
        if (SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${SHOTS}/hud-play-${i}-${kind}.png` });
        // Smaller: the wheel with Ctrl, as a pinch (a notch at most a notch's step: six of them).
        const st = await page.getByTestId("board-play-stage").boundingBox();
        await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2);
        await page.keyboard.down("Control");
        for (let n = 0; n < 6; n++) await page.mouse.wheel(0, 240);
        await page.keyboard.up("Control");
        await page.waitForTimeout(200);
      }
    });
  });
}

test("a refused step's line goes with the next step, in the status bar too; and with a tool opened, with no stray tooltip", async ({ app, page }) => {
  await openBoard(app);
  await page.getByTestId("board-scene-bar-play").click();
  const play = page.getByTestId("board-play");
  const ptok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
  await expect(ptok).toBeVisible();
  const b = await ptok.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(play.getByTestId("board-token-panel")).toBeVisible();
  const said = page.getByTestId("board-play-move-said");
  const status = page.locator("#status");
  // Into the wall: refused, said over Play; the room's answer in the status bar
  // (a server's, written as boardLive writes it: this harness has no room).
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveAttribute("data-shown", "1");
  await expect(said).toHaveText(BLOCKED);
  await page.evaluate((t) => void (document.getElementById("status").textContent = t), BLOCKED);
  // The next step, accepted: both go.
  await page.keyboard.press("ArrowDown");
  await expect(said).toHaveAttribute("data-shown", "0");
  await expect(status).not.toHaveText(BLOCKED);
  await expect.poll(() => page.evaluate(() => { const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t1"); return [e.x, e.y]; })).toEqual([140, 210]);
  // The step's save says "Salvo." for a moment: past it, before the next.
  await expect(status).toHaveText("", { timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(status).toHaveText("");
  // Refused again; a drag that starts puts it away as well.
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveAttribute("data-shown", "1");
  await page.evaluate((t) => void (document.getElementById("status").textContent = t), BLOCKED);
  const c = await ptok.boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await expect(said).toHaveAttribute("data-shown", "0");
  await expect(status).toHaveText("");
  await page.mouse.up();
  // A door's line is a finished action's: the next press puts it away (the
  // gate of 2026-11-18: "Porta fechada." stood while a note was dropped).
  await page.evaluate(() => void (document.getElementById("status").textContent = "Porta fechada."));
  await status.click();
  await expect(status).toHaveText("");
  // Any other words in the status bar stay (a press with no step after it).
  await page.evaluate(() => void (document.getElementById("status").textContent = "A conexão caiu e a nota foi relida do servidor."));
  await status.click();
  await expect(status).toHaveText("A conexão caiu e a nota foi relida do servidor.");

  // Refused once more, then a tool opened from Play's bar: no refusal over
  // the board, and no tooltip of a button that came under the still pointer.
  if (!(await play.getByTestId("board-token-panel").isVisible())) {
    const d = await ptok.boundingBox();
    await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2);
  }
  await expect(play.getByTestId("board-token-panel")).toBeVisible();
  // The keys back in Play (the status bar's click took them).
  await page.getByTestId("board-play-stage").focus();
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveAttribute("data-shown", "1");
  const tool = (await page.getByTestId("board-play-fog").count()) > 0 ? "board-play-fog" : "board-play-walls-edit";
  await page.getByTestId(tool).click();
  await expect(play).toBeHidden();
  await page.waitForTimeout(700);
  await expect(page.getByTestId("board-move-said")).not.toHaveAttribute("data-shown", "1");
  await expect(page.getByTestId("bar-tip")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tool-opened-no-stale.png` });
  // A pointer that moves onto a button still shows its tip.
  const walls = page.getByTestId("board-scene-bar-ruler");
  await walls.hover();
  await expect(page.getByTestId("bar-tip")).toBeVisible({ timeout: 2000 });
});
