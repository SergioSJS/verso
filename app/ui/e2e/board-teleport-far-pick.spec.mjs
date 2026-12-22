// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Linking a teleport to another board (the play test of 2026-12-22), against
// the harness, at the desktop and on a phone:
// - a board with no point offers one in the middle of its scene, made there
//   as he presses Ligar; its points are named by their cells; who does not
//   see that board is said, by name, as he links and beside the point;
// - a point whose board is gone is told in the hint's own box, readable on a
//   dark map, with a button that goes to it.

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

const SHOTS = process.env["SHOTS"] ?? "e2e/results";
const A = "Mundo/Cripta.canvas";
const B = "Mundo/Catacumba.canvas";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (id, label, teleports) => ({ id, type: "group", label, x: 0, y: 0, width: 1400, height: 1400, verso: { scene: { version: 1, grid: GRID, teleports } } });
const nodesOf = async (app, path) => JSON.parse((await app.file(path)) ?? "{}").nodes ?? [];

async function opened(app, page, here, there) {
  await app.open("?vault=empty&table=owner");
  await page.evaluate(([a, b]) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(a, { path: a, released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set(b, { path: b, released: true, audience: { kind: "players", accounts: ["acc-ana"] }, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, [A, B]);
  await app.writeOutside(A, layout({ nodes: here, edges: [] }));
  await app.writeOutside(B, layout({ nodes: there, edges: [] }));
  await app.folderChanged([A, B], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
  await app.railMode("teleport");
}

for (const size of [null, { width: 390, height: 844 }]) {
  const on = size ? "phone" : "desk";
  test.describe(`a teleport linked to another board (${on})`, () => {
    if (size) test.use({ viewport: size });

    test("a scene with no point: one made in its middle, and who does not see that board said by name", async ({ app, page }) => {
      await opened(app, page, [scene("cripta", "Cripta", [{ id: "tp-aaaaaaaa", at: [735, 735] }])], [scene("sala", "Sala", [])]);
      const at = await app.toPage(735, 735);
      await page.mouse.click(at.x, at.y);
      await expect(page.getByTestId("board-tp-picked")).toHaveAttribute("data-picked", "tp-aaaaaaaa");
      await page.getByTestId("board-tp-far").click();
      const point = page.getByTestId("board-tp-far-point");
      await expect(point.locator("option")).toHaveText(["No meio da cena (um ponto novo)"]);
      await expect(page.getByTestId("board-tp-far-said")).toHaveText("Um ponto de chegada será posto em Catacumba, no meio da cena, escondido dos jogadores.");
      await page.screenshot({ path: `${SHOTS}/far-pick-${on}.png` });
      await page.getByTestId("board-tp-far-link").click();
      await expect(page.getByTestId("board-tp-far-picker")).toHaveCount(0);
      const says = "Bia não vê Catacumba: para o token de Bia este ponto é uma casa comum.";
      await expect(page.getByTestId("board-tp-said")).toHaveText(`Agora leva a Catacumba, só ida. ${says}`);
      await expect(page.getByTestId("board-tp-far-blind")).toHaveText(says);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/far-blind-${on}.png` });
      const there = (await nodesOf(app, B))[0].verso.scene.teleports;
      expect(there).toHaveLength(1);
      expect(there[0].at.every((v) => Math.abs(v - 700) <= 35)).toBe(true);
      await expect.poll(async () => (await nodesOf(app, A))[0].verso.scene.teleports[0]).toEqual({ id: "tp-aaaaaaaa", at: [735, 735], to: there[0].id, board: B });
      // Asked again: the point is there now, named by its cell.
      await page.getByTestId("board-tp-far").click();
      await expect(point.locator("option")).toHaveText([`Coluna ${(there[0].at[0] + 35) / 70}, linha ${(there[0].at[1] + 35) / 70}`, "No meio da cena (um ponto novo)"]);
      await expect(point).toHaveValue(there[0].id);
    });

    test("points whose board is gone: said in a box of its own, and gone to one by one", async ({ app, page }) => {
      const lost = (id, x) => ({ id, at: [x, 1015], to: "tp-x", board: "Mundo/Apagado.canvas" });
      await opened(app, page, [scene("cripta", "Cripta", [lost("tp-aaaaaaaa", 105), lost("tp-bbbbbbbb", 1295)])], [scene("sala", "Sala", [])]);
      const line = page.getByTestId("board-tp-orphans");
      await expect(line).toContainText("2 pontos levam a um quadro ou ponto que não existe mais");
      const css = await line.evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, h: e.getBoundingClientRect().height }));
      expect(css.bg).not.toBe("rgba(0, 0, 0, 0)");
      await page.screenshot({ path: `${SHOTS}/far-orphans-${on}.png` });
      const go = page.getByTestId("board-tp-to-orphan");
      if (size) expect((await go.boundingBox()).height).toBeGreaterThanOrEqual(44);
      for (const [id, x] of [["tp-aaaaaaaa", 105], ["tp-bbbbbbbb", 1295]]) {
        await go.click();
        await expect(page.getByTestId("board-tp-picked")).toHaveAttribute("data-picked", id);
        const p = await app.toPage(x, 1015);
        const mid = page.viewportSize();
        expect(p.x > 0 && p.x < mid.width && p.y > 0 && p.y < mid.height, `${JSON.stringify(p)}`).toBe(true);
        await expect(line).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(line).toBeVisible();
      }
      await go.click();
      await page.getByTestId("board-tp-remove").click();
      await expect(line).toContainText("1 ponto leva a um quadro ou ponto que não existe mais");
    });
  });
}
