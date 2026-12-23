// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The token maker (ADR 0121 item 19; step T4b), as lesson 20's "Tokens"
// section teaches it: from the token's dialog, a picture of the folder,
// its crop moved and zoomed by the keyboard inside a circle, a ring, and a
// new picture file beside the note; the note's `token-image` names it, the
// source picture is as it was, nothing else in the note changed, the token
// shows the new picture; a second make takes a free name; refused without
// the right to edit the note. Also at a phone's size (390 × 844).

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
const ONE = { id: "g1", type: "file", file: "Goblin.md", x: 100, y: 100, width: 250, height: 60 };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n\nUm goblin.\n";
const BOARD = layout({ nodes: [SCENE, ONE], edges: [] });

const noteOf = (app) => app.file("Goblin.md");

async function openBoard(app, page, query = "") {
  await app.open(query);
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside("Cena.canvas", BOARD);
  // A 300 × 200 picture, its left half red and its right half blue, made in the page.
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 200;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#d33";
    ctx.fillRect(0, 0, 150, 200);
    ctx.fillStyle = "#33d";
    ctx.fillRect(150, 0, 150, 200);
    await window.__harness.invoke("create_file", { path: "Fotos/retrato-goblin.png", base64: c.toDataURL("image/png").split(",")[1] });
  });
  await app.folderChanged(["Goblin.md", "Cena.canvas", "Fotos/retrato-goblin.png"], true);
  await expect(page.locator("#notes")).toContainText("Cena.canvas");
  await app.quickOpen("Cena");
  await app.boardReady();
}

async function openMaker(app, page) {
  // Desenho: a selection shows the card's tools, or a token's HUD (ADR 0124:
  // in Tokens mode the HUD is a right click's).
  await app.railMode("draw");
  await app.select("g1");
  // A card becomes a token by the selection's tool; a token's settings are its HUD's ⋯.
  const more = page.getByTestId("board-token-panel-menu");
  await expect(more.or(page.getByTestId("board-tool-token"))).toBeVisible();
  if (await more.isVisible()) {
    await more.click();
    await page.getByTestId("board-token-panel-settings").click();
  } else await page.getByTestId("board-tool-token").click();
  await expect(page.getByTestId("board-token-dialog")).toBeVisible();
  await page.getByTestId("board-token-make").click();
  const maker = page.getByTestId("board-token-maker");
  await expect(maker).toBeVisible();
  return maker;
}

async function chooseSource(page) {
  await page.getByTestId("board-maker-folder").click();
  const list = page.locator(".quick:not([hidden]) .quick-list li");
  // On a touch screen the picker's field waits for the person's tap.
  if (await page.evaluate(() => matchMedia("(hover: none) and (pointer: coarse)").matches)) await page.locator(".quick:not([hidden]) input").click();
  await page.keyboard.type("retrato-goblin");
  await expect(list.first()).toContainText("retrato-goblin");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("board-maker-source")).toContainText("retrato-goblin.png");
}

test("the folder's pictures are offered for a token, in the question's words: no note, any kind of picture", async ({ app, page }) => {
  await openBoard(app, page);
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    await window.__harness.invoke("create_file", { path: "goblin de frente.png", base64: c.toDataURL("image/png").split(",")[1] });
    await window.__harness.invoke("create_file", { path: "Fotos/goblin.webp", base64: c.toDataURL("image/webp").split(",")[1] });
  });
  await app.folderChanged(["goblin de frente.png", "Fotos/goblin.webp"], true);
  await openMaker(app, page);
  await page.getByTestId("board-maker-folder").click();
  const quick = page.locator(".quick:not([hidden])");
  await expect(quick.getByRole("combobox", { name: "Que figura recortar?" })).toBeVisible();
  const names = () => quick.locator(".quick-list li > button > span:not(.path)").allTextContents();
  // A note could be chosen, and then nothing happened (2026-12-22).
  await quick.locator("input").fill("goblin");
  await expect.poll(names).toEqual(["goblin de frente.png", "goblin.webp", "retrato-goblin.png"]);
  await quick.locator("input").fill("zqnada");
  await expect(quick.locator(".quick-none")).toHaveText("Nada encontrado.");
  // Escape leaves the picker, and the maker stays under it.
  await page.keyboard.press("Escape");
  await expect(quick).toHaveCount(0);
  await expect(page.getByTestId("board-token-maker")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-token-maker")).toHaveCount(0);
});

