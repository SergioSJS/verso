// The PDF reader in a tab of its own: the place it was left at, the side
// panel, zoom and layout, the search's results, the marks and bookmarks kept
// in the companion note, a locked file, and a long one read by pieces. The
// PDFs are made by pdf-file.mjs.

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";
import { makePdf, putFile } from "./pdf-file.mjs";

const SHOTS = existsSync("/out/e2e") ? "/out/e2e/pdf" : null;
async function shot(page, info, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

const reader = (page, name = "livro.pdf") => page.locator(".leaf:not([hidden])").filter({ has: page.getByRole("region", { name, exact: true }) }).locator(".pdf");
const field = (page, name) => reader(page, name).locator("input.pdf-page");
const layer = (page, n, name) => reader(page, name).locator(`.page[data-page-number="${n}"] .textLayer`);

async function openBook(app, page, options = {}, path = "livro.pdf") {
  const name = path.split("/").pop();
  await putFile(app, path, makePdf(options));
  await app.quickOpen(name);
  await expect(field(page, name)).toHaveValue(/./);
  await expect(layer(page, 1, name).locator("span").first()).toBeAttached({ timeout: 20_000 });
}
const button = (page, name, file) => reader(page, file).locator(".pdf-bar").getByRole("button", { name, exact: true });
async function choose(page, ...names) {
  for (const n of names) await page.locator(".menu button").filter({ hasText: new RegExp(`^${n.replace(/[()]/g, "\\$&")}$`) }).first().click();
}
/** Select the whole of a line of a page, as a drag leaves it. */
async function selectLine(page, n, line, name) {
  const span = layer(page, n, name).locator("span", { hasText: `Page ${n} line ${line}:` }).first();
  await span.scrollIntoViewIfNeeded();
  await span.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el.firstChild);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  });
  await expect(reader(page, name).getByRole("toolbar", { name: "Trecho selecionado" })).toBeVisible();
}
const marksDrawn = (page, color) => page.evaluate((c) => CSS.highlights?.get(`verso-mark-${c}`)?.size ?? 0, color);
const NOTE = "livro — Anotações.md";

test("a PDF opens where it was left: page, zoom, layout and turn; a link's page goes before it", async ({ app, page }) => {
  await app.open();
  await openBook(app, page);
  await field(page).fill("9");
  await field(page).press("Enter");
  await expect(field(page)).toHaveValue("9");
  await reader(page).locator(".pdf-zoom-now").click();
  await choose(page, "150%");
  await expect(reader(page).locator(".pdf-zoom-now")).toHaveText("150%");
  await button(page, "Exibição").click();
  await choose(page, "Girar à direita");
  await expect(reader(page).locator('.page[data-page-number="9"]')).toBeVisible();
  await expect(field(page)).toHaveValue("9");
  await page.waitForTimeout(600);
  await app.key("Mod+w");
  await expect(page.locator(".pdf")).toHaveCount(0);

  await app.quickOpen("livro.pdf");
  await expect(field(page)).toHaveValue("9", { timeout: 20_000 });
  await expect(reader(page).locator(".pdf-zoom-now")).toHaveText("150%");
  // Turned: wider than tall.
  const box = await reader(page).locator('.page[data-page-number="9"]').boundingBox();
  expect(box.width).toBeGreaterThan(box.height);

  // A window opened again has it too.
  await page.reload();
  await page.waitForFunction(() => window.__harness?.ready === true);
  await putFile(app, "livro.pdf", makePdf());
  await app.writeOutside("Leva.md", "Ver [[livro.pdf#page=4]].\n");
  await app.folderChanged(["Leva.md"], true);
  await app.quickOpen("livro.pdf");
  await expect(field(page)).toHaveValue("9", { timeout: 20_000 });
  await app.quickOpen("Leva");
  await page.locator(".leaf:not([hidden]) a", { hasText: "livro.pdf" }).first().click();
  await expect(field(page)).toHaveValue("4", { timeout: 20_000 });
});

test("the printed page numbers are the ones shown and typed", async ({ app, page }) => {
  await app.open();
  await openBook(app, page, { labels: true });
  await expect(field(page)).toHaveValue("i");
  await expect(reader(page).locator(".pdf-total")).toHaveText("(1 de 14)");
  await field(page).fill("5");
  await field(page).press("Enter");
  // Two pages in roman before it: the seventh of the file.
  await expect(reader(page).locator(".pdf-total")).toHaveText("(7 de 14)");
  await expect(field(page)).toHaveValue("5");
});

