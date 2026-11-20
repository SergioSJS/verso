// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A teleport to another board (ADR 0121 item 21; the maintainer's "ambos!"
// of 2026-11-19), against the harness, at the desktop and on a phone
// (390 × 844):
// - solo play's judged move (Jogar) onto a point of the Cripta that leads
//   to the Torre, another board: the Torre's file is given the token at its
//   size in the Torre's cells (three times bigger), the Cripta lets it go,
//   and the Torre opens on its scene with the token PAINTED near the
//   middle of the stage;
// - the editor: a picked point linked to the Torre's point through the
//   picker (board → scene → point), its name on the board "⇒ Torre"; a
//   point whose board is gone is told an orphan;
// - a player's window told by the room that her token went (`board-teleport`)
//   opens that board, the camera on her token.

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

/** Her token on the stage: painted blue at its centre, near the stage's middle. */
async function landedOnStage(page) {
  const token = page.locator('[data-testid="board-play-token"][data-token="t1"]');
  await expect(token).toBeVisible();
  const box = await token.boundingBox();
  const stage = await page.getByTestId("board-play").boundingBox();
  const c = [box.x + box.width / 2, box.y + box.height / 2];
  expect(Math.abs(c[0] - (stage.x + stage.width / 2))).toBeLessThan(stage.width / 4);
  expect(Math.abs(c[1] - (stage.y + stage.height / 2))).toBeLessThan(stage.height / 4);
  await expect.poll(async () => dist((await painted(page, [c]))[0], BLUE)).toBeLessThan(40);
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
      await page.getByTestId("board-scene-bar-play").click();
      await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "cripta");
      await page.locator('[data-testid="board-play-token"][data-token="t1"]').focus();
      await page.keyboard.press("ArrowRight");
      // The Torre's file holds it: a cell of 210 centred on (315, 315).
      await expect.poll(async () => (await nodesOf(app, B)).find((n) => n.id === "t1") ?? null).toMatchObject({ x: 210, y: 210, width: 210, height: 210, file: "Mundo/Ana.md" });
      // The Torre open on its scene, the token painted near the middle.
      await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "torre");
      await landedOnStage(page);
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
    await page.getByTestId("board-scene-bar-teleports").click();
    await expect(page.getByTestId("board-tp-orphans")).toContainText("1 ponto leva a um quadro ou ponto que não existe mais");
    const at = await app.toPage(245, 105);
    await page.mouse.click(at.x, at.y);
    await expect(page.getByTestId("board-tp-picked")).toHaveAttribute("data-picked", "tp-bbbbbbbb");
    await page.getByTestId("board-tp-far").click();
    await expect(page.getByTestId("board-tp-far-picker")).toBeVisible();
    await expect(page.getByTestId("board-tp-far-board")).toHaveValue(B);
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
  for (const size of [null, { width: 390, height: 844 }]) {
    test(`told by the room, the Torre opens on her token${size ? " (phone)" : ""}`, async ({ app, page }) => {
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
      await folder(app, page, [cripta([{ id: "tp-aaaaaaaa", at: [245, 105], shown: true }])], [torre([ARRIVE]), tok("t1", 210, 210, 210)]);
      await app.quickOpen("Cripta");
      await app.boardReady();
      await app.emit("board-teleport", { table: "Mundo", board: B, scene: "torre", rect: [210, 210, 420, 420], n: 1 });
      await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "torre");
      await landedOnStage(page);
    });
  }
});
