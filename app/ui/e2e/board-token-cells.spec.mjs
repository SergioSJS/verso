// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's size is in cells, never in units (ADR 0121 item 4; the
// maintainer's report of 2026-11-19 on the installed app). His case: a
// scene of his own (cells of 50) and a pasted Torre whose map is much
// bigger (cells of 150), a teleport between them. His token arrived in the
// Torre at its old size, tiny. Now, wherever a token lands in a scene, its
// box is `verso.token.size` cells of that scene's cell:
// - in Tokens mode (ADR 0124 R7: Jogar is gone) his key press onto the
//   point lands it 150 × 150 in the Torre, centred on the far point; ⌘Z
//   brings it back 50 × 50 on its square;
// - Alt-dragged in Tokens mode (his free move: the scene's edge is a wall
//   to a judged one) from his scene into the Torre: 150 × 150, snapped;
// - a note dropped into the Torre as a token: 150 × 150;
// - a token copied in his scene and pasted into the Torre: 150 × 150.

import { test, expect } from "./fixtures.mjs";

const UNDO = "ControlOrMeta+z";
const grid = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 });
const minha = { id: "minha", type: "group", label: "Minha", x: 0, y: 0, width: 500, height: 500, verso: { scene: { version: 1, grid: grid(50), teleports: [{ id: "tp-aaaaaaaa", at: [225, 225], to: "tp-bbbbbbbb", shown: true }] } } };
const torre = { id: "torre", type: "group", label: "Torre", x: 1000, y: 0, width: 1500, height: 1500, verso: { scene: { version: 1, grid: grid(150), teleports: [{ id: "tp-bbbbbbbb", at: [675, 675], to: "tp-aaaaaaaa", shown: true }] } } };
const hero = { id: "t1", type: "file", file: "Heroina.md", x: 150, y: 200, width: 50, height: 50, verso: { token: { size: 1, name: "Heroina" } } };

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
  await app.writeOutside("Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await app.writeOutside("Goblin.md", "---\ntipo: criatura\n---\n# Goblin\n");
  await app.writeOutside("Cena.canvas", layout({ nodes: [minha, torre, hero], edges: [] }));
  await app.folderChanged(["Heroina.md", "Goblin.md", "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** Both scenes in view. */
const frame = (page, cx = 1250, cy = 750, w = 2700, h = 1600) =>
  page.evaluate(([x, y, ww, hh]) => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / ww, st.height / hh);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - x, scrollY: st.height / (2 * zoom) - y } });
  }, [cx, cy, w, h]);

/** A board element's box, as the board has it. */
const boxOf = (page, id) =>
  page.evaluate((i) => {
    const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
    return e ? [e.x, e.y, e.width, e.height] : null;
  }, id);

/** The tokens of a note in the saved file, as boxes. */
const savedBoxes = async (app, file) => JSON.parse(await app.file("Cena.canvas")).nodes.filter((n) => n.file === file && n.verso?.token).map((n) => [n.x, n.y, n.width, n.height]);
const bySave = (check) => expect.poll(check, { timeout: 10000 });


test.describe("a token's size is in cells of the scene it lands in", () => {
  test("in Tokens mode, a teleport into the Torre's bigger cells lands it three times bigger, centred on the far point; ⌘Z brings it back", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await frame(page, 250, 250, 800, 800);
    await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Minha");
    await app.pickToken("t1");
    await page.keyboard.press("ArrowRight");
    // Before: [1650, 650, 50, 50] — its old size in units, tiny in the Torre.
    await expect.poll(() => boxOf(page, "t1")).toEqual([1600, 600, 150, 150]);
    // His camera goes with it: the chip names the Torre.
    await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Torre");
    const [x, y, w, h] = await boxOf(page, "t1");
    expect([x + w / 2, y + h / 2]).toEqual([1675, 675]);
    await bySave(() => savedBoxes(app, "Heroina.md")).toEqual([[1600, 600, 150, 150]]);
    // ⌘Z: back on the square it left in Minha, at Minha's size.
    await page.keyboard.press(UNDO);
    await expect.poll(() => boxOf(page, "t1")).toEqual([150, 200, 50, 50]);
    await bySave(() => savedBoxes(app, "Heroina.md")).toEqual([[150, 200, 50, 50]]);
  });

  test("Alt-dragged in Tokens mode from his scene into the Torre: three times bigger, snapped to its cells", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await frame(page);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    const from = await app.centerOf("t1");
    const to = await app.toPage(1310, 310);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 16 });
    await page.keyboard.down("Alt");
    await page.mouse.up();
    await page.keyboard.up("Alt");
    // Its centre let go at (1310, 310): a box of 150 about it, held to the Torre's cells.
    await expect.poll(() => boxOf(page, "t1")).toEqual([1300, 300, 150, 150]);
    await bySave(() => savedBoxes(app, "Heroina.md")).toEqual([[1300, 300, 150, 150]]);
  });

  test("a note dropped into the Torre as a token, and a token pasted there, take its cells", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await frame(page);
    // The drop: from the file tree onto the Torre, made a token.
    const row = page.locator('#notes li[data-path="Goblin.md"]');
    await row.scrollIntoViewIfNeeded();
    const r = await row.boundingBox();
    const at = await app.toPage(1910, 910);
    await page.mouse.move(r.x + 20, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y, { steps: 12 });
    await page.mouse.up();
    await expect(page.getByTestId("board-drop-ask-token")).toBeFocused();
    await page.keyboard.press("Enter");
    await bySave(() => savedBoxes(app, "Goblin.md")).toEqual([[1900, 900, 150, 150]]);

    // The paste: the hero copied in Minha (50 × 50), pasted with the pointer
    // in the Torre, in Desenho (Excalidraw's own copy and paste).
    await app.railMode("draw");
    await app.select("t1");
    const canvas = page.locator(".board-canvas .excalidraw");
    await canvas.focus();
    const clip = await page.evaluate(async () => {
      const dt = new DataTransfer();
      document.activeElement.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: dt }));
      await new Promise((res) => setTimeout(res, 20));
      return dt.getData("excalidraw/clipboard") || dt.getData("text/plain");
    });
    expect(clip).toContain("Heroina.md");
    const p = await app.toPage(1310, 1210);
    await page.mouse.move(p.x, p.y);
    await canvas.focus();
    await page.evaluate((c) => {
      const dt = new DataTransfer();
      dt.setData("excalidraw/clipboard", c);
      dt.setData("text/plain", c);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
    }, clip);
    // The copy is the Torre's size, on its cells; the hero in Minha keeps its own.
    await bySave(async () =>
      (await savedBoxes(app, "Heroina.md"))
        .sort((a, b) => a[0] - b[0])
        .map(([x, y, w, h]) => (x < 1000 ? [x, y, w, h] : ["torre", (x - 1000) % 150, y % 150, w, h])),
    ).toEqual([
      [150, 200, 50, 50],
      ["torre", 0, 0, 150, 150],
    ]);
  });
});