test("the contents, a link and a typed page each leave a way back", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page, { outline: true, links: true });
  const back = reader(page).locator(".pdf-back");
  await expect(back).toBeHidden();
  await button(page, "Painel lateral do PDF").click();
  const side = reader(page).locator(".pdf-side");
  await expect(side.getByRole("tab", { name: "Sumário" })).toHaveAttribute("aria-selected", "true");
  await expect(side.getByRole("button", { name: "Section 3.1" })).toHaveCount(0);
  await side.getByRole("button", { name: "Abrir ou recolher Chapter 3" }).click();
  await side.getByRole("button", { name: "Section 3.1" }).click();
  await expect(field(page)).toHaveValue("10");
  await shot(page, info, "outline");
  await back.click();
  await expect(field(page)).toHaveValue("1");
  await expect(back).toBeHidden();

  // A link of the page itself, and one to the web.
  await reader(page).locator('.page[data-page-number="1"] .annotationLayer a').first().click();
  await expect(field(page)).toHaveValue("9");
  await reader(page).locator(".pdf-scroll").focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(field(page)).toHaveValue("1");
  await page.keyboard.press("Alt+ArrowRight");
  await expect(field(page)).toHaveValue("9");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(field(page)).toHaveValue("1");
  await reader(page).locator('.page[data-page-number="1"] .annotationLayer a[href^="https://example.com"]').click();
  await expect.poll(() => app.calls("open_url")).toEqual([{ url: "https://example.com/book" }]);
});

test("the pages in small are drawn near the view and lead to theirs", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page, { pages: 60 });
  await button(page, "Painel lateral do PDF").click();
  const side = reader(page).locator(".pdf-side");
  await side.getByRole("tab", { name: "Páginas" }).click();
  await expect(side.locator(".pdf-thumb")).toHaveCount(60);
  await expect(side.locator('.pdf-thumb[data-page="2"] canvas')).toBeVisible();
  expect(await side.locator(".pdf-thumb canvas").count()).toBeLessThan(30);
  await shot(page, info, "thumbs");
  await side.locator('.pdf-thumb[data-page="5"]').click();
  await expect(field(page)).toHaveValue("5");
  await expect(side.locator('.pdf-thumb[aria-current="page"]')).toHaveAttribute("data-page", "5");
  // The panel follows the reading.
  await field(page).fill("50");
  await field(page).press("Enter");
  await expect(side.locator('.pdf-thumb[data-page="50"] canvas')).toBeVisible();
  await expect(side.locator('.pdf-thumb[data-page="2"] canvas')).toHaveCount(0);
});

test("the search lists its results with their words, and a chosen one is gone to", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page, { words: { 3: "a needle in the hay", 12: "Needle again, and needles" } });
  const search = reader(page).getByRole("searchbox", { name: "Buscar no PDF" });
  await search.fill("needle");
  await expect(reader(page).locator(".pdf-search-info")).toHaveText("1 de 3");
  await expect(field(page)).toHaveValue("3");
  await button(page, "Resultados").click();
  const hits = reader(page).locator(".pdf-hit");
  await expect(hits).toHaveCount(3);
  await expect(hits.first().locator("mark")).toHaveText("needle");
  await hits.nth(2).click();
  await expect(field(page)).toHaveValue("12");
  await expect(reader(page).locator(".pdf-search-info")).toHaveText("3 de 3");
  await expect(layer(page, 12).locator(".highlight.selected")).toHaveText("needle");
  await shot(page, info, "hits");
  // The next one starts from the chosen, around the end.
  await button(page, "Próximo resultado (Enter)").click();
  await expect(reader(page).locator(".pdf-search-info")).toHaveText("1 de 3");

  await reader(page).getByRole("button", { name: "Palavra inteira" }).click();
  await expect(hits).toHaveCount(2);
  await reader(page).getByRole("button", { name: "Diferenciar maiúsculas" }).click();
  await expect(hits).toHaveCount(1);
  await search.fill("");
  await expect(hits).toHaveCount(0);
  await expect(button(page, "Resultados")).toBeHidden();
});

