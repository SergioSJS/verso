// Typing in a long note never moves the view when the note saves: the
// caret stays on the line being typed, at the same height on the screen, in
// view, with the editor's focus, and the sheet's scroll stays where it was —
// in Editar (Live Preview), in Fonte, and in a code file. Also when the
// file comes back from outside with the same text (git putting it back, the
// watcher's echo, sync bringing it down), in the window of a file opened
// alone (whose host tells the window of every write, its own too), and in a
// synced folder's live note, whose room writes the file (ADR 0082).
// The maintainer, 2026-12-01: saving threw the view to the top of the file
// (it had been fixed on 2026-10-27 and came back). The pointer rests on the
// text, as a person's does while typing: over the note's header row the
// empty properties' strip opens, by design (css/panes.css).
// And at the END of a long note with properties (the maintainer, again on
// 2026-12-01, 0.9.0-beta.4): each save drew the properties' rows again, and
// WebKit, taking the old rows out first, cut the scroll of a sheet scrolled
// to its end to the shorter page — the text jumped down by the panel's
// height (145 px with four rows here), in Editar and in Fonte (props.ts,
// `render` and `swap`). In the middle of the note nothing moved, which is
// why the first test of this file did not see it.

import { test, expect, modeOn } from "./fixtures.mjs";
import { NOTA_LONGA } from "./scroll-end-note.mjs";

const fill = (n) => Array.from({ length: n }, (_, i) => `## Parte ${i + 1}\n\nUm parágrafo da parte ${i + 1}, comprido o bastante para ocupar espaço no painel do teste.\n`).join("\n");
const NOTE_TEXT = `# Longa\n\n${fill(80)}`;
const CODE_TEXT = Array.from({ length: 400 }, (_, i) => `const linha${i + 1} = "um texto da linha ${i + 1}";`).join("\n") + "\n";
/** His note's shape, with properties above the text. */
const WORK_NOTE = `---\ntags:\n  - plataforma\n  - migração\nstatus: em andamento\ndono: equipe\n---\n${NOTA_LONGA}`;

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };

/** The sync's state said as the host says it, and its link up (live.spec.mjs). */
async function syncedFolder(app) {
  await app.page.evaluate((st) => {
    window.__harness.rooms.up = true;
    window.__harness.core.handlers.folder_sync = () => st;
  }, SYNCED);
  await app.emit("sync-status", SYNCED);
}

async function openFile(app, path, text, mode) {
  await app.writeOutside(path, text);
  await app.folderChanged([path], true);
  await app.quickOpen(path.replace(/\.md$/, ""));
  if (mode) await modeOn(app.page, mode);
  await expect(app.page.locator(".leaf:not([hidden]) .cm-content")).toBeVisible();
  // A text file's tab shows its editor empty and reads the file into it
  // after (leaves/textfile.ts): the test starts once the file's last line
  // is in the editor and the file is long enough to scroll — not on the
  // empty editor, where no scroller is found yet (a phone in WebKit got
  // there first, 2026-12-03).
  const last = text.trimEnd().split("\n").pop();
  await expect
    .poll(() => app.page.evaluate(([src, line]) => {
      const { view, scroller } = eval(src);
      return !!view && view.state.doc.toString().includes(line) && scroller !== null;
    }, [VIEW, last]), { message: `${path} is read into its editor, which scrolls` })
    .toBe(true);
}

/** The visible tab's editor (CodeMirror's view) and its scroller (the
 *  sheet of a note, the editor's own of a code file), in the page. */
const VIEW = `(() => {
  const host = [...document.querySelectorAll(".leaf:not([hidden]) .editor")].find((e) => e.offsetParent !== null && e.__cmView);
  const view = host?.__cmView ?? null;
  const leaf = host?.closest(".leaf") ?? null;
  const scroller = leaf ? [leaf, ...leaf.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? null : null;
  return { view, scroller };
})()`;

/** Where things stand in the visible tab: the scroller's scroll, the
 *  caret's place in the text and on the screen (from the window's top: the
 *  scroller's own top moves when the row above it comes or goes),
 *  whether it is in view, and whether the editor has the focus. */
function probe(page) {
  return page.evaluate((src) => {
    const { view, scroller } = eval(src);
    if (!view || !scroller) return null;
    const head = view.state.selection.main.head;
    const at = view.coordsAtPos(head);
    const sr = scroller.getBoundingClientRect();
    return {
      top: Math.round(scroller.scrollTop),
      head,
      line: view.state.doc.lineAt(head).text,
      caret: at ? Math.round(at.top) : null,
      inView: !!at && at.top >= sr.top && at.bottom <= sr.bottom,
      focused: view.hasFocus,
    };
  }, VIEW);
}

/** The caret at the end of a line of plain text in the middle of the
 *  file, that line in the middle of the view, and the editor focused — as
 *  a click there leaves it. */
