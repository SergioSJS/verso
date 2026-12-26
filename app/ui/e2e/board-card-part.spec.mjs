// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board's card and pin that name a part of their file (JSON Canvas
// `subpath`, which Obsidian writes): the heading's section, the block or the
// PDF's page alone, and the file opened there. They showed, and opened, the
// whole file (the hunt over Atlas VTT's fixed bugs, 2026-12-23). The same for
// a note's section embedded inside a card.

import { test, expect } from "./fixtures.mjs";

const LONG = Array.from({ length: 60 }, (_, i) => `Linha ${i + 1} da entrada.\n`).join("\n");
const NOTE = `# Castelo\n\n## Entrada\n\n${LONG}\n## Cripta\n\nO caixão está aberto.\n\n### O altar\n\nCera fria.\n\n## Torre\n\nVento e corujas. ^torre\n`;
const node = (id, x, more) => ({ id, type: "file", x, y: 0, width: 320, height: 300, ...more });
const BOARD = {
  nodes: [
    node("sec", 0, { file: "Castelo.md", subpath: "#Cripta" }),
    node("blk", 360, { file: "Castelo.md", subpath: "#^torre" }),
    node("emb", 720, { file: "Diário da sessão.md" }),
    node("pag", 0, { file: "assets/manual-verso.pdf", subpath: "#page=2", y: 340 }),
    { id: "pin", type: "file", file: "Castelo.md", subpath: "#Torre", x: 420, y: 420, width: 32, height: 32, verso: { pin: true } },
  ],
  edges: [],
};

test.beforeEach(async ({ app }, info) => {
  test.skip(/^(phone|tablet)/.test(info.project.name), "one layout is enough: what is drawn and where it opens");
  await app.open();
  await app.writeOutside("Castelo.md", NOTE);
  await app.writeOutside("Diário da sessão.md", "Fomos até lá:\n\n![[Castelo#Cripta]]\n\nDepois, [[Castelo#Torre|a torre]].\n");
  await app.writeOutside("Partes.canvas", JSON.stringify(BOARD));
  await app.folderChanged(["Castelo.md", "Diário da sessão.md", "Partes.canvas"], true);
  await app.quickOpen("Partes.canvas");
  await app.boardReady();
});

test("a card with a heading shows its section, one with a block the block, and a pin says the heading", async ({ page }) => {
  const section = page.locator(".board-card").filter({ has: page.locator(".board-card-title", { hasText: "Castelo › Cripta" }) });
  await expect(section).toContainText("O caixão está aberto.");
  await expect(section).toHaveCount(1);
  await expect(section).toContainText("Cera fria.");
  await expect(section).not.toContainText("da entrada");
  await expect(section).not.toContainText("corujas");
  const block = page.locator(".board-card", { hasText: "Vento e corujas." });
  await expect(block).toHaveCount(1);
  await expect(block).not.toContainText("O caixão");
  await expect(page.locator('.board-pin[data-pin="pin"] .board-pin-label')).toHaveText("Castelo › Torre");
});

test("a section embedded in a card is that section alone", async ({ page }) => {
  const embed = page.locator(".board-card .embed-note");
  await expect(embed.locator(".embed-note-title")).toHaveText("Castelo › Cripta");
  await expect(embed).toContainText("O caixão está aberto.");
  await expect(embed).not.toContainText("da entrada");
});

test("the card of a PDF's page opens on that page", async ({ page }) => {
  const pdf = page.locator(".board-card", { hasText: "manual-verso" });
  await expect(pdf.locator('.page[data-page-number="2"] canvas')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => pdf.locator(".pdfViewer").evaluate((v) => {
    const box = v.parentElement.getBoundingClientRect();
    const two = v.querySelector('.page[data-page-number="2"]').getBoundingClientRect();
    return two.top < box.top + box.height / 2 && two.bottom > box.top;
  })).toBe(true);
});

test("a pin's click opens the note at its heading", async ({ page }) => {
  // Excalidraw's canvas takes the pointer, over the pin's mark.
  const mark = await page.locator('.board-pin[data-pin="pin"] .board-pin-mark').boundingBox();
  await page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
  const note = page.getByRole("tabpanel", { name: /^Castelo/ });
  await expect(note.getByText("Vento e corujas.").first()).toBeInViewport();
});

test("the editor of a card with a heading opens at that heading", async ({ page }) => {
  const section = page.locator(".board-card").filter({ has: page.locator(".board-card-title", { hasText: "Castelo › Cripta" }) });
  const box = await section.boundingBox();
  const at = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.dblclick(...at);
  // Entered, the next click on its text edits it there.
  await expect(page.locator(".board-card-slot.is-active")).toHaveCount(1);
  await page.waitForTimeout(500);
  const editor = section.locator(".cm-content");
  // On a slow machine the card is entered between the two clicks, and the
  // second one has opened the editor: one more would only move the caret.
  if ((await editor.count()) === 0) await page.mouse.click(...at);
  await expect(editor).toBeFocused();
  await expect(section.locator(".cm-line", { hasText: "O caixão está aberto." })).toBeInViewport();
  await page.keyboard.type(" (aqui)");
  await expect(section.locator(".cm-line", { hasText: "Cripta (aqui)" })).toBeVisible();
});

test("a heading that is gone is said over the whole note", async ({ app, page }) => {
  await app.writeOutside("Castelo.md", NOTE.replace("## Cripta", "## Catacumba"));
  await app.folderChanged(["Castelo.md"], true);
  const card = page.locator(".board-card").filter({ has: page.locator(".board-card-title", { hasText: "Castelo › Cripta" }) });
  await expect(card.locator(".part-gone")).toHaveText("A nota não tem o título “Cripta”; ela aparece desde o começo.");
  await expect(card).toContainText("Linha 1 da entrada.");
});
