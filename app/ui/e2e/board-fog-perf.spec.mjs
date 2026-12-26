// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's fog editing, measured (the maintainer's test of
// 2026-11-18: "está meio travado"): on a scene already holding 150 brush
// strokes, a rectangle and a brush stroke are dragged by 60 pointer moves
// each, and for each move the work it costs the window is read — the
// handlers' own time (every listener of the move, synchronous) and the
// frames it asks for (each requestAnimationFrame callback's time, the fog's
// canvas among them), and the fog's own drawing time (`data-fog-ms`).
// Printed, not asserted: a machine's speed is not the code's. Runs only
// with SHOTS set (as the photographs do), in chromium.

import { test, expect } from "./fixtures.mjs";

test.skip(!process.env.SHOTS, "SHOTS not set");
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "measured once, in chromium");
});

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

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 2000, height: 1400, verso: { scene: { version: 1, grid: GRID, map: "mapa" } } };
const MAP = { id: "mapa", type: "file", file: "Anexos/mapa.png", x: 0, y: 0, width: 2000, height: 1400 };

/** 150 brush strokes of 20 points each, as items of the board's drawing. */
function strokes() {
  const out = [];
  for (let i = 0; i < 150; i++) {
    const pts = [];
    for (let k = 0; k < 20; k++) pts.push(Math.round(100 + ((i * 37 + k * 23) % 1800)), Math.round(100 + ((i * 53 + k * 17) % 1200)));
    const xs = pts.filter((_, j) => j % 2 === 0);
    const ys = pts.filter((_, j) => j % 2 === 1);
    const x = Math.min(...xs) - 30;
    const y = Math.min(...ys) - 30;
    out.push({ id: `fog${i}`, type: "rectangle", x, y, width: Math.max(...xs) + 30 - x, height: Math.max(...ys) + 30 - y, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 0, groupIds: [], frameId: null, roundness: null, seed: i + 1, version: 2, versionNonce: i + 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: true, customData: { verso: { fog: { of: "cena", n: i + 1, op: ["brush", i % 4 === 0 ? "reveal" : "cover", 30, pts] } } } });
  }
  return out;
}

/** 60 pointer moves of a drag, each measured as the window works it. */
const measure = (page, from, to) =>
  page.evaluate(
    async ([a, b]) => {
      const el = document.querySelector('[data-testid="board-fog"]');
      const grid = document.querySelector('[data-testid="board-scene-grid"]');
      const raf = window.requestAnimationFrame.bind(window);
      let frame = 0;
      window.requestAnimationFrame = (cb) =>
        raf((t) => {
          const t0 = performance.now();
          cb(t);
          frame += performance.now() - t0;
        });
      const sync = [];
      const frames = [];
      const fog = [];
      const n = 60;
      for (let i = 1; i <= n; i++) {
        frame = 0;
        const x = a.x + ((b.x - a.x) * i) / n;
        const y = a.y + ((b.y - a.y) * i) / n;
        const t0 = performance.now();
        el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true, buttons: 1, clientX: x, clientY: y }));
        sync.push(performance.now() - t0);
        await new Promise((r) => raf(() => raf(r)));
        frames.push(frame);
        fog.push(Number(grid?.dataset.fogMs ?? "0"));
      }
      window.requestAnimationFrame = raf;
      const med = (v) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)];
      const p90 = (v) => [...v].sort((p, q) => p - q)[Math.floor(v.length * 0.9)];
      const r = (v) => Math.round(v * 100) / 100;
      return { syncMedian: r(med(sync)), syncP90: r(p90(sync)), frameMedian: r(med(frames)), frameP90: r(p90(frames)), fogMedian: r(med(fog)), fogP90: r(p90(fog)) };
    },
    [from, to],
  );

test("fog editing: the work of one pointer move, on a scene of 150 strokes", async ({ app, page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await app.open("");
  await app.writeOutside("Cena.canvas", layout({ nodes: [SCENE, MAP], edges: [], verso: { version: 1, drawing: strokes() } }));
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // Névoa is a mode of the rail (ADR 0124).
  await app.railMode("fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  const out = {};
  for (const shape of ["rect", "brush"]) {
    await page.getByTestId(`board-fog-shape-${shape}`).click();
    const box = await page.locator(".board-canvas").boundingBox();
    const from = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 };
    const to = { x: box.x + box.width * 0.7, y: box.y + box.height * 0.7 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    out[shape] = await measure(page, from, to);
    await page.mouse.up();
    await page.waitForTimeout(300);
    const ask = page.getByTestId("board-fog-ask");
    if (await ask.isVisible()) await ask.getByRole("button").nth(1).click();
  }
  console.log(`FOG_PERF ${JSON.stringify(out)}`);
});