const picturesOf = async (app) => (await app.files()).filter((f) => /token.*\.(webp|png)$/i.test(f));

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a crop moved and zoomed by the keyboard, a ring, a new picture beside the note, the note's property set", async ({ app, page }) => {
      await openBoard(app, page);
      const sourceBefore = await page.evaluate(() => window.__harness.bytes("Fotos/retrato-goblin.png"));
      const noteBefore = await noteOf(app);
      const maker = await openMaker(app, page);
      // On a phone the dialog fits the window.
      const box = await maker.boundingBox();
      expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
      // Every control has a name.
      for (const id of ["board-maker-folder", "board-maker-zoom", "board-maker-ring", "board-maker-colour", "board-maker-make"]) {
        const el = page.getByTestId(id);
        await expect(el).toBeVisible();
      }
      await expect(page.getByTestId("board-maker-make")).toBeDisabled();
      await chooseSource(page);
      await expect(page.getByTestId("board-maker-make")).toBeEnabled();
      await expect(page.getByTestId("board-maker-will")).toContainText("Goblin token.");

      // By the keyboard: the circle shows the picture's 200 × 200 centre; an arrow moves it by a twentieth of that, + zooms.
      const preview = page.getByTestId("board-maker-preview");
      await expect(preview).toHaveAttribute("data-cx", "150");
      await preview.focus();
      await page.keyboard.press("ArrowRight");
      await expect(preview).toHaveAttribute("data-cx", "160");
      await page.keyboard.press("Shift+ArrowRight");
      await expect(preview).toHaveAttribute("data-cx", "200");
      await page.keyboard.press("ArrowRight");
      await expect(preview).toHaveAttribute("data-cx", "200");
      await page.keyboard.press("+");
      await expect(preview).toHaveAttribute("data-zoom", "1.100");
      await page.keyboard.press("-");
      await expect(preview).toHaveAttribute("data-zoom", "1.000");
      await page.getByTestId("board-maker-zoom").fill("2");
      await expect(preview).toHaveAttribute("data-zoom", "2.000");
      await page.getByTestId("board-maker-ring").fill("12");
      await page.locator('[data-colour="ink"]').click();

      // The preview is the picture it will write: blue where the crop is (right half), transparent at the corner.
      const px = await preview.evaluate((c) => {
        const ctx = c.getContext("2d");
        return { centre: [...ctx.getImageData(128, 128, 1, 1).data], ring: [...ctx.getImageData(128, 6, 1, 1).data], corner: [...ctx.getImageData(2, 2, 1, 1).data] };
      });
      expect(px.centre[2]).toBeGreaterThan(150);
      expect(px.centre[0]).toBeLessThan(100);
      expect(px.corner[3]).toBe(0);
      // The ring in the theme's ink (dark), inside the circle's edge.
      expect(px.ring[3]).toBe(255);
      expect(Math.max(px.ring[0], px.ring[1], px.ring[2])).toBeLessThan(120);

      await page.getByTestId("board-maker-make").click();
      await expect(maker).toBeHidden();

      // A new picture beside the note, never over the source.
      await expect.poll(async () => (await picturesOf(app)).length, { timeout: 8000 }).toBe(1);
      const [made] = await picturesOf(app);
      expect(made).toMatch(/^Goblin token\.(webp|png)$/);
      const bytes = await page.evaluate((p) => window.__harness.bytes(p), made);
      expect(bytes.startsWith(made.endsWith("webp") ? "UklGR" : "iVBOR")).toBe(true);
      expect(await page.evaluate(() => window.__harness.bytes("Fotos/retrato-goblin.png"))).toBe(sourceBefore);

      // The note's property names it; nothing else in the note changed.
      await expect.poll(() => noteOf(app), { timeout: 8000 }).toContain(`token-image: "[[${made}]]"`);
      const noteAfter = await noteOf(app);
      expect(noteAfter.replace(/token-image: .*\n/, "")).toBe(noteBefore);
      expect(noteAfter.replace(/token-image: .*\n/, "").length).toBe(noteBefore.length);

      // The dialog is still the token's; applied, the token shows the new picture.
      await expect(page.getByTestId("board-token-dialog")).toBeVisible();
      await page.getByTestId("board-token-apply").click();
      const picture = page.locator('[data-testid="board-token"][data-token="g1"] .board-token-picture');
      await expect(picture).toHaveAttribute("src", new RegExp(`Goblin%20token\\.(webp|png)`), { timeout: 8000 });

      // A second make takes a free name; the first is as it was.
      const again = await openMaker(app, page);
      await chooseSource(page);
      await page.getByTestId("board-maker-make").click();
      await expect(again).toBeHidden();
      await expect.poll(async () => (await picturesOf(app)).length, { timeout: 8000 }).toBe(2);
      const second = (await picturesOf(app)).find((f) => f !== made);
      expect(second).toMatch(/^Goblin token 2\.(webp|png)$/);
      expect(await page.evaluate((p) => window.__harness.bytes(p), made)).toBe(bytes);
    });
  });
}

test("a picture dropped in from the computer is read, never written; Escape and Cancel leave nothing", async ({ app, page }) => {
  await openBoard(app, page);
  const maker = await openMaker(app, page);
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    c.getContext("2d").fillRect(0, 0, 64, 64);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByTestId("board-maker-file").setInputFiles({ name: "dentro.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByTestId("board-maker-source")).toContainText("dentro.png");
  const before = await app.files();
  await page.keyboard.press("Escape");
  await expect(maker).toBeHidden();
  // The token's own dialog is still there, with nothing written.
  await expect(page.getByTestId("board-token-dialog")).toBeVisible();
  expect(await app.files()).toEqual(before);
  expect(await noteOf(app)).toBe(NOTE);
});

test("without the right to edit the note, nothing is made and the person is told", async ({ app, page }) => {
  await openBoard(app, page, "?side=server&role=editor");
  const maker = await openMaker(app, page);
  await chooseSource(page);
  // The server takes the right away while the dialog is open.
  await page.evaluate(() => window.__harness.setRole("reader"));
  const before = await app.files();
  await page.getByTestId("board-maker-make").click();
  await expect(page.getByTestId("board-maker-said")).toContainText("Você não edita essa nota");
  await expect(maker).toBeVisible();
  expect(await app.files()).toEqual(before);
  expect(await noteOf(app)).toBe(NOTE);
});
