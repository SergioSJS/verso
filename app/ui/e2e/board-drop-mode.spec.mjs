// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A picture dropped on the board in Tokens mode, where Excalidraw is off
// (ADR 0124), lands unselected: no transform handles, no panel of
// properties (the real-server round of 2026-11-20, F14). In Desenho, the
// grid aligner's strip never lies over Excalidraw's panel: the panel steps
// aside while the strip is open (PAINTED pixels where it was), and comes
// back after.

import { test, expect } from "./fixtures.mjs";

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };

/** A board in Obsidian's own layout (another is asked about when saved). */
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

async function furnish(app) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate(async () => {
    const c = new OffscreenCanvas(700, 490);
    const g = c.getContext("2d");
    g.fillStyle = "rgb(120,110,90)";
    g.fillRect(0, 0, 700, 490);
    window.__harness.core.put("Mundo/mapa.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
    const cm = window.__harness.campaign;
    cm.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    cm.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  const nodes = [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 490, verso: { scene: { version: 1, map: "mapa", grid: GRID } } },
    { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 700, height: 490 },
  ];
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged([PATH, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(app.page.getByTestId("board-rail")).toBeVisible();
}

/** A picture dropped at the board's middle, as the system hands it over. */
const drop = (page) =>
  page.evaluate(async () => {
    const c = new OffscreenCanvas(64, 48);
    const g = c.getContext("2d");
    g.fillStyle = "rgb(30,120,200)";
    g.fillRect(0, 0, 64, 48);
    const dt = new DataTransfer();
    dt.items.add(new File([await c.convertToBlob({ type: "image/png" })], "retrato.png", { type: "image/png" }));
    const box = document.querySelector(".board-canvas").getBoundingClientRect();
    const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true, cancelable: true };
    document.querySelector(".board-canvas .excalidraw").dispatchEvent(new DragEvent("drop", { ...at, dataTransfer: dt }));
  });

const picture = (page) =>
  page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.customData?.canvas?.file?.includes("retrato"))?.id ?? null);
const selected = (page) => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds).filter((k) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[k]));

/** The painted pixels in `r` (a screenshot read back), each [r, g, b]. */
async function pixelsIn(page, r) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, r }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const [x0, y0] = [Math.ceil(r.x), Math.ceil(r.y)];
      const [w, h] = [Math.max(1, Math.floor(r.width) - 1), Math.max(1, Math.floor(r.height) - 1)];
      const d = g.getImageData(x0, y0, w, h).data;
      const out = [];
      for (let i = 0; i < w * h; i++) out.push([x0 + (i % w), y0 + Math.floor(i / w), d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
      return out;
    },
    { png, r },
  );
}
/** The share of pixels of `a` that differ from `b`'s, outside the rectangle `skip`. */
const changed = (a, b, skip) => {
  const out = (p) => !skip || p[0] < skip.x || p[0] > skip.x + skip.width || p[1] < skip.y || p[1] > skip.y + skip.height;
  let n = 0;
  let d = 0;
  a.forEach((p, i) => {
    if (!out(p)) return;
    n += 1;
    if (Math.hypot(p[2] - b[i][2], p[3] - b[i][3], p[4] - b[i][4]) > 30) d += 1;
  });
  return n ? d / n : 0;
};

test("a picture dropped in Tokens mode lands unselected; in Desenho the aligner's strip never lies over Excalidraw's panel", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "a computer's: Excalidraw's panel of properties is a computer's");
  await furnish(app);
  await expect(page.getByTestId("board-rail").locator('[data-mode="tokens"]')).toHaveAttribute("aria-pressed", "true");
  await drop(page);
  await expect.poll(() => picture(page), { timeout: 10000 }).not.toBeNull();
  const id = await picture(page);
  await page.waitForTimeout(400);
  expect(await selected(page), "nothing selected in Tokens mode").not.toContain(id);
  await expect(page.locator(".excalidraw .selected-shape-actions")).toBeHidden();

  // Desenho: the picture selected shows Excalidraw's panel.
  await page.getByTestId("board-rail").locator('[data-mode="draw"]').click();
  await app.select(id);
  const panel = page.locator(".excalidraw .selected-shape-actions");
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  const shown = await pixelsIn(page, box);
  // What lies there with no panel: the selection let go.
  await app.select();
  await expect(panel).toBeHidden();
  await page.waitForTimeout(300);
  const bare = await pixelsIn(page, box);
  expect(changed(shown, bare), "the panel painted there").toBeGreaterThan(0.02);
  await app.select(id);
  await expect(panel).toBeVisible();
  // The aligner (Grade…, the scene chip's, ADR 0124 R3): the panel steps
  // aside while its strip is open.
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  const strip = page.getByTestId("board-grid-strip");
  await expect(strip).toBeVisible();
  await page.waitForTimeout(300);
  const now = await pixelsIn(page, box);
  // Outside the strip, the panel's place painted as with no panel.
  expect(changed(now, bare, await strip.boundingBox()), "nothing of the panel painted under the strip's side").toBeLessThan(0.01);
  await expect(panel).toBeHidden();
  await page.getByTestId("board-grid-cancel").click();
  await expect(page.getByTestId("board-grid-strip")).toBeHidden();
});
