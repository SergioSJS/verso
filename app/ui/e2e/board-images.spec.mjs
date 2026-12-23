// Pictures and files on a board: dropped from outside, pasted, picked with
// the button, or dragged from the tree (ADR 0063). Each becomes a file card
// whose file is in the folder, never a picture kept inside the drawing.

import { test, expect } from "./fixtures.mjs";

const EMPTY = '{\n\t"nodes":[],\n\t"edges":[]\n}';
/** A 1x1 PNG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==", "base64");

async function openBoard(app, path = "Mesa.canvas", query = undefined) {
  await app.open(query);
  await app.writeOutside(path, EMPTY);
  await app.folderChanged([path], true);
  await expect(app.page.locator("#notes")).toContainText(path);
  await app.quickOpen(path.replace(/\.canvas$/, ""));
  await app.page.waitForFunction(() => window.__VERSO_TEST__?.board && window.__VERSO_TEST__.board.getAppState().width > 0);
}

const nodesOf = async (app, path = "Mesa.canvas") => JSON.parse(await app.file(path)).nodes;

/** A file dropped or pasted on the board, as the system hands it over. */
async function hand(app, kind, name, type) {
  await app.page.evaluate(
    async ([kind, name, type, b64]) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], name, { type }));
      const box = document.querySelector(".board-canvas").getBoundingClientRect();
      const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true, cancelable: true };
      const target = document.querySelector(".board-canvas .excalidraw") ?? document.querySelector(".board-canvas");
      if (kind === "drop") target.dispatchEvent(new DragEvent("drop", { ...at, dataTransfer: dt }));
      else target.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
    },
    [kind, name, type, PNG.toString("base64")],
  );
}

for (const kind of ["drop", "paste"]) {
  test(`a picture ${kind === "drop" ? "dropped on" : "pasted into"} the board becomes a file card`, async ({ app }) => {
    await openBoard(app);
    await hand(app, kind, "foto.png", "image/png");
    await expect.poll(async () => (await nodesOf(app)).length).toBe(1);
    const [node] = await nodesOf(app);
    expect(node.type).toBe("file");
    expect(node.file).toMatch(/^assets\/foto.*\.png$/);
    // The file is in the folder, and no picture is kept in the drawing.
    expect(await app.page.evaluate((p) => window.__harness.bytes(p) !== null, node.file)).toBe(true);
    expect(await app.file("Mesa.canvas")).not.toContain("dataURL");
  });
}

test("a file that is not a picture, a PDF or a sound file is refused, and said", async ({ app }) => {
  await openBoard(app);
  await hand(app, "drop", "dados.zip", "application/zip");
  await expect(app.page.locator("#status")).toContainText("Só imagens, PDFs e arquivos de som");
  expect(await nodesOf(app)).toEqual([]);
});

test("Insert, in Excalidraw's own toolbar, picks pictures from the computer", async ({ app, page }) => {
  await openBoard(app);
  // One button among Excalidraw's tools, not a bar of Verso's beside them.
  await expect(page.locator(".App-toolbar [data-testid=board-tool-insert]")).toHaveCount(1);
  await expect(page.locator(".board-ex-leftbar, .board-bar")).toHaveCount(0);
  await page.getByTestId("board-tool-insert").click();
  await expect(page.getByRole("menu", { name: "Inserir" })).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("board-tool-image").click();
  await (await chooser).setFiles({ name: "capa.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(async () => (await nodesOf(app)).length).toBe(1);
  expect((await nodesOf(app))[0].file).toMatch(/capa.*\.png$/);
  // The menu closed when it was used.
  await expect(page.getByRole("menu", { name: "Inserir" })).toHaveCount(0);
});

test("a picture card is the picture alone: no frame, head or title", async ({ app, page }) => {
  await openBoard(app);
  await hand(app, "drop", "foto.png", "image/png");
  await expect.poll(async () => (await nodesOf(app)).length).toBe(1);
  const card = page.locator(".board-card-bare");
  await expect(card).toHaveCount(1);
  await expect(card.locator(".board-card-head")).toHaveCount(0);
  await expect(card.locator("img").first()).toHaveAttribute("alt", /foto/);
});

test("a note dragged from the tree onto the board becomes a card, not a tab", async ({ app, page }) => {
  await openBoard(app);
  await app.writeOutside("Ideias.md", "# Ideias\n");
  await app.folderChanged(["Ideias.md"], true);
  const row = page.locator('#notes li[data-path="Ideias.md"]');
  await row.scrollIntoViewIfNeeded();
  const from = await row.boundingBox();
  const box = await page.locator(".board-canvas").boundingBox();
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await nodesOf(app)).map((n) => n.file)).toEqual(["Ideias.md"]);
  await expect(page.locator(".tab")).toHaveCount(1);
});

/** Excalidraw's toolbar and Verso's tools, wherever the layout puts them:
 *  each whole on the board, and apart. */