test("zoom by key, menu and wheel; pages one at a time, across and side by side; the page's colours", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page);
  const now = reader(page).locator(".pdf-zoom-now");
  const fitted = await now.textContent();
  await reader(page).locator(".pdf-scroll").focus();
  await page.keyboard.press("+");
  await expect(now).not.toHaveText(fitted);
  await page.keyboard.press("0");
  await expect(now).toHaveText(fitted);
  const box = await reader(page).locator(".pdf-scroll").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, 100);
  await page.keyboard.up("Control");
  await expect.poll(async () => parseInt(await now.textContent(), 10)).toBeLessThan(parseInt(fitted, 10));

  const view = button(page, "Exibição");
  await view.click();
  await choose(page, "Rolagem", "Página a página");
  await expect(reader(page).locator(".pdfViewer .page")).toHaveCount(1);
  await reader(page).locator(".pdf-scroll").focus();
  await page.keyboard.press("ArrowRight");
  await expect(field(page)).toHaveValue("2");
  await view.click();
  await choose(page, "Rolagem", "Vertical");
  await expect(reader(page).locator(".pdfViewer .page")).toHaveCount(14);
  await expect(field(page)).toHaveValue("2");
  await view.click();
  await choose(page, "Páginas lado a lado", "Duas páginas (com capa)");
  await expect(reader(page).locator(".spread").first().locator(".page")).toHaveCount(1);
  await view.click();
  await choose(page, "Páginas lado a lado", "Duas páginas (sem capa)");
  await expect(reader(page).locator(".spread").first().locator(".page")).toHaveCount(2);
  await shot(page, info, "spread");
  await view.click();
  await choose(page, "Cores da página", "Escuras");
  await expect(reader(page)).toHaveAttribute("data-tone", "dark");
  await shot(page, info, "dark");
});

