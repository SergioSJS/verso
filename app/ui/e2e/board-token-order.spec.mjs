// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token is drawn over a scene's map whatever its place in the board's
// order (the real-Mac review of 2026-11-20, M1): a token teleported into
// another scene kept its place in the order, under that scene's map, and
// the board showed only its plate. Here the file lists the token before
// the map it stands on, as a teleport leaves it; the PAINTED pixel at the
// token's middle is its portrait's, on a computer and a phone.

import { test, expect } from "./fixtures.mjs";

const BLUE = [30, 90, 200];
const MAPC = [140, 120, 90];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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

test("a token listed before its scene's map is drawn over the map @layout", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await app.open("?vault=empty");
  await page.evaluate(
    async ([blue, mapc]) => {
      const put = async (name, w, h, rgb) => {
        const c = new OffscreenCanvas(w, h);
        const g = c.getContext("2d");
        g.fillStyle = `rgb(${rgb.join(",")})`;
        g.fillRect(0, 0, w, h);
        window.__harness.core.put(name, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
      };
      await put("Heroina token.png", 128, 128, blue);
      await put("Sala.png", 700, 490, mapc);
    },
    [BLUE, MAPC],
  );
  await app.writeOutside("Heroina.md", "# Heroína\n");
  const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: false, color: "auto", opacity: 0.5, width: 1 };
  const nodes = [
    { id: "cena", type: "group", label: "Sala", x: 0, y: 0, width: 700, height: 490, verso: { scene: { version: 1, map: "mapa", grid: GRID } } },
    // As a teleport leaves it: the token earlier in the order than the map it landed on.
    { id: "t1", type: "file", file: "Heroina.md", x: 280, y: 210, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína", image: "Heroina token.png" } } },
    { id: "mapa", type: "file", file: "Sala.png", x: 0, y: 0, width: 700, height: 490 },
  ];
  await app.writeOutside("Torre.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged(["Torre.canvas", "Heroina.md", "Heroina token.png", "Sala.png"], true);
  await app.quickOpen("Torre");
  await app.boardReady();
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const z = Math.min(s.width / 760, s.height / 560);
    a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - 350, scrollY: s.height / (2 * z) - 245 } });
  });
  await app.settledView();
  await expect(page.locator('.board-card-slot[data-card="t1"] .board-token-picture')).toBeVisible();
  await page.waitForTimeout(600);
  const mid = await app.centerOf("t1");
  const beside = await app.toPage(150, 100);
  const png = (await page.screenshot()).toString("base64");
  const [atToken, atMap] = await page.evaluate(
    async ({ png, pts }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return pts.map(([x, y]) => Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3)));
    },
    { png, pts: [[mid.x, mid.y], [beside.x, beside.y]] },
  );
  expect(dist(atMap, MAPC), `the map painted (${atMap})`).toBeLessThan(30);
  expect(dist(atToken, BLUE), `the token's portrait painted over the map (${atToken})`).toBeLessThan(40);
});