async function wholeAndApart(page) {
  const canvas = await page.locator(".board-canvas").boundingBox();
  const bar = await page.locator(".App-toolbar").first().boundingBox();
  const tools = await page.locator(".board-ex-tools").boundingBox();
  for (const b of [bar, tools]) {
    expect(b.x).toBeGreaterThanOrEqual(canvas.x);
    expect(b.x + b.width).toBeLessThanOrEqual(canvas.x + canvas.width);
    expect(b.y).toBeGreaterThanOrEqual(canvas.y);
    expect(b.y + b.height).toBeLessThanOrEqual(canvas.y + canvas.height);
  }
  const apart = tools.y >= bar.y + bar.height || bar.y >= tools.y + tools.height || tools.x >= bar.x + bar.width || bar.x >= tools.x + tools.width;
  expect(apart, "the toolbar and Verso's tools do not overlap").toBe(true);
  // Every tool of the toolbar inside it, none cut.
  const items = page.locator(".App-toolbar .ToolIcon, .App-toolbar .App-toolbar__extra-tools-trigger");
  const n = await items.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) {
    const b = await items.nth(i).boundingBox();
    if (!b || b.width === 0) continue;
    expect(b.x).toBeGreaterThanOrEqual(canvas.x);
    expect(b.x + b.width).toBeLessThanOrEqual(canvas.x + canvas.width);
  }
}

test.describe("in a tall, narrow window", () => {
  test.use({ viewport: { width: 440, height: 1000 } });

  // A phone's window (2026-11-15): the tools are one bar at the board's
  // foot, every one inside it; Verso's are ⋯ › Board's.
  test("Excalidraw's toolbar is one bar at the foot, whole; Verso's tools are in ⋯ › Board", async ({ app, page }) => {
    await openBoard(app);
    await expect(page.locator(".excalidraw--mobile")).toHaveCount(1);
    const canvas = await page.locator(".board-canvas").boundingBox();
    const bar = await page.locator(".board-canvas .App-bottom-bar").boundingBox();
    expect(Math.round(bar.y + bar.height)).toBe(Math.round(canvas.y + canvas.height));
    expect(Math.round(bar.width)).toBe(Math.round(canvas.width));
    const items = page.locator(".App-toolbar .ToolIcon, .App-toolbar .App-toolbar__extra-tools-trigger");
    for (let i = 0; i < (await items.count()); i++) {
      const b = await items.nth(i).boundingBox();
      if (!b || b.width === 0) continue;
      expect(b.x).toBeGreaterThanOrEqual(canvas.x);
      expect(b.x + b.width).toBeLessThanOrEqual(canvas.x + canvas.width);
    }
    await expect(page.getByTestId("board-tool-insert")).toBeHidden();
    await page.locator(".pane.focused .phone-title").click();
    await expect(page.locator('.phone-sheet-board [data-verb="image"]')).toBeVisible();
  });
});

test.describe("a board narrowed by the side bar, in a wide window", () => {
  // Wider than 1100 px, where the file list is a column (up to it, a drawer: 2026-11-20).
  test.use({ viewport: { width: 1120, height: 770 } });

  test("Verso's tools stay whole and usable as the board narrows into the phone layout and back", async ({ app, page }) => {
    await openBoard(app);
    await wholeAndApart(page);
    // They take the pointer: the outline opens, the search field types.
    await page.getByTestId("board-tool-outline").click();
    await expect(page.getByTestId("board-tool-outline")).toHaveAttribute("aria-pressed", "true");
    // The outline beside it narrows the board into Excalidraw's phone
    // layout: the tools follow, never lost.
    await expect(page.locator(".excalidraw--mobile")).toHaveCount(1);
    await wholeAndApart(page);
    await page.getByTestId("board-tool-outline").click();
    await expect(page.locator(".excalidraw--mobile")).toHaveCount(0);
    await wholeAndApart(page);
    const field = page.locator(".board-ex-tools input");
    await field.fill("abc");
    await expect(field).toHaveValue("abc");
  });
});

test.describe("both side bars open, the board narrowest", () => {
  test.use({ viewport: { width: 900, height: 760 } });

  test("every tool of Excalidraw's toolbar is whole on the board, apart from Verso's", async ({ app, page }) => {
    await openBoard(app);
    await app.key("Mod+Alt+ArrowRight");
    await expect(page.locator(".excalidraw--mobile")).toHaveCount(1);
    await wholeAndApart(page);
  });
});

