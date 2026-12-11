# ADR 0125 — The PDF reader: its place, and marks kept in the companion note

- Date: 2026-12-10
- Source: the maintainer, 2026-12-10, after using the reader: it was too
  weak, it did not keep the page or the settings. He asked for a map of what
  it lacked, and approved building the whole of it (basics, reading,
  annotation, performance and the defects found), with the marks in the note
  beside the PDF, as the map recommended. Those two are marked
  `[DECIDED 2026-12-10]`; everything else is the author's and marked
  `[PROPOSED]`. Written by Opus 5.5; to be read by the other model
  ([0032](0032-author-and-reviewer-roles.md)).
- Builds on: [0012](0012-files-are-source-of-truth.md),
  [0026](0026-core-ui-contract-inviolable-rules.md),
  [0035](0035-cross-cutting-requirements.md),
  [0076](0076-the-window-on-every-screen.md) item 10 (the pinch),
  [0082](0082-live-co-editing-of-a-synced-folder.md) (a write to a note live in its room).
- Status in the briefing: not present.

## Context

The reader was pdf.js's viewer with a bar: pages, zoom, spreads, a search,
a link to the page, and a quote written to the companion note
(`<name> — Notes.md`, beside the PDF). It opened every file at page 1, whole,
with no contents, no way back from a link and no marking.

The map also found defects of the old reader: quoted passages painted on the
first ten pages only; two open PDFs erasing each other's; a link to a page
(`[[x.pdf#page=N]]`) opening at page 1; the two spreads' names swapped.

## Decision

### 1. Scope `[DECIDED 2026-12-10]`

All four groups of the map are built: the place kept and the basics of the
bar; contents, thumbnails, results, zoom, layouts and page colours; marks and
bookmarks; reading by pieces and the defects.

### 2. Marks live in the companion note, the PDF is never written `[DECIDED 2026-12-10]`

A mark is what a quote already was: a quote callout whose link names the page
and the selection. So marks are plain Markdown, found by search and backlinks,
synced and merged as any note, and readable without Verso.

### 3. How they are written `[PROPOSED]`

- The colour is one more word of the link's fragment:
  `[[x.pdf#page=3&selection=1,0,1,9&color=green|…]]`; yellow, the default,
  writes nothing, so every older quote is a yellow mark.
- A bookmark is a list line: `- 🔖 [[x.pdf#page=3|x, page 3]]`.
- Erasing a mark takes its callout. If the person wrote under it, they are
  asked first. A link in a sentence of theirs is never touched.
- Every other byte of the note is kept, line endings included, and the write
  goes over the revision read (or through the note's room).

### 4. The place is the device's `[PROPOSED]`

Page, point, zoom, spread, scrolling and rotation are kept per PDF in the
window's own storage (300 files, the least recently read going first), as the
folds and the table widths are; never in the folder. Two devices each keep
their own place. A rename or a move inside Verso carries it. A link that names
a page goes before the place kept.

### 5. The reader inside something else `[PROPOSED]`

An embed, a board's card and a preview have the same reader without the side
panel, the marks and the kept place.

### 6. Read by pieces `[PROPOSED]`

The window asks the first megabyte with a `Range`; a small file comes whole in
it, and pdf.js asks for the rest as pages need it. Nothing new crosses the
contract: `verso://` and the server already answered ranges for media; they
now let the app's own origin read `Content-Range`. Where ranges are not
answered the file comes whole, as before. A file that changed meanwhile says
so and offers to be read again.

### 7. The bar in a narrow reader `[PROPOSED]`

Up to 620 px (a phone, a split, an embed) the bar is one row in the same
order: the search folds behind its button, and what does not fit is in the
view menu.

## Consequences

- Choosing a result in the list sets private fields of pdf.js's find
  controller, which only steps to the next or the previous one;
  `pdf-reader.spec.mjs` fails on an upgrade that changes them.
- A PDF replaced by another edition keeps marks that may no longer match its
  text; a mark whose text layer does not reach it is not painted, and stays in
  the note.

## Discarded alternatives

- Marks written into the PDF as annotations: offered in the map as the other
  way, and not recommended there; it would change a file the person did not
  write, and neither search nor links would see it.

## Status

Proposed 2026-12-10; items 1 and 2 decided by the maintainer that day. Built
the same day.
