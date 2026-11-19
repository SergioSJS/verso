// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The ruler (ADR 0121 item 3, step T3), as lesson 24's "The ruler" teaches
// it: on a scene with a square grid (5 ft a cell, 5-10-5 diagonals) it
// measures by dragging (the triage of 2026-11-19: a drag is a straight
// line, a click while dragging a corner, the release its end, a click
// after it nothing) and by the keyboard, in the scene's units; shared live as a presence with a synced folder's room
// (what is sent is the scene and the points; what a friend sends is drawn);
// never written to the file; and, at a phone's size (390 x 844), reached
// from the ⋯ sheet and touched. Also: no scene with a grid, no ruler.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const BOARD = "Cena.canvas";
const SCENE = { version: 1, grid: { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5" } };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 800, verso: { scene: SCENE } };
const CARD = { id: "nota", type: "text", text: "Goblin", x: 25, y: 25, width: 50, height: 50 };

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

async function openBoard(app, nodes, { live = false } = {}) {
  await app.open("");
  if (live) {
    await app.page.evaluate(() => (window.__harness.rooms.up = true));
    await app.page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
  }
  await app.writeOutside(BOARD, layout({ nodes, edges: [] }));
  await app.folderChanged([BOARD], true);
  await expect(app.page.locator("#notes")).toContainText(BOARD);
  await app.quickOpen("Cena");
  await app.boardReady();
}

/** A point of the board (scene units) on the page. */
const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

const text = (page) => page.getByTestId("board-ruler-text");
const sent = (page) => page.evaluate(() => window.__VERSO_TEST__.boardRoom.awareness.getLocalState().ruler ?? null);

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("the ruler measures in the scene's units by drag, tap and keyboard, and the file is never touched", async ({ app, page }) => {
      await openBoard(app, [GROUP, CARD]);
      await app.settledView();
      // Where it is: a button on a desktop, a verb of the ⋯ sheet on a phone.
      if (size) {
        await page.locator(".pane.focused .phone-title").click();
        const verb = page.locator('.phone-sheet-board [data-verb="ruler"]');
        await expect(verb).toBeVisible();
        await verb.click();
      } else {
        await page.getByTestId("board-scene-bar-ruler").click();
      }
      const layer = page.getByTestId("board-ruler");
      await expect(layer).toBeVisible();
      await expect(layer).toBeFocused();
      const before = await app.file(BOARD);

      // A drag from one cell's middle to another: 4 cells straight, 20 ft.
      const a = await onPage(page, 125, 125);
      const b = await onPage(page, 325, 125);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await page.mouse.up();
      await expect(text(page)).toContainText("20 ft: 4 células de 5 ft, 2 pontos");

      // A click after the drag adds no bend: the measure stays as it was.
      const c = await onPage(page, 325, 275);
      await page.mouse.click(c.x, c.y);
      await page.waitForTimeout(300);
      await expect(text(page)).toContainText("20 ft: 4 células de 5 ft, 2 pontos");
      await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-rulers", "1");

      // While dragging, a click of the other button is a corner: 4 cells
      // right, then 3 down; the release ends it, and it stays shown.
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await page.mouse.down({ button: "right" });
      await page.mouse.up({ button: "right" });
      await page.mouse.move(c.x, c.y, { steps: 6 });
      await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 3 pontos");
      await page.mouse.up();
      await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 3 pontos");
      await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-rulers", "1");
      await expect(page.locator(".context-menu, .menu:not([hidden])")).toHaveCount(0);

      // Space while dragging is a corner too; the next drag replaces the measure.
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await expect(text(page)).toContainText("20 ft: 4 células de 5 ft, 2 pontos");
      await page.keyboard.press(" ");
      await page.mouse.move(c.x, c.y, { steps: 6 });
      await page.mouse.up();
      await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 3 pontos");

      // The keyboard: Backspace takes the corner back; arrows move the end.
      await layer.focus();
      await page.keyboard.press("Backspace");
      await expect(text(page)).toContainText("20 ft: 4 células de 5 ft, 2 pontos");
      await page.keyboard.press("ArrowRight");
      await expect(text(page)).toContainText("25 ft: 5 células de 5 ft, 2 pontos");
      await page.keyboard.press("Shift+ArrowDown");
      // 5 cells right, 5 down: 5 + floor(5 / 2) = 7 cells.
      await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 2 pontos");
      await expect(page.getByTestId("board-ruler-said")).toContainText("35 ft");

      // Esc clears the ruler; Done leaves the mode.
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-rulers", "0");
      await expect(layer).toBeVisible();
      await page.getByTestId("board-ruler-done").click();
      await expect(layer).toHaveCount(0);

      // Never written to the file.
      await page.waitForTimeout(1500);
      expect(await app.file(BOARD)).toBe(before);
    });
  });
}

