// A diagram or a picture shown large (src/largeView.ts; the maintainer,
// 2026-12-10: a wide Mermaid diagram could not be read in a note, and
// nothing enlarged it).

import { test, expect, modeOn } from "./fixtures.mjs";

const WIDE = "```mermaid\nsequenceDiagram\n" + Array.from({ length: 9 }, (_, i) => `    participant P${i} as Participante número ${i + 1}`).join("\n") + "\n" + Array.from({ length: 8 }, (_, i) => `    P${i}->>P${i + 1}: Mensagem ${i + 1}`).join("\n") + "\n```\n";

async function open(app, text) {
  await app.open();
  await app.writeOutside("Grande.md", text);
  await app.folderChanged(["Grande.md"], true);
  await app.quickOpen("Grande");
}
const view = (page) => page.locator(".large-view");
/** The height a participant's letters are drawn at, on the screen. */
const letters = (root) => root.locator("text.actor").first().evaluate((e) => e.getBoundingClientRect().height);
const level = async (page) => parseInt(await page.locator(".large-level").textContent(), 10);

test("a wide diagram opens large in Reading, zooms by buttons, keys and wheel, moves, and Esc gives the focus back", async ({ app, page }) => {
  await open(app, WIDE);
  const block = page.locator(".preview .mermaid-block");
  await expect(block.locator(".mermaid-svg-container svg")).toBeVisible();
  const button = block.getByRole("button", { name: "Ampliar" });
  // Seen without a pointer over the diagram.
  expect(Number(await button.evaluate((e) => getComputedStyle(e).opacity))).toBeGreaterThan(0.5);
  const small = await letters(block);
  await button.click();
  await expect(view(page)).toBeVisible();
  await expect(view(page)).toHaveAttribute("aria-modal", "true");
  const before = await level(page);
  expect(await letters(view(page))).toBeGreaterThan(small);
  await view(page).getByRole("button", { name: "Aproximar" }).click();
  await expect.poll(() => level(page)).toBeGreaterThan(before);
  const one = await level(page);
  await page.keyboard.press("+");
  await page.keyboard.press("+");
  await expect.poll(() => level(page)).toBeGreaterThan(one);
  const two = await letters(view(page));
  expect(two).toBeGreaterThan(small * 1.5);
  // Moved by a drag.
  const at = () => page.locator(".large-content").evaluate((e) => e.getBoundingClientRect().left);
  const left = await at();
  const size = page.viewportSize();
  await page.mouse.move(size.width / 2, size.height / 2);
  await page.mouse.down();
  await page.mouse.move(size.width / 2 - 120, size.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(at).toBeLessThan(left - 60);
  await expect(view(page), "a drag is not a click beside it").toBeVisible();
  // Ctrl and the wheel zoom it, never the window.
  const was = await level(page);
  await page.locator(".large-stage").evaluate((e) => e.dispatchEvent(new WheelEvent("wheel", { deltaY: 60, ctrlKey: true, clientX: 200, clientY: 200, bubbles: true, cancelable: true })));
  await expect.poll(() => level(page)).toBeLessThan(was);
  await page.keyboard.press("0");
  await expect.poll(() => level(page)).toBe(before);
  await page.keyboard.press("Escape");
  await expect(view(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  // A click on the diagram opens it too; the button closes it.
  await block.locator(".mermaid-svg-container").click();
  await expect(view(page)).toBeVisible();
  await view(page).getByRole("button", { name: "Fechar" }).click();
  await expect(view(page)).toHaveCount(0);
});

test("in Edit the button opens it and leaves the caret and the diagram alone", async ({ app, page }) => {
  await open(app, `Antes.\n\n${WIDE}\nDepois.\n`);
  await modeOn(page, "Editar");
  const block = page.locator(".cm-lp-mermaid");
  await expect(block.locator(".mermaid-svg-container svg")).toBeVisible();
  await block.getByRole("button", { name: "Ampliar" }).click();
  await expect(view(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(view(page)).toHaveCount(0);
  await expect(block.locator(".mermaid-svg-container svg"), "still drawn, not its source").toBeVisible();
});

test("a picture of a note opens large, in Reading and in Edit", async ({ app, page }) => {
  await app.open();
  await app.quickOpen("18 - Documentos");
  for (const [mode, place] of [["Leitura", ".preview .preview-image-box"], ["Editar", ".editor .cm-lp-image-box"]]) {
    await modeOn(page, mode);
    const box = page.locator(place).first();
    await box.scrollIntoViewIfNeeded();
    await expect.poll(() => box.locator("img").evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
    await box.hover();
    await box.getByRole("button", { name: "Ampliar" }).click();
    await expect(view(page).locator("img")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(view(page)).toHaveCount(0);
  }
});

test("a diagram with an error has nothing to enlarge", async ({ app, page }) => {
  await open(app, "```mermaid\ngraph TD\n  A[[[-->\n```\n");
  await expect(page.locator(".preview .mermaid-error")).toBeVisible();
  await expect(page.locator(".preview .mermaid-block .large-btn")).toBeHidden();
});
