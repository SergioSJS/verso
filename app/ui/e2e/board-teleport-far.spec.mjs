// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A teleport to another board (ADR 0121 item 21; the maintainer's "ambos!"
// of 2026-11-19), against the harness, at the desktop and on a phone
// (390 × 844):
// - solo play's judged move (Tokens mode on the rail; Jogar is gone, ADR
//   0124 R7) onto a point of the Cripta that leads to the Torre, another
//   board: the Torre's file is given the token at its size in the Torre's
//   cells (three times bigger), the Cripta lets it go, and the Torre's
//   board opens in Tokens mode on its scene, the view centred on the token
//   PAINTED there;
// - the editor: a picked point linked to the Torre's point through the
//   picker (board → scene → point), its name on the board "⇒ Torre"; a
//   point whose board is gone is told an orphan;
// - a player's window told by the room that her token went (`board-teleport`)
//   opens that board in Tokens mode, the view centred on her token.

import { test, expect } from "./fixtures.mjs";

const BLUE = [43, 74, 122];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const GRID = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 });
const A = "Mundo/Cripta.canvas";
const B = "Mundo/Torre.canvas";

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

const cripta = (teleports) => ({ id: "cripta", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID(70), teleports } } });
const torre = (teleports) => ({ id: "torre", type: "group", label: "Torre", x: 0, y: 0, width: 1050, height: 1050, verso: { scene: { version: 1, grid: GRID(210), teleports } } });
const tok = (id, x, y, w = 70) => ({ id, type: "file", file: "Mundo/Ana.md", x, y, width: w, height: w, verso: { token: { size: 1, name: "Ana", image: "Mundo/Ana token.png" } } });
const GO = { id: "tp-aaaaaaaa", at: [245, 105], to: "tp-t1", board: B, shown: true };
const ARRIVE = { id: "tp-t1", at: [315, 315] };

/** The painted colour at points of the page (a screenshot read back). */
async function painted(page, points) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return points.map(([x, y]) => Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3)));
    },
    { png, points },
  );
}