async function caretInTheMiddle(page) {
  // A mode change just before builds the editor again: wait for it.
  await expect.poll(() => page.evaluate((src) => !!eval(src).view, VIEW)).toBe(true);
  await page.evaluate((src) => {
    const { view } = eval(src);
    const doc = view.state.doc;
    let n = Math.floor(doc.lines / 2);
    while (n < doc.lines && !/parágrafo|const linha/.test(doc.line(n).text)) n++;
    view.focus();
    view.dispatch({ selection: { anchor: doc.line(n).to }, scrollIntoView: true });
  }, VIEW);
  await page.waitForTimeout(200);
  await page.evaluate((src) => {
    const { view, scroller } = eval(src);
    const at = view.coordsAtPos(view.state.selection.main.head);
    const sr = scroller.getBoundingClientRect();
    scroller.scrollTop += at.top - (sr.top + sr.height / 2);
  }, VIEW);
  await page.waitForTimeout(300);
}

/** The caret at the end of the file's last line of text and the sheet
 *  scrolled to its end, reached from the top a screen at a time as a person
 *  scrolls (the editor measures what it passes on the way). */
async function caretAtTheEnd(page) {
  await page.evaluate(async (src) => {
    const { view, scroller } = eval(src);
    const doc = view.state.doc;
    let n = doc.lines;
    while (n > 1 && doc.line(n).text.trim() === "") n--;
    view.focus();
    view.dispatch({ selection: { anchor: doc.line(n).to } });
    scroller.scrollTop = 0;
    const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    while (scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2) {
      const was = scroller.scrollTop;
      scroller.scrollTop += scroller.clientHeight / 2;
      await frames();
      if (scroller.scrollTop === was) break;
    }
    scroller.scrollTop = scroller.scrollHeight;
    await frames();
  }, VIEW);
  await page.waitForTimeout(300);
}

/** Saved: nothing waits to be written. */
async function settled(app, path, marker) {
  await expect.poll(() => app.file(path), { timeout: 15_000 }).toContain(marker);
  await expect(app.page.locator(".tab.dirty")).toHaveCount(0);
  // Whatever the save sets off (the index, the reading view, the panel).
  await app.page.waitForTimeout(800);
}

/** The view where it was, and the caret where it was, in view. */
async function stillThere(page, before, marker, when) {
  const now = await probe(page);
  const phone = await page.evaluate(() => matchMedia("(max-width: 760px)").matches);
  expect(now, `${when}: the tab is there`).not.toBeNull();
  // On a phone the note's row shows only while a Save waits
  // (css/phonehead.css): the scroll's offset takes its height and the text
  // stays put, which the caret's place on the screen says.
  if (!phone) expect(Math.abs(now.top - before.top), `${when}: the scroll went from ${before.top} to ${now.top}`).toBeLessThanOrEqual(2);
  expect(now.line, `${when}: the caret is on the line typed`).toContain(marker);
  expect(now.head, `${when}: the caret stayed where it was`).toBe(before.head);
  expect(Math.abs(now.caret - before.caret), `${when}: the caret went from ${before.caret} to ${now.caret} on the screen`).toBeLessThanOrEqual(2);
  expect(now.inView, `${when}: the caret is in view`).toBe(true);
  expect(now.focused, `${when}: the editor keeps the focus`).toBe(true);
}

/** Type, let it save, and look; then the file's echo from outside; then
 *  type again where the caret is. */
async function typeAndSave(app, path, save, echo = () => app.folderChanged([path]), place = caretInTheMiddle) {
  const { page } = app;
  await place(page);
  const box = await page.locator(".leaf:not([hidden]) .cm-content").boundingBox();
  await page.mouse.move(box.x + 40, page.viewportSize().height / 2);
  await page.waitForTimeout(1000);
  await page.keyboard.type(" MARCA1");
  const before = await probe(page);
  expect(before?.inView, "the caret is in view before the save").toBe(true);
  expect(before.line, "the caret is on the line typed").toContain("MARCA1");
  expect(before.top, "the scroll is in the middle of the text").toBeGreaterThan(500);
  await save("MARCA1");
  await stillThere(page, before, "MARCA1", "after the save");

  // The same text back from outside, with a new revision: git putting the
  // file back, sync bringing it down again. The next save goes over it.
  await app.writeOutside(path, await app.file(path));
  await echo();
  await page.waitForTimeout(800);
  await stillThere(page, before, "MARCA1", "after the echo from outside");

  // What is typed now lands where the caret was.
  await page.keyboard.type(" MARCA2");
  const again = await probe(page);
  expect(again.line, "typed on the same line").toContain("MARCA1 MARCA2");
  await save("MARCA1 MARCA2");
  await stillThere(page, again, "MARCA1 MARCA2", "after the second save");
}