test("a passage is marked in a colour in the note beside the PDF, on any page, recoloured and erased", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page, {}, "Livros/livro.pdf");
  await selectLine(page, 1, 3);
  await shot(page, info, "selection");
  await reader(page).getByRole("button", { name: "Marcar em verde" }).click();
  await expect.poll(() => marksDrawn(page, "green")).toBe(1);
  const path = "Livros/livro — Anotações.md";
  let text = await app.file(path);
  expect(text).toContain("&color=green|livro, página 1]]\n> Page 1 line 3: the quick brown fox");
  // The reader stayed alone: marking opens nothing.
  await expect(page.locator(".pane")).toHaveCount(1);

  // Past the pages drawn first.
  await field(page).fill("13");
  await field(page).press("Enter");
  await expect(layer(page, 13).locator("span").first()).toBeAttached();
  await selectLine(page, 13, 2);
  await reader(page).getByRole("button", { name: "Marcar em amarelo" }).click();
  await expect.poll(() => marksDrawn(page, "yellow")).toBe(1);

  await button(page, "Marcar esta página").click();
  await expect(button(page, "Tirar o marcador desta página")).toBeVisible();
  text = await app.file(path);
  expect(text).toMatch(/\n- 🔖 \[\[.*livro\.pdf#page=13\|livro, página 13\]\]\n$/u);

  await button(page, "Painel lateral do PDF").click();
  const side = reader(page).locator(".pdf-side");
  await side.getByRole("tab", { name: "Marcas" }).click();
  await expect(side.locator(".pdf-mark")).toHaveCount(3);
  await shot(page, info, "marks");
  await side.locator(".pdf-mark-go").first().click();
  await expect(field(page)).toHaveValue("1");
  await expect.poll(() => marksDrawn(page, "green")).toBe(1);

  await side.locator(".pdf-mark").first().getByRole("button", { name: "Marcas" }).click();
  await choose(page, "Marcar em rosa");
  await expect.poll(() => marksDrawn(page, "pink")).toBe(1);
  expect(await marksDrawn(page, "green")).toBe(0);
  expect(await app.file(path)).toContain("&color=pink|");

  // Clicked on the page: its own menu.
  const line = await layer(page, 1).locator("span", { hasText: "Page 1 line 3:" }).first().boundingBox();
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await page.mouse.click(line.x + 30, line.y + line.height / 2);
  await choose(page, "Apagar a marca");
  await expect.poll(() => marksDrawn(page, "pink")).toBe(0);
  expect(await app.file(path)).not.toContain("line 3");

  await side.locator(".pdf-mark-go").first().click();
  await button(page, "Tirar o marcador desta página").click();
  await expect(button(page, "Marcar esta página")).toBeVisible();
  expect(await app.file(path)).not.toContain("🔖");
});

test("erasing a mark with words of the person's asks first; the mark leads to the note", async ({ app, page }) => {
  await app.open();
  await app.writeOutside(NOTE, "# Anotações — livro\n\n![[livro.pdf]]\n\n> [!quote] [[livro.pdf#page=1&selection=1,0,1,10|livro, página 1]]\n> Page 1 lin\n> o que eu penso disto\n");
  await openBook(app, page);
  await expect.poll(() => marksDrawn(page, "yellow")).toBe(1);
  await button(page, "Painel lateral do PDF").click();
  const side = reader(page).locator(".pdf-side");
  await side.getByRole("tab", { name: "Marcas" }).click();
  const more = side.locator(".pdf-mark").first().getByRole("button", { name: "Marcas" });
  await more.click();
  await choose(page, "Apagar a marca");
  const asked = page.getByRole("alertdialog").filter({ hasText: "Há palavras suas" });
  await expect(asked).toBeVisible();
  await asked.getByRole("button", { name: "Cancelar" }).click();
  expect(await app.file(NOTE)).toContain("o que eu penso disto");
  await more.click();
  await choose(page, "Ver nas anotações");
  await expect(page.locator(".pane")).toHaveCount(2);
  await expect(page.locator(".cm-content").first()).toContainText("o que eu penso disto");
});

test("a quote's link leads back to its page and its passage", async ({ app, page }) => {
  await app.open();
  await app.writeOutside(NOTE, "# Anotações — livro\n\n> [!quote] [[livro.pdf#page=12&selection=20,0,20,12&color=blue|livro, página 12]]\n> Page 12 line\n");
  await putFile(app, "livro.pdf", makePdf());
  await app.folderChanged([NOTE], true);
  await app.quickOpen("livro — Anotações");
  await page.locator(".leaf:not([hidden]) a", { hasText: "livro, página 12" }).first().click();
  await expect(field(page)).toHaveValue("12", { timeout: 20_000 });
  await expect.poll(() => marksDrawn(page, "blue")).toBe(1);
  const span = layer(page, 12).locator("> span").nth(20);
  await expect(span).toBeInViewport();
});

test("two PDFs side by side each keep their marks drawn, and closing one leaves the other's", async ({ app, page }) => {
  await app.open();
  for (const n of ["um", "dois"]) await app.writeOutside(`${n} — Anotações.md`, `> [!quote] [[${n}.pdf#page=1&selection=1,0,1,10|${n}, página 1]]\n> x\n`);
  await openBook(app, page, {}, "um.pdf");
  await expect.poll(() => marksDrawn(page, "yellow")).toBe(1);
  await app.command("Dividir à direita");
  await expect(page.locator(".pane")).toHaveCount(2);
  await openBook(app, page, {}, "dois.pdf");
  await expect.poll(() => marksDrawn(page, "yellow")).toBeGreaterThanOrEqual(2);
  const both = await marksDrawn(page, "yellow");
  await app.key("Mod+w");
  await expect.poll(() => marksDrawn(page, "yellow")).toBeLessThan(both);
  expect(await marksDrawn(page, "yellow")).toBeGreaterThanOrEqual(1);
});

test("a locked PDF asks its password, says a wrong one and opens with the right one", async ({ app, page }, info) => {
  await app.open();
  await putFile(app, "livro.pdf", makePdf({ pages: 3, password: "segredo" }));
  await app.quickOpen("livro.pdf");
  const pass = reader(page).getByLabel("Senha");
  await expect(pass).toBeFocused({ timeout: 20_000 });
  await shot(page, info, "password");
  await pass.fill("errada");
  await pass.press("Enter");
  await expect(reader(page).getByText("Senha incorreta. Tente de novo.")).toBeVisible();
  await reader(page).getByLabel("Senha").fill("segredo");
  await reader(page).getByRole("button", { name: "Abrir", exact: true }).click();
  await expect(layer(page, 1).locator("span", { hasText: "Title of page 1" })).toBeAttached({ timeout: 20_000 });
  await expect(reader(page).locator(".pdf-message")).toBeHidden();
});

test("a long PDF is read by pieces, never whole, and its last page comes", async ({ app, page }) => {
  await app.open();
  const asked = [];
  page.on("response", (r) => {
    if (decodeURIComponent(r.url()).endsWith("/livro.pdf")) asked.push([r.status(), Number(r.headers()["content-length"] ?? 0)]);
  });
  await openBook(app, page, { pages: 20, bulk: 12 * 1024 * 1024 });
  await field(page).fill("20");
  await field(page).press("Enter");
  await expect(layer(page, 20).locator("span", { hasText: "Title of page 20" })).toBeAttached();
  expect(asked.length).toBeGreaterThan(1);
  expect(asked.every(([status]) => status === 206)).toBe(true);
  expect(asked.length).toBeLessThan(12);
});

test("a PDF changed on disk is read again where it was", async ({ app, page }) => {
  await app.open();
  await openBook(app, page);
  await field(page).fill("6");
  await field(page).press("Enter");
  await expect(layer(page, 6).locator("span").first()).toBeAttached();
  await page.waitForTimeout(600);
  await putFile(app, "livro.pdf", makePdf({ words: { 6: "a new line in it" } }));
  await expect(layer(page, 6).locator("span", { hasText: "a new line in it" })).toBeAttached({ timeout: 20_000 });
  await expect(field(page)).toHaveValue("6");
});

test("inside a note the reader is whole but has no side panel and marks nothing", async ({ app, page }, info) => {
  await app.open();
  await app.writeOutside("Com livro.md", "# Com livro\n\n![[livro.pdf#page=3]]\n\nDepois.\n");
  await putFile(app, "livro.pdf", makePdf());
  await app.folderChanged(["Com livro.md"], true);
  await app.quickOpen("Com livro");
  const pdf = page.locator(".embed-pdf .pdf").first();
  await expect(pdf.locator('.page[data-page-number="3"] .textLayer span').first()).toBeAttached({ timeout: 20_000 });
  await expect(pdf.locator("input.pdf-page")).toHaveValue("3");
  await expect(pdf.getByRole("button", { name: "Painel lateral do PDF" })).toHaveCount(0);
  expect((await pdf.boundingBox()).width).toBeGreaterThan(300);
  expect((await pdf.boundingBox()).height).toBeGreaterThan(300);
  await shot(page, info, "embed");
});

test("the reader fits the window, its panel over the pages where it is narrow @layout", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page, { outline: true });
  await shot(page, info, "plain");
  const bar = reader(page).locator(".pdf-bar");
  const inside = await bar.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return [...b.querySelectorAll("button, input")].filter((x) => x.offsetParent).every((x) => {
      const q = x.getBoundingClientRect();
      return q.left >= r.left - 1 && q.right <= r.right + 1;
    });
  });
  expect(inside).toBe(true);
  await button(page, "Painel lateral do PDF").click();
  await expect(reader(page).locator(".pdf-side")).toBeVisible();
  await shot(page, info, "plain-side");
  const narrow = (await reader(page).boundingBox()).width <= 620;
  await reader(page).getByRole("button", { name: "Chapter 2", exact: true }).click();
  await expect(field(page)).toHaveValue("5");
  // Over the pages, the panel goes once it has led somewhere.
  if (narrow) await expect(reader(page).locator(".pdf-side")).toBeHidden();
  else await expect(reader(page).locator(".pdf-side")).toBeVisible();
  if (!narrow) return;

  // One row, the search a second one while it is in use.
  const height = async () => (await bar.boundingBox()).height;
  expect(await height()).toBeLessThan(64);
  await bar.getByRole("button", { name: "Buscar no PDF" }).click();
  const search = reader(page).getByRole("searchbox", { name: "Buscar no PDF" });
  await expect(search).toBeFocused();
  await search.fill("page 7");
  await expect(reader(page).locator(".pdf-search-info")).toHaveText(/^1 de/);
  await expect(field(page)).toHaveValue("7");
  await shot(page, info, "narrow-search");
  await search.press("Escape");
  await expect(search).toBeHidden();
  expect(await height()).toBeLessThan(64);
  // What the row leaves out is in the view menu.
  await button(page, "Exibição").click();
  await shot(page, info, "narrow-menu");
  await choose(page, "Zoom", "200%");
  await expect.poll(async () => (await reader(page).locator('.page[data-page-number="7"]').boundingBox()).width).toBeGreaterThan(1000);
});

test("in a narrow pane of a wide window the bar is the same one row", async ({ app, page }, info) => {
  await app.open();
  await openBook(app, page, {}, "livro.pdf");
  await app.command("Dividir à direita");
  await expect(page.locator(".pane")).toHaveCount(2);
  await page.setViewportSize({ width: 1300, height: 900 });
  const bar = reader(page).first().locator(".pdf-bar");
  await expect.poll(async () => (await bar.boundingBox()).height).toBeLessThan(50);
  await expect(bar.getByRole("button", { name: "Buscar no PDF" })).toBeVisible();
  await shot(page, info, "split");
  // The find key opens the search it folds away.
  await reader(page).first().locator(".pdf-scroll").click({ position: { x: 5, y: 5 } });
  await app.key("Mod+f");
  await expect(reader(page).first().getByRole("searchbox", { name: "Buscar no PDF" })).toBeFocused();
});
