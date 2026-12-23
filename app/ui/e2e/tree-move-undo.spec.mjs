// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The maintainer's test of 2026-11-18: "Movi o token de pasta e tentei dar
// Ctrl+Z e não funcionou" — Personagens/Ana.md dragged to another folder in
// the tree, with the board of her token open, and ⌘Z did nothing; and a
// note dragged from the tree onto a scene asked nothing, and ⌘Z did not
// take it back. A move in the tree says so, "Movido para … · Desfazer",
// and its Desfazer or ⌘Z (the press in the tree counts, wherever a drag in
// WebKit left the focus) moves it back, the board's token following both
// ways through the plan of link rewrites. A note put on a scene from
// outside — dragged from the tree, or chosen in Insert's picker — asks
// "Token ou cartão?", and one ⌘Z on the board takes it back.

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } };
const TOKEN = { id: "ana", type: "file", file: "Personagens/Ana.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1 } } };
const SHOTS = process.env.SHOTS;

const row = (page, p) => page.locator(`#notes li[data-path="${p}"] > button`);
const folderRow = (page, f) => page.locator(`#notes summary[data-folder="${f}"]`);
const toast = (page) => page.getByTestId("move-toast");
const tokenFile = async (app) => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "ana")?.file;

async function openFolder(page, f) {
  await folderRow(page, f).evaluate((s) => {
    const d = s.parentElement;
    d.open = true;
    d.dispatchEvent(new Event("toggle"));
  });
}

