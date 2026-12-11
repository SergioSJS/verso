// The PDF reader's own pieces: the marks its companion note keeps, the place
// each PDF was left at, and the words of a partial answer.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

for (const name of ["marks", "place", "source", "snippet"]) {
  await build({ entryPoints: [`src/pdfread/${name}.ts`], bundle: true, format: "esm", platform: "node", external: ["pdfjs-dist"], outfile: `test/.bundles/pdfread-${name}.mjs`, logLevel: "error" });
}
const m = await import("./.bundles/pdfread-marks.mjs");

const NOTE = [
  "# Notes — Book",
  "",
  "![[Book.pdf]]",
  "",
  "> [!quote] [[Book.pdf#page=3&selection=1,0,1,9|Book, page 3]]",
  "> A passage",
  "",
  "> [!quote] [[./Livros/Book.pdf#page=12&selection=4,2,6,1&color=green|Book, page 12]]",
  "> Another",
  "> ",
  "> and what I think of it",
  "",
  "- 🔖 [[Book.pdf#page=7|Book, page 7]]",
  "- 🔖 [[Book.pdf#page=9|Book, page ix]]",
  "",
  "As [[Book.pdf#page=5&selection=0,0,0,4|the book]] says, and [[Other.pdf#page=3&selection=1,0,1,9]].",
  "",
].join("\n");

describe("the marks of a companion note", () => {
  test("passages and bookmarks are read, another PDF's are not", () => {
    const { passages, bookmarks } = m.readMarks(NOTE, "Book.pdf");
    assert.deepEqual(passages.map((p) => [p.page, p.color, p.line]), [[3, "yellow", 5], [12, "green", 8], [5, "yellow", 16]]);
    assert.equal(passages[0].text, "A passage");
    assert.deepEqual(bookmarks.map((b) => [b.page, b.line]), [[7, 13], [9, 14]]);
  });
  test("a name with the signs of an expression is a name", () => {
    const text = "> [!quote] [[A (1) [x].pdf#page=2&selection=0,0,0,1]]";
    assert.equal(m.readMarks("[[A+ (1).pdf#page=2&selection=0,0,0,1]]", "A+ (1).pdf").passages.length, 1);
    assert.equal(m.readMarks(text, "AAA (1).pdf").passages.length, 0);
  });
  test("the fragment says the colour only when it is not the default", () => {
    assert.equal(m.passageFragment(3, [1, 0, 1, 9]), "page=3&selection=1,0,1,9");
    assert.equal(m.passageFragment(3, [1, 0, 1, 9], "blue"), "page=3&selection=1,0,1,9&color=blue");
  });
  test("erasing takes the callout and its blank line, and nothing else", () => {
    const out = m.withoutPassage(NOTE, "Book.pdf", 3, [1, 0, 1, 9]);
    assert.equal(out, NOTE.replace("\n> [!quote] [[Book.pdf#page=3&selection=1,0,1,9|Book, page 3]]\n> A passage\n", ""));
    assert.equal(m.withoutPassage(NOTE, "Book.pdf", 4, [1, 0, 1, 9]), null);
  });
  test("a link inside a sentence of the person's is not erased", () => {
    assert.equal(m.withoutPassage(NOTE, "Book.pdf", 5, [0, 0, 0, 4]), null);
  });
  test("words added under a mark are known", () => {
    assert.equal(m.hasOwnWords(NOTE, "Book.pdf", 3, [1, 0, 1, 9]), false);
    assert.equal(m.hasOwnWords(NOTE, "Book.pdf", 12, [4, 2, 6, 1]), true);
  });
  test("another colour changes one word of one link", () => {
    const blue = m.recoloured(NOTE, "Book.pdf", 3, [1, 0, 1, 9], "blue");
    assert.equal(blue, NOTE.replace("selection=1,0,1,9|", "selection=1,0,1,9&color=blue|"));
    assert.equal(m.recoloured(blue, "Book.pdf", 3, [1, 0, 1, 9], "yellow"), NOTE);
    assert.equal(m.recoloured(NOTE, "Book.pdf", 12, [4, 2, 6, 1], "pink"), NOTE.replace("color=green", "color=pink"));
  });
  test("a bookmark goes alone", () => {
    assert.equal(m.withoutBookmark(NOTE, "Book.pdf", 7), NOTE.replace("- 🔖 [[Book.pdf#page=7|Book, page 7]]\n", ""));
    assert.equal(m.withoutBookmark(NOTE, "Book.pdf", 3), null);
  });
  test("the line endings of the file stay as they are", () => {
    const dos = NOTE.replace(/\n/g, "\r\n");
    assert.equal(m.readMarks(dos, "Book.pdf").passages.length, 3);
    const out = m.withoutPassage(dos, "Book.pdf", 3, [1, 0, 1, 9]);
    assert.equal(out, m.withoutPassage(NOTE, "Book.pdf", 3, [1, 0, 1, 9]).replace(/\n/g, "\r\n"));
    assert.equal(m.recoloured(dos, "Book.pdf", 3, [1, 0, 1, 9], "blue").replace(/\r\n/g, "").includes("\r"), false);
  });
});

