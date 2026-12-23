// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Exportar imagem" of a scene is the scene (the play test of 2026-12-22):
// each token was a white card with its file's name over the map.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, shoot } from "./board-rail-kit.mjs";

const RED = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#ff0000"/></svg>';

/** How much of the box round the preview's red is red, and its proportions. */
const redOf = (page) =>
  page.locator(".board-export-preview img").evaluate((img) => {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    let n = 0;
    let [x0, y0, x1, y1] = [c.width, c.height, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 230 || data[i + 1] > 40 || data[i + 2] > 40) continue;
      const x = (i / 4) % c.width;
      const y = Math.floor(i / 4 / c.width);
      n++;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    return { side: w, wide: w / h, part: n / (w * h) };
  });

test("a scene exported shows its tokens as the map does: round, with their picture, whole on the map", async ({ app, page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "the same painter on every device");
  await furnish(app, { solo: true });
  const b = boardOf();
  b.nodes.find((n) => n.id === "t1").verso.token.image = "Mundo/Rosto.svg";
  await app.writeOutside("Mundo/Rosto.svg", RED);
  await app.writeOutside("Mundo/Retrato.canvas", JSON.stringify(b));
  await app.folderChanged(["Mundo/Rosto.svg", "Mundo/Retrato.canvas"], true);
  await app.quickOpen("Retrato");
  await expect(page.locator('[data-testid="board-token"][data-token="t1"] img')).toHaveCount(1);
  await app.settledView();
  await page.locator(".board-canvas .excalidraw").focus();
  await app.key("Mod+Shift+e");
  const preview = page.locator(".board-export-preview img");
  await expect.poll(() => preview.evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false), { timeout: 15000 }).toBe(true);
  await shoot(page, info, "export-scene");
  const red = await redOf(page);
  // A circle fills π/4 of its box; the picture is not a square's, nor a card's.
  expect(red.wide).toBeGreaterThan(0.95);
  expect(red.wide).toBeLessThan(1.05);
  expect(red.part).toBeGreaterThan(0.74);
  expect(red.part).toBeLessThan(0.82);
  expect(red.side, "nearly the whole of its 70 units").toBeGreaterThan(60);
  await expect(page.locator(".board-export-actions .primary")).toHaveText("Salvar na pasta");
  await expect(page.getByTestId("board-export-no-map")).toHaveCount(0);
});