test("a picture card is cropped on the card: the node keeps the crop, the file is untouched, and it is undone", async ({ app, page }) => {
  await app.open();
  // Obsidian's own layout: the first save rewrites nothing else.
  await app.writeOutside("Mesa.canvas", '{\n\t"nodes":[\n\t\t{"id":"p","type":"file","file":"assets/diagrama.svg","x":0,"y":0,"width":400,"height":300}\n\t],\n\t"edges":[]\n}');
  await app.folderChanged(["Mesa.canvas"], true);
  const before = await page.evaluate(() => window.__harness.bytes("assets/diagrama.svg")?.length);
  await app.quickOpen("Mesa");
  await app.boardReady();
  const c = await app.centerOf("p");
  await page.mouse.click(c.x, c.y);
  await page.getByTestId("board-tool-crop").click();
  const rect = page.getByTestId("board-crop-rect");
  await expect(rect).toBeVisible();
  // The bottom-right corner dragged up and left: half of each side kept.
  const r = await rect.boundingBox();
  const h = page.locator('.board-crop-handle[data-handle="se"]');
  const hb = await h.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect.poll(async () => JSON.parse(await app.file("Mesa.canvas")).nodes[0].verso?.crop).toMatchObject({ x: 0, y: 0 });
  const node = JSON.parse(await app.file("Mesa.canvas")).nodes[0];
  expect(node.verso.crop.w).toBeGreaterThan(0.4);
  expect(node.verso.crop.w).toBeLessThan(0.6);
  await expect(page.locator(".board-card-image.cropped .board-crop-view")).toBeVisible();
  // At once, without a redraw: the part shown fits the card, at the crop's
  // proportions (the card took them).
  const card = await page.locator(".board-card-image.cropped").boundingBox();
  const view = await page.locator(".board-crop-view").boundingBox();
  expect(view.width).toBeLessThanOrEqual(card.width + 1);
  expect(view.height).toBeLessThanOrEqual(card.height + 1);
  expect(Math.abs(view.width / view.height - card.width / card.height)).toBeLessThan(0.05);
  // The picture's file was not written.
  expect(await page.evaluate(() => window.__harness.bytes("assets/diagrama.svg")?.length)).toBe(before);
  // Restored: the crop goes from the node.
  await page.mouse.click(c.x, (await app.centerOf("p")).y);
  await page.getByTestId("board-tool-crop").click();
  await page.getByRole("button", { name: "Restaurar original" }).click();
  await expect.poll(async () => JSON.parse(await app.file("Mesa.canvas")).nodes[0].verso?.crop).toBeUndefined();
});

test("a drawing copied in Excalidraw keeps its pictures: each is a file of the folder and a card in its place", async ({ app, page }) => {
  await openBoard(app);
  const base = { angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false };
  const picture = (id, x, more) => ({ ...base, id, type: "image", x, y: 0, width: 120, height: 80, status: "saved", fileId: "f1", scale: [1, 1], crop: null, ...more });
  const clip = JSON.stringify({
    type: "excalidraw/clipboard",
    elements: [
      { ...base, id: "caixa", type: "rectangle", x: 0, y: 200, width: 300, height: 60 },
      picture("um", 0),
      picture("dois", 200, { angle: 0.5, crop: { x: 0, y: 0, width: 0.5, height: 1, naturalWidth: 1, naturalHeight: 1 } }),
    ],
    files: { f1: { id: "f1", mimeType: "image/png", created: 1, dataURL: `data:image/png;base64,${PNG.toString("base64")}` } },
  });
  const box = await page.locator(".board-canvas").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator(".board-canvas .excalidraw").focus();
  await page.evaluate((c) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", c);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
  }, clip);
  await expect.poll(async () => (await nodesOf(app)).filter((n) => n.type === "file").length).toBe(2);
  const [a, b] = (await nodesOf(app)).filter((n) => n.type === "file").sort((x, y) => x.x - y.x);
  // One picture, used twice: one file of the folder, and its bytes there.
  expect(a.file).toMatch(/^assets\/image.*\.png$/);
  expect(b.file).toBe(a.file);
  expect(await page.evaluate((p) => window.__harness.bytes(p) !== null, a.file)).toBe(true);
  expect([a.width, a.height, b.x - a.x, b.y - a.y]).toEqual([120, 80, 200, 0]);
  expect(b.verso.crop).toEqual({ x: 0, y: 0, w: 0.5, h: 1 });
  expect(a.verso?.crop).toBeUndefined();
  // Nothing of a picture is left in the drawing; the rectangle is.
  const kinds = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().map((e) => [e.type, e.angle]).sort());
  expect((await kinds()).map(([k]) => k)).toEqual(["embeddable", "embeddable", "rectangle"]);
  expect((await kinds()).some(([, angle]) => angle === 0.5)).toBe(true);
  expect(await app.file("Mesa.canvas")).not.toContain("dataURL");
  await expect(page.locator(".board-card-image img").first()).toBeVisible();
  // One ⌘Z takes the whole paste back.
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(kinds).toEqual([]);
  // Opened again, the pictures of a paste are still there.
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await kinds()).length).toBe(3);
});

test("on a board one only reads, a pasted drawing writes no file", async ({ app, page }) => {
  await openBoard(app, "Mesa.canvas", "?vault=empty&side=server&role=reader");
  await page.locator(".board-canvas .excalidraw").focus();
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", JSON.stringify({ type: "excalidraw/clipboard", elements: [{ id: "um", type: "image", x: 0, y: 0, width: 10, height: 10, fileId: "f1" }], files: { f1: { dataURL: `data:image/png;base64,${b64}` } } }));
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
  }, PNG.toString("base64"));
  await page.waitForTimeout(500);
  expect(await app.calls("create_file")).toHaveLength(0);
});