describe("where a PDF was left", async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
  const p = await import("./.bundles/pdfread-place.mjs");
  const at = (page) => ({ page, left: 0, top: 700.5, zoom: "1.25", spread: 1, scroll: 0, rotation: 90 });

  test("kept and given back, by folder and path", () => {
    p.savePlace("/a", "x.pdf", at(4));
    assert.deepEqual(p.loadPlace("/a", "x.pdf"), at(4));
    assert.equal(p.loadPlace("/b", "x.pdf"), null);
  });
  test("a place that is not whole is not used, a wrong part falls to the default", () => {
    assert.equal(p.placeFrom({ page: 0 }), null);
    assert.equal(p.placeFrom("x"), null);
    assert.deepEqual(p.placeFrom({ page: 2, zoom: "huge", spread: 9, rotation: 45, top: "x" }), { page: 2, left: undefined, top: undefined, zoom: "page-width", spread: 0, scroll: 0, rotation: 0 });
    assert.equal(p.placeFrom({ page: 2, zoom: "page-fit" }).zoom, "page-fit");
  });
  test("it follows a rename and a folder moved", () => {
    p.savePlace("/a", "Livros/y.pdf", at(8));
    p.placesMoved("/a", "Livros", "Estante");
    assert.equal(p.loadPlace("/a", "Livros/y.pdf"), null);
    assert.equal(p.loadPlace("/a", "Estante/y.pdf").page, 8);
    p.placesMoved("/a", "Estante/y.pdf", "z.pdf");
    assert.equal(p.loadPlace("/a", "z.pdf").page, 8);
  });
  test("the least recently read goes first", () => {
    kept.clear();
    for (let i = 0; i < p.MAX_PLACES; i++) p.savePlace("/a", `${i}.pdf`, at(1));
    p.savePlace("/a", "0.pdf", at(2));
    p.savePlace("/a", "new.pdf", at(3));
    assert.equal(p.loadPlace("/a", "0.pdf").page, 2);
    assert.equal(p.loadPlace("/a", "1.pdf"), null);
    assert.equal(p.loadPlace("/a", "new.pdf").page, 3);
  });
  test("damaged storage reads as nothing kept", () => {
    kept.set("verso.pdfPlaces", "[1");
    kept.set("verso.pdfLook", '{"tone":"neon","side":"x"}');
    assert.equal(p.loadPlace("/a", "0.pdf"), null);
    assert.deepEqual(p.loadLook(), { side: null, tone: "plain", color: "yellow" });
  });
});

describe("the words around a result", async () => {
  const { pageText, around } = await import("./.bundles/pdfread-snippet.mjs");
  const page = pageText([{ str: "Title", hasEOL: true }, { type: "mark" }, { str: "a needle", hasEOL: true }, { str: "in the hay", hasEOL: false }]);
  test("the letters are counted without the ends of the lines", () => {
    assert.deepEqual(page, { text: "Titlea needlein the hay", breaks: [5, 13] });
  });
  test("a line's end is shown as a space", () => {
    const at = page.text.indexOf("needle");
    assert.deepEqual(around(page, at, at + 6, 40), { before: "Title a ", hit: "needle", after: " in the hay" });
    assert.deepEqual(around(page, 11, 15, 3), { before: "…eed", hit: "le in", after: " th…" });
  });
});

describe("a partial answer", async () => {
  // pdf.js's own build for Node asks for what a window has.
  globalThis.DOMMatrix ??= class {};
  globalThis.Path2D ??= class {};
  globalThis.ImageData ??= class {};
  const { rangeOf } = await import("./.bundles/pdfread-source.mjs");
  test("says which bytes it holds", () => {
    assert.deepEqual(rangeOf("bytes 0-1/5000"), { start: 0, end: 2, total: 5000 });
  });
  test("one that does not is not used", () => {
    for (const h of [null, "", "bytes */5000", "bytes 5-2/9", "bytes 0-9/9", "bytes 0-1/*"]) assert.equal(rangeOf(h), null);
  });
});
