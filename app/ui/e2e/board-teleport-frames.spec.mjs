// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A teleport lands in one frame (ADR 0121 item 21; the UX review of
// 2026-11-19, I5: one frame of the old view, a sight disc with no map under
// it, then the camera jumped). Every frame after the step is read: where
// the token stands and the board's camera. From the first frame the token
// stands in the Torre the camera is on it: never a frame of the old view
// with the token gone from it, never a glide across the board. In solo play
// on the board (Tokens mode; ADR 0124 R7) and in the game master's "Vendo
// como". Jogar's own map picture and its curtain went with Jogar: the board
// draws the Torre's map from its own pictures, as every other element (the
// Torre's picture is still held back 700 ms, as one not yet decoded is).

import { test, expect } from "./fixtures.mjs";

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const cripta = (extra) => ({ id: "cripta", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, map: "map-c", ...extra } } });
const torre = (extra) => ({ id: "torre", type: "group", label: "Torre", x: 1000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, map: "map-t", ...extra } } });
const MAPS = [
  { id: "map-c", type: "file", file: "Cripta.png", x: 0, y: 0, width: 700, height: 700 },
  { id: "map-t", type: "file", file: "Torre.png", x: 1000, y: 0, width: 700, height: 700 },
];
const hero = { id: "t1", type: "file", file: "Heroina.md", x: 140, y: 70, width: 70, height: 70, verso: { token: { size: 1, name: "Heroina", party: true } } };
const LINKED_CRIPTA = [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }];
const LINKED_TORRE = [{ id: "tp-bbbbbbbb", at: [245, 245], to: "tp-aaaaaaaa", shown: true }];

/** A picture of `w` × `h` pixels put in the folder (a real PNG). */
const putPng = (page, path, colour) =>
  page.evaluate(
    ([p, colour]) => {
      const c = document.createElement("canvas");
      c.width = 700;
      c.height = 700;
      const g = c.getContext("2d");
      g.fillStyle = colour;
      g.fillRect(0, 0, 700, 700);
      const b = atob(c.toDataURL("image/png").split(",")[1]);
      window.__harness.core.put(p, Uint8Array.from(b, (ch) => ch.charCodeAt(0)));
    },
    [path, colour],
  );

async function openBoard(app, page, vision) {
  await app.open("?vault=empty");
  await putPng(page, "Cripta.png", "#3a6");
  await putPng(page, "Torre.png", "#a33");
  await app.writeOutside("Heroina.md", "# Heroina\n");
  const extra = vision ? { vision: {} } : {};
  await app.writeOutside("Cena.canvas", layout({ nodes: [cripta({ teleports: LINKED_CRIPTA, ...extra }), torre({ teleports: LINKED_TORRE, ...extra }), ...MAPS, hero], edges: [] }));
  await app.folderChanged(["Heroina.md", "Cena.canvas", "Cripta.png", "Torre.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // The Torre's picture comes late, as one not yet decoded does.
  await page.route("**/__vault/Torre.png", async (route) => {
    await new Promise((r) => setTimeout(r, 700));
    await route.fallback();
  });
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 800, st.height / 800);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 350, scrollY: st.height / (2 * zoom) - 350 } });
  });
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
}

/** Records each frame from now on: where the token stands, and how far
 *  the board's camera is from its middle (CSS px). */
const record = (page) =>
  page.evaluate(() => {
    const frames = (window.__frames = []);
    const step = () => {
      const a = window.__VERSO_TEST__.board;
      const st = a.getAppState();
      const el = a.getSceneElements().find((e) => e.id === "t1");
      const z = st.zoom.value;
      const mid = { x: st.width / (2 * z) - st.scrollX, y: st.height / (2 * z) - st.scrollY };
      frames.push({
        moved: el ? el.x >= 1000 : false,
        off: el ? Math.round(Math.max(Math.abs(el.x + el.width / 2 - mid.x), Math.abs(el.y + el.height / 2 - mid.y)) * z) : null,
      });
      if (frames.length < 400) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

/** The frames that showed something they should not have. */
const badFrames = (page) =>
  page.evaluate(() =>
    window.__frames.flatMap((f, i) => {
      if (!f.moved) return [];
      if (f.off === null || f.off > 4) return [`${i}: the token in the Torre, the camera ${f.off} px off it`];
      return [];
    }),
  );

const viewing = (page) => page.locator(".board-vision-ghosts");

for (const seeing of [false, true]) {
  test(`a teleport in solo play lands in one frame: the token in the Torre and the camera on it together${seeing ? ", seeing as the token" : ""}`, async ({ app, page }) => {
    await openBoard(app, page, seeing);
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().selectedElementIds.t1 === true)).toBe(true);
    if (seeing) await expect(viewing(page)).toHaveAttribute("data-viewing", "t1");
    await record(page);
    await page.getByTestId("board-tokens-mode").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("board-teleport-said")).toHaveText("Heroina chegou à cena Torre");
    await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Torre");
    await expect.poll(() => page.evaluate(() => window.__frames.at(-1)), { timeout: 8000 }).toMatchObject({ moved: true });
    await page.waitForTimeout(300);
    expect(await badFrames(page)).toEqual([]);
    if (seeing) await expect(viewing(page)).toHaveAttribute("data-viewing", "t1");
  });
}