for (const mode of ["Editar", "Fonte"]) {
  test(`${mode}: typing in a long note, the save keeps the view and the caret @layout`, async ({ app }) => {
    await app.open();
    await openFile(app, "Longa.md", NOTE_TEXT, mode);
    await typeAndSave(app, "Longa.md", (m) => settled(app, "Longa.md", m));
  });
}

/** His window on the Mac (2026-12-01); a phone or a tablet keeps its own. */
async function hisWindow(page, info) {
  if (!info.project.use.isMobile) await page.setViewportSize({ width: 1076, height: 1170 });
}

for (const mode of ["Editar", "Fonte"]) {
  test(`${mode}: typing on the last line of a long note with properties, scrolled to its end, the save keeps the view and the caret @layout`, async ({ app, page }, info) => {
    await hisWindow(page, info);
    await app.open();
    await openFile(app, "Trabalho.md", WORK_NOTE, mode);
    await expect(page.locator(".leaf:not([hidden]) .props .prop")).toHaveCount(3);
    await typeAndSave(app, "Trabalho.md", (m) => settled(app, "Trabalho.md", m), undefined, caretAtTheEnd);
    // On the last line still, the sheet at its end.
    const end = await page.evaluate((src) => {
      const { view, scroller } = eval(src);
      return { last: view.state.doc.lineAt(view.state.selection.main.head).text, gap: Math.round(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) };
    }, VIEW);
    expect(end.last, "the caret is on the note's last line").toContain("revisar esta nota");
    expect(end.gap, "the sheet is still scrolled to its end").toBeLessThanOrEqual(2);
  });
}

test("a code file: typing on its last line, scrolled to its end, the save keeps the view and the caret @layout", async ({ app, page }, info) => {
  await hisWindow(page, info);
  await app.open();
  await openFile(app, "roteiro.js", CODE_TEXT, null);
  await typeAndSave(app, "roteiro.js", (m) => settled(app, "roteiro.js", m), undefined, caretAtTheEnd);
});

test("a code file: typing, the save keeps the view and the caret @layout", async ({ app }) => {
  await app.open();
  await openFile(app, "roteiro.js", CODE_TEXT, null);
  await typeAndSave(app, "roteiro.js", (m) => settled(app, "roteiro.js", m));
});

/** The file opened alone (ADR 0114, `?loose=1`): its host watches the
 *  file and tells the window of every write, its own too
 *  (verso-service/src/loose.rs) — the harness does the same, at once. */
for (const mode of ["Editar", "Fonte"]) {
  test(`a file opened alone, ${mode}: the host's word after each write keeps the view and the caret @layout`, async ({ app, page }) => {
    const NAME = "Lista de compras.md";
    await app.open("?loose=1");
    const key = await page.evaluate(async () => (await window.__harness.invoke("loose_files", {}))[0].key);
    const told = () => app.emit("folder-changed", { key, changed: [NAME], removed: [], moved: [], listing: false, index: { indexed: 0, unchanged: 0, removed: 0, placeholders: 0, problems: [], unwatched: null, unindexed: null } });
    await expect(page.locator(".leaf:not([hidden]) .cm-content")).toBeAttached();
    await app.writeOutside(NAME, NOTE_TEXT);
    await told();
    await expect.poll(() => page.evaluate(() => document.querySelector(".leaf:not([hidden]) .editor").__cmView.state.doc.toString())).toContain("Parte 80");
    await modeOn(page, mode);
    await page.evaluate(([k, name]) => {
      const h = window.__harness.core.handlers;
      const own = h["write_note"];
      h["write_note"] = (a) => {
        const r = own(a);
        setTimeout(() => void window.__harness.emit("folder-changed", { key: k, changed: [name], removed: [], moved: [], listing: false, index: { indexed: 0, unchanged: 0, removed: 0, placeholders: 0, problems: [], unwatched: null, unindexed: null } }), 0);
        return r;
      };
    }, [key, NAME]);
    await typeAndSave(app, NAME, (m) => settled(app, NAME, m), told);
  });
}

for (const [kind, path, text, mode] of [
  ["note", "Longa.md", NOTE_TEXT, "Editar"],
  ["code file", "roteiro.js", CODE_TEXT, null],
]) {
  test(`a synced folder's live ${kind}: the room's save, brought down by sync, keeps the view and the caret @layout`, async ({ app, page }) => {
    await app.open();
    await syncedFolder(app);
    await openFile(app, path, text, mode);
    await expect.poll(async () => (await app.calls("collab_join")).length).toBeGreaterThan(0);
    // The room writes the file once the edits settle, and sync brings it
    // down: the window hears the room's save and the watcher's change.
    await typeAndSave(app, path, async (m) => {
      await expect.poll(() => page.evaluate((p) => window.__harness.rooms.text(p), path)).toContain(m);
      await page.evaluate((p) => window.__harness.rooms.save(p), path);
      await app.folderChanged([path]);
      await settled(app, path, m);
    });
    expect(await app.calls("write_note")).toHaveLength(0);
  });
}