/** A pointer drag from one box to another, as a mouse makes it. */
async function dragOnto(page, from, to) {
  if (typeof to.boundingBox === "function") await to.scrollIntoViewIfNeeded();
  await from.scrollIntoViewIfNeeded();
  const a = await from.boundingBox();
  const b = typeof to.boundingBox === "function" ? await to.boundingBox() : { x: to.x, y: to.y, width: 0, height: 0 };
  await page.mouse.move(a.x + 20, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 20, a.y + a.height / 2 + 8, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}

async function openBoard(app, nodes, more = {}) {
  await app.open("");
  const files = { "Personagens/Ana.md": "# Ana\n", "Aventura/Notas.md": "notas\n", ...more };
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged([...Object.keys(files), "Cena.canvas"], true);
  await expect(app.page.locator("#notes")).toContainText("Cena.canvas");
  await app.quickOpen("Cena");
  await app.boardReady();
}

test("a move in the tree says so; Desfazer moves it back, and the board's token follows both ways", async ({ app, page }) => {
  await openBoard(app, [SCENE, TOKEN]);
  await openFolder(page, "Personagens");
  // The focus on the board, where the maintainer was moving tokens.
  await page.locator(".board-canvas .excalidraw").focus();
  await dragOnto(page, row(page, "Personagens/Ana.md"), folderRow(page, "Aventura"));
  await expect.poll(() => app.files()).toContain("Aventura/Ana.md");
  // Said, with a real button.
  await expect(toast(page)).toHaveAttribute("role", "status");
  await expect(toast(page)).toContainText("Movido para Aventura");
  const undo = page.getByTestId("move-toast-undo");
  await expect(undo).toHaveAccessibleName("Desfazer");
  // The board's link to her follows the move: the plan of link rewrites.
  await page.locator(".plan:visible button.save").click();
  await expect.poll(() => tokenFile(app), { timeout: 8000 }).toBe("Aventura/Ana.md");
  // Held while the pointer is on it.
  await toast(page).hover();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/move-toast.png` });
  await page.waitForTimeout(300);
  await undo.click();
  await expect(toast(page)).toHaveCount(0);
  await expect.poll(() => app.files()).toContain("Personagens/Ana.md");
  expect(await app.files()).not.toContain("Aventura/Ana.md");
  await expect(page.locator("#status")).toContainText(/Movimento desfeito|Move undone/);
  // And back with the move: the plan again.
  await page.locator(".plan:visible button.save").click();
  await expect.poll(() => tokenFile(app), { timeout: 8000 }).toBe("Personagens/Ana.md");
  await expect(page.locator('[data-testid="board-token"]')).toHaveCount(1);
  // Undone with its plan still asked: the plan goes with the move, and the
  // board keeps pointing where she is.
  await dragOnto(page, row(page, "Personagens/Ana.md"), folderRow(page, "Aventura"));
  await expect.poll(() => app.files()).toContain("Aventura/Ana.md");
  await expect(page.locator(".plan:visible")).toBeVisible();
  await page.getByTestId("move-toast-undo").click();
  await expect.poll(() => app.files()).toContain("Personagens/Ana.md");
  await expect(page.locator(".plan:visible")).toHaveCount(0);
  expect(await tokenFile(app)).toBe("Personagens/Ana.md");
});

test("⌘Z right after a drag in the tree takes the move back, not the board's last change", async ({ app, page }) => {
  await openBoard(app, [SCENE]);
  await openFolder(page, "Personagens");
  const before = (await app.scene()).length;
  // WebKit leaves the focus where it was (a pressed button takes none): on the board.
  await page.locator(".board-canvas .excalidraw").focus();
  await dragOnto(page, row(page, "Personagens/Ana.md"), folderRow(page, "Aventura"));
  await expect.poll(() => app.files()).toContain("Aventura/Ana.md");
  await expect(toast(page)).toContainText("Movido para Aventura");
  await app.key("Mod+z");
  await expect.poll(() => app.files()).toContain("Personagens/Ana.md");
  expect(await app.files()).not.toContain("Aventura/Ana.md");
  await expect(toast(page)).toHaveCount(0);
  expect((await app.scene()).length).toBe(before);
  // ⌘⇧Z makes it again.
  await app.key("Mod+Shift+z");
  await expect.poll(() => app.files()).toContain("Aventura/Ana.md");
  // Once the board is pressed, ⌘Z is the board's again.
  const box = await page.locator(".board-canvas").boundingBox();
  await page.mouse.click(box.x + box.width - 40, box.y + box.height - 60);
  await app.key("Mod+z");
  await page.waitForTimeout(400);
  expect(await app.files()).toContain("Aventura/Ana.md");
});

test("a move partly refused says what did not move; Desfazer moves back only what moved", async ({ app, page }) => {
  await openBoard(app, [SCENE], { "Personagens/Bia.md": "# Bia\n", "Aventura/Bia.md": "outra\n" });
  await openFolder(page, "Personagens");
  await row(page, "Personagens/Ana.md").click({ modifiers: ["Meta"] });
  await row(page, "Personagens/Bia.md").click({ modifiers: ["Meta"] });
  await dragOnto(page, row(page, "Personagens/Bia.md"), folderRow(page, "Aventura"));
  await expect.poll(() => app.files()).toContain("Aventura/Ana.md");
  await expect(toast(page)).toContainText("Movido para Aventura");
  await expect(toast(page)).toContainText("Não foi possível mover: Bia.md");
  await page.getByTestId("move-toast-undo").click();
  await expect.poll(() => app.files()).toContain("Personagens/Ana.md");
  expect(await app.files()).toEqual(expect.arrayContaining(["Personagens/Bia.md", "Aventura/Bia.md"]));
  expect(await app.file("Aventura/Bia.md")).toBe("outra\n");
});

test.describe("a note put on a scene from outside", () => {
  const tokens = async (app) => JSON.parse(await app.file("Cena.canvas")).nodes.filter((n) => n.file === "Personagens/Ana.md");

  test("dragged from the tree: asked Token ou cartão?, Token chosen, one ⌘Z takes it back (and not a move made before)", async ({ app, page }) => {
    await openBoard(app, [SCENE], { "Personagens/Solta.md": "solta\n" });
    // A move made in the tree first: ⌘Z after the drop is the board's, not the move's.
    await openFolder(page, "Personagens");
    // Lugares, the demo vault's folder just above: both rows on screen.
    await dragOnto(page, row(page, "Personagens/Solta.md"), folderRow(page, "Lugares"));
    await expect.poll(() => app.files()).toContain("Lugares/Solta.md");
    await dragOnto(page, row(page, "Personagens/Ana.md"), await app.toPage(245, 245));
    const ask = page.getByRole("dialog", { name: "Token ou cartão?" });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText("Colocar «Ana» nesta cena como:");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/drop-ask-from-tree.png` });
    await page.getByTestId("board-drop-ask-token").click();
    await expect(ask).toBeHidden();
    await expect.poll(async () => (await tokens(app)).length, { timeout: 8000 }).toBe(1);
    expect((await tokens(app))[0].verso.token).toEqual({ size: 1, number: 1 });
    // The board has the keys at once: nothing focused by hand.
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest(".excalidraw"))).toBe(true);
    await app.key("Mod+z");
    await expect.poll(async () => (await tokens(app)).length, { timeout: 8000 }).toBe(0);
    expect(await app.files()).toContain("Lugares/Solta.md");
  });

  test("chosen in Insert's picker, the view's middle on a scene: asked too", async ({ app, page }) => {
    await openBoard(app, [SCENE]);
    // A board with a scene opens in Tokens; Insert is in Desenho's toolbar (the rail always on, ADR 0124 R7).
    await app.railMode("draw");
    await page.getByTestId("board-tool-insert").click();
    await page.getByTestId("board-tool-file").click();
    const field = page.getByRole("combobox", { name: "Que nota ou arquivo pôr no board?" });
    await field.fill("Ana");
    await expect(page.locator(".quick-list:visible")).toContainText("Ana");
    await field.press("Enter");
    const ask = page.getByRole("dialog", { name: "Token ou cartão?" });
    await expect(ask).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await tokens(app)).length, { timeout: 8000 }).toBe(1);
    await app.key("Mod+z");
    await expect.poll(async () => (await tokens(app)).length, { timeout: 8000 }).toBe(0);
  });
});
