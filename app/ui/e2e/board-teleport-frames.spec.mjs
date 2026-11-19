// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A teleport lands in one frame (ADR 0121 item 21; the UX review of
// 2026-11-19, I5: one frame of the old view, a sight disc with no map under
// it, then the camera jumped). Every frame after the step is read: the
// scene shown, the camera, the map picture and the stage's curtain. No
// frame may show the new scene with its map not drawn yet, or the camera
// off the token (a glide across the board), or the old scene with the
// token already gone from it — unless the curtain covers the stage. The
// Torre's picture is held back 700 ms, as a picture not yet decoded is.
// In solo Play and in the game master's "Vendo como".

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
  await page.getByTestId("board-scene-bar-play").click();
  await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "cripta");
}

/** Records each frame from now on: what the stage shows. */
const record = (page) =>
  page.evaluate(() => {
    const frames = (window.__frames = []);
    const step = () => {
      const play = document.querySelector('[data-testid="board-play"]');
      const stage = document.querySelector('[data-testid="board-play-stage"]');
      const img = document.querySelector('[data-testid="board-play-map"]');
      const curtain = document.querySelector('[data-testid="board-play-curtain"]');
      const tok = document.querySelector('[data-testid="board-play-token"][data-token="t1"]');
      const el = window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1");
      const s = stage?.getBoundingClientRect();
      const t = tok?.getBoundingClientRect();
      frames.push({
        scene: play?.dataset.scene ?? null,
        moved: el ? el.x >= 1000 : false,
        covered: curtain ? Number(getComputedStyle(curtain).opacity) > 0.9 : false,
        map: img ? `${decodeURIComponent(img.getAttribute("src") ?? "").split("/").pop()}:${img.complete && img.naturalWidth > 0 ? "drawn" : "loading"}` : "none",
        off: s && t ? Math.round(Math.max(Math.abs(t.left + t.width / 2 - (s.left + s.width / 2)), Math.abs(t.top + t.height / 2 - (s.top + s.height / 2)))) : null,
      });
      if (frames.length < 400) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

/** The frames that showed something they should not have. */
const badFrames = (page) =>
  page.evaluate(() =>
    window.__frames.flatMap((f, i) => {
      if (f.covered || !f.moved) return [];
      if (f.scene === "cripta") return [`${i}: the old scene, the token gone from it`];
      if (f.scene === "torre" && f.map !== "Torre.png:drawn") return [`${i}: the Torre with its map ${f.map}`];
      if (f.scene === "torre" && (f.off === null || f.off > 4)) return [`${i}: the camera ${f.off} px off the token`];
      return [];
    }),
  );

for (const seeing of [false, true]) {
  test(`a teleport in solo Play lands in one frame: the scene, its map and the camera on the token together${seeing ? ", seeing as the token" : ""}`, async ({ app, page }) => {
    await openBoard(app, page, seeing);
    if (seeing) {
      if (!(await page.getByTestId("board-play-explore").first().isVisible())) await page.getByTestId("board-play-more").click();
      const explore = page.getByTestId("board-play-explore").first();
      if ((await explore.getAttribute("aria-pressed")) === "true") await explore.click();
      const b = await page.locator('[data-testid="board-play-token"][data-token="t1"]').boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await expect(page.getByTestId("board-play").getByTestId("board-vision-view")).toContainText(/Vendo como Heroina/);
    }
    await record(page);
    const tok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
    await tok.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "torre");
    await expect(page.getByTestId("board-teleport-said")).toHaveText("Heroina chegou à cena Torre");
    // The map comes; the curtain goes.
    await expect.poll(() => page.evaluate(() => window.__frames.at(-1)), { timeout: 8000 }).toMatchObject({ scene: "torre", map: "Torre.png:drawn", covered: false });
    await page.waitForTimeout(300);
    expect(await badFrames(page)).toEqual([]);
    // Covered while the map was on its way, if it was ever on its way.
    const waited = await page.evaluate(() => window.__frames.some((f) => f.scene === "torre" && f.map !== "Torre.png:drawn"));
    if (waited) expect(await page.evaluate(() => window.__frames.some((f) => f.covered))).toBe(true);
    if (seeing) await expect(page.getByTestId("board-play").getByTestId("board-vision-view")).toContainText(/Vendo como Heroina/);
  });
}