async function folder(app, page, a, b) {
  await page.evaluate(async (rgb) => {
    const c = new OffscreenCanvas(128, 128);
    const g = c.getContext("2d");
    g.fillStyle = `rgb(${rgb.join(",")})`;
    g.fillRect(0, 0, 128, 128);
    window.__harness.core.put("Mundo/Ana token.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, BLUE);
  await app.writeOutside("Mundo/Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
  await app.writeOutside(A, layout({ nodes: a, edges: [] }));
  await app.writeOutside(B, layout({ nodes: b, edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", A, B, "Mundo/Ana token.png"], true);
}

const nodesOf = async (app, path) => JSON.parse((await app.file(path)) ?? "{}").nodes ?? [];

/** "ok" when the Torre's board is the one shown, in Tokens mode, its view
 *  centred on the token t1 (as a call lands, ADR 0124 R4) at a size it is
 *  played at (never fitted to the screen). */
async function centredOnBoard(app) {
  const els = await app.scene();
  if (!els.some((e) => e.id === "torre")) return "not the Torre";
  const e = els.find((x) => x.id === "t1");
  if (!e) return "no token";
  // The Cripta's tab stays open behind, its rail hidden: the shown one.
  if ((await app.page.locator('[data-testid="board-rail"]:visible').getAttribute("data-mode")) !== "tokens") return "not in Tokens mode";
  const v = await app.view();
  // Centred on it, as a call lands (playCam.ts landCam), unless the scene's
  // edge holds the view (its `holdOn`): then the token well inside it.
  const sx = (e.x + v.scrollX) * v.zoom;
  const sy = (e.y + v.scrollY) * v.zoom;
  const [sw, sh] = [e.width * v.zoom, e.height * v.zoom];
  if (sx < 40 || sy < 40 || sx + sw > v.width - 40 || sy + sh > v.height - 40) return `the token at ${Math.round(sx)},${Math.round(sy)} not well inside the view`;
  const off = Math.max(Math.abs(v.width / 2 - (sx + sw / 2)), Math.abs(v.height / 2 - (sy + sh / 2)));
  const torre = els.find((x) => x.id === "torre");
  const held = torre && ((torre.x + v.scrollX) * v.zoom >= -1 || (torre.y + v.scrollY) * v.zoom >= -1);
  if (off > 8 && !held) return `the view's middle ${Math.round(off)} px off it`;
  if (sw > Math.min(v.width, v.height) * 0.8) return "fitted to the screen";
  return "ok";
}

/** Her token on the Torre's board: the view centred on it, painted blue
 *  at its centre. (The Cripta's tab stays open behind it, as after a call.) */
async function landedOnBoard(app, page) {
  await expect.poll(() => centredOnBoard(app), { timeout: 10000 }).toBe("ok");
  await app.settledView();
  // Its portrait painted at its very middle, where the arrival point lies:
  // the points draw under the tokens (2026-11-20; it was drawn over it).
  const e = (await app.scene()).find((x) => x.id === "t1");
  const c = await app.toPage(e.x + e.width / 2, e.y + e.height / 2);
  await expect.poll(async () => dist((await painted(page, [[c.x, c.y]]))[0], BLUE)).toBeLessThan(40);
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(`a teleport to another board${size ? " on a phone" : ""}`, () => {
    if (size) test.use({ viewport: size });

    test("solo play's judged move: the Torre given the token at its cells there, the Cripta lets it go, the Torre opens on it", async ({ app, page }) => {
      await app.open("");
      await folder(app, page, [cripta([GO]), tok("t1", 140, 70)], [torre([ARRIVE])]);
      await app.quickOpen("Cripta");
      await app.boardReady();
      await app.settledView();
      // Tokens mode, where the game master's (and solo play's) key steps
      // are judged (ADR 0124 R7).
      await app.pickToken("t1");
      await page.keyboard.press("ArrowRight");
      // The Torre's file holds it: a cell of 210 centred on (315, 315).
      await expect.poll(async () => (await nodesOf(app, B)).find((n) => n.id === "t1") ?? null).toMatchObject({ x: 210, y: 210, width: 210, height: 210, file: "Mundo/Ana.md" });
      // The Torre's board open on its scene, centred on the token, painted.
      await landedOnBoard(app, page);
      // The Cripta let it go (written once its tab saves).
      await expect.poll(async () => (await nodesOf(app, A)).some((n) => n.id === "t1"), { timeout: 10000 }).toBe(false);
    });
  });
}

test.describe("the editor links a point to another board", () => {
  test("picked, linked through the picker, named on the board; a point whose board is gone, an orphan", async ({ app, page }) => {
    await app.open("");
    const alone = { id: "tp-bbbbbbbb", at: [245, 105] };
    const lost = { id: "tp-cccccccc", at: [455, 455], to: "tp-x", board: "Mundo/Apagado.canvas" };
    await folder(app, page, [cripta([alone, lost]), tok("t1", 140, 70)], [torre([ARRIVE])]);
    await app.quickOpen("Cripta");
    await app.boardReady();
    await app.settledView();
    await app.railMode("teleport");
    await expect(page.getByTestId("board-tp-orphans")).toContainText("1 ponto leva a um board ou ponto que não existe mais");
    const at = await app.toPage(245, 105);
    await page.mouse.click(at.x, at.y);
    await expect(page.getByTestId("board-tp-picked")).toHaveAttribute("data-picked", "tp-bbbbbbbb");
    await page.getByTestId("board-tp-far").click();
    await expect(page.getByTestId("board-tp-far-picker")).toBeVisible();
    await page.getByTestId("board-tp-far-board").selectOption(B);
    await expect(page.getByTestId("board-tp-far-scene")).toHaveValue("torre");
    await expect(page.getByTestId("board-tp-far-point")).toHaveValue("tp-t1");
    await page.getByTestId("board-tp-far-link").click();
    await expect(page.getByTestId("board-tp-said")).toHaveText("Agora leva a Torre, só ida.");
    await expect.poll(async () => (await nodesOf(app, A)).find((n) => n.id === "cripta")?.verso?.scene?.teleports?.[0] ?? null).toEqual({ id: "tp-bbbbbbbb", at: [245, 105], to: "tp-t1", board: B });
    // The other board was read, never written.
    expect(await nodesOf(app, B)).toEqual([torre([ARRIVE])]);
  });
});

test.describe("a player's window follows her token to another board", () => {
  // `late`: her window is told, and the Torre open, before its file holds
  // her token (its box, fitted to the screen, stood at 1162 %, 2026-12-22).
  for (const [size, late] of [[null, false], [{ width: 390, height: 844 }, false], [null, true], [{ width: 390, height: 844 }, true]]) {
    test(`told by the room, the Torre opens on her token${late ? " not there yet" : ""}${size ? " (phone)" : ""}`, async ({ app, page }) => {
      if (size) await page.setViewportSize(size);
      await app.open("?vault=empty&table=player");
      await page.evaluate(([a, b]) => {
        const c = window.__harness.campaign;
        c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
        for (const p of [a, b]) c.notes.set(p, { path: p, released: true, secret_name: false, grant: { kind: "none" } });
        c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
        window.__harness.emit("campaign-changed", { paths: [] });
      }, [A, B]);
      // What the server left: the token on the Torre, gone from the Cripta.
      const there = tok("t1", 210, 210, 210);
      await folder(app, page, [cripta([{ id: "tp-aaaaaaaa", at: [245, 105], shown: true }])], [torre([ARRIVE]), ...(late ? [] : [there])]);
      await app.quickOpen("Cripta");
      await app.boardReady();
      // `[x, y, width, height]`, as the contract has it (the server since 2026-11-20).
      await app.emit("board-teleport", { table: "Mundo", board: B, scene: "torre", rect: [210, 210, 210, 210], n: 1 });
      if (late) {
        const cell = async () => ((await app.scene()).some((e) => e.id === "torre") ? 210 * (await app.view()).zoom : null);
        await expect.poll(cell, { timeout: 10000 }).toBeLessThanOrEqual(97);
        await app.writeOutside(B, layout({ nodes: [torre([ARRIVE]), there], edges: [] }));
        await app.folderChanged([B], true);
      }
      await landedOnBoard(app, page);
    });
  }
});