test("a second finger's tap while a finger drags is a corner; the lift ends the measure", async ({ app, page }) => {
  await openBoard(app, [GROUP, CARD]);
  await app.settledView();
  await page.getByTestId("board-scene-bar-ruler").click();
  const a = await onPage(page, 125, 125);
  const b = await onPage(page, 325, 125);
  const c = await onPage(page, 325, 275);
  // Touch pointers made by hand: Playwright's touchscreen only taps.
  const touch = (type, id, at, primary = id === 1) =>
    page.getByTestId("board-ruler").evaluate((el, [type, id, x, y, primary]) => {
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: primary, clientX: x, clientY: y, buttons: type === "pointerup" ? 0 : 1, button: 0, bubbles: true, cancelable: true }));
    }, [type, id, at.x, at.y, primary]);
  await touch("pointerdown", 1, a);
  for (let i = 1; i <= 6; i++) await touch("pointermove", 1, { x: a.x + ((b.x - a.x) * i) / 6, y: a.y });
  await expect(text(page)).toContainText("20 ft: 4 células de 5 ft, 2 pontos");
  // The second finger taps, anywhere: a corner where the line has got to.
  const far = await onPage(page, 700, 600);
  await touch("pointerdown", 2, far);
  await touch("pointerup", 2, far);
  for (let i = 1; i <= 6; i++) await touch("pointermove", 1, { x: b.x, y: b.y + ((c.y - b.y) * i) / 6 });
  await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 3 pontos");
  await touch("pointerup", 1, c);
  await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 3 pontos");
  // A tap with no drag changes nothing.
  await touch("pointerdown", 1, a);
  await touch("pointerup", 1, a);
  await expect(text(page)).toContainText("35 ft: 7 células de 5 ft, 3 pontos");
});

test("the hint bar says how the ruler works now", async ({ app, page }) => {
  await openBoard(app, [GROUP, CARD]);
  await app.settledView();
  await page.getByTestId("board-scene-bar-ruler").click();
  const bar = page.getByTestId("board-ruler");
  await expect(bar).toContainText("durante o arraste, um clique marca uma curva");
  await expect(bar).not.toContainText("um toque acrescenta um ponto");
});

test("a board with no scene has no ruler", async ({ app, page }) => {
  await openBoard(app, [CARD]);
  await expect(page.getByTestId("board-scene-bar-ruler")).toHaveCount(0);
});

test("a ruler is told to the room as a scene and points, put down with Done, and a friend's is drawn", async ({ app, page }) => {
  await openBoard(app, [GROUP, CARD], { live: true });
  await app.settledView();
  await page.getByTestId("board-scene-bar-ruler").click();
  const a = await onPage(page, 125, 125);
  const b = await onPage(page, 275, 125);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => sent(page)).toEqual({ scene: "cena", points: [[125, 125], [275, 125]] });
  await page.getByTestId("board-ruler-done").click();
  await expect.poll(() => sent(page)).toBeNull();

  // A friend measures on the same scene: drawn, and said once she pauses.
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Bia", { ruler: { scene: "cena", points: [[75, 75], [75, 325]] } }));
  await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-rulers", "1");
  await expect(page.getByTestId("board-ruler-others")).toContainText("Bia mede 25 ft", { timeout: 6000 });
  // A ruler of a scene this window does not have, and one that is not one, are not drawn.
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Bia", { ruler: { scene: "outra", points: [[75, 75], [75, 325]] } }));
  await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-rulers", "0");
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Bia", { ruler: { scene: "cena", points: "x" } }));
  await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-rulers", "0");
});
