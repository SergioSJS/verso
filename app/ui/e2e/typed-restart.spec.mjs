// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The server restarts while somebody writes (the review of 2026-12-22): it
// makes the note's room again from the file, and what was typed meanwhile
// goes over it — once, however many places of the window hold the note, and
// from a card on a board or an embed as from a tab.

import { test, expect, modeOn } from "./fixtures.mjs";

const NOTE = "Ficha da Ana.md";
const TEXT = "# Ficha da Ana\n\num\n";
const PARENT = "Sessão.md";

async function onServer(app, page) {
  await app.open("?vault=empty");
  await page.evaluate(() => {
    const r = window.__harness.rooms;
    r.up = true;
    r.asServer = true;
  });
  await app.writeOutside(NOTE, TEXT);
  await app.writeOutside(PARENT, `# Sessão\n\n![[Ficha da Ana]]\n`);
  await app.folderChanged([NOTE, PARENT], true);
}

const down = async (app, page) => {
  await page.evaluate(() => (window.__harness.rooms.up = false));
  await app.emit("server-gone", { url: "http://casa", what: "connection", address: null, reason: null });
};
/** The server is back, its rooms made anew from the files. */
const restarted = async (app, page) => {
  await page.evaluate((n) => {
    window.__harness.rooms.forget(n);
    window.__harness.rooms.up = true;
  }, NOTE);
  await app.emit("server-back", { url: "http://casa" });
};
const inRoom = (page) => page.evaluate((n) => window.__harness.rooms.text(n), NOTE);
const times = (text, words) => text.split(words).length - 1;

/** The note's card, open for writing, in the reading view of the session's note. */
async function openCard(app, page) {
  await app.quickOpen("Sessão");
  const embed = page.locator(".preview:visible .embed-note");
  await expect(embed.locator(".embed-note-body")).toContainText("um");
  await embed.locator(".embed-edit").click();
  const text = embed.locator(".card-editor .cm-content");
  await expect(text).toContainText("um");
  await text.click();
  await app.key("Mod+End");
  return text;
}

test("typed in a note's card while the server restarts: it is in the card and in the note, and typing goes on", async ({ app, page }) => {
  app.expected.push(/unavailable/);
  await onServer(app, page);
  const text = await openCard(app, page);
  await page.keyboard.type("dois");
  await expect.poll(() => inRoom(page)).toContain("dois");
  await page.evaluate((n) => window.__harness.rooms.save(n), NOTE);
  await down(app, page);
  await page.keyboard.type(" perdeu a tocha");
  await restarted(app, page);
  await expect.poll(() => inRoom(page)).toBe(`${TEXT}dois perdeu a tocha`);
  await expect(text).toContainText("dois perdeu a tocha");
  await expect(page.locator("#status")).toContainText("foi posto de volta");
  await page.keyboard.type(" e o elmo");
  await expect.poll(() => inRoom(page)).toBe(`${TEXT}dois perdeu a tocha e o elmo`);
  // Beside the note, no copy: nothing was in question.
  expect(await app.calls("create_note")).toHaveLength(0);
  expect(await app.calls("write_note")).toHaveLength(0);
});

test("the note open in a tab and in a card: what was typed goes back once", async ({ app, page }) => {
  app.expected.push(/unavailable/);
  await onServer(app, page);
  await app.quickOpen("Ficha da Ana");
  await modeOn(page, "Editar");
  await expect(page.locator(".cm-content:visible")).toContainText("um");
  await app.key("Mod+t");
  const text = await openCard(app, page);
  await down(app, page);
  await page.keyboard.type("perdeu a tocha");
  await restarted(app, page);
  await expect.poll(() => inRoom(page)).toContain("perdeu a tocha");
  await page.waitForTimeout(500);
  expect(await inRoom(page)).toBe(`${TEXT}perdeu a tocha`);
  expect(times(await text.innerText(), "perdeu a tocha")).toBe(1);
  await page.keyboard.type(" e o elmo");
  await expect.poll(() => inRoom(page)).toBe(`${TEXT}perdeu a tocha e o elmo`);
});

test("the note open in two panes: what was typed goes back once", async ({ app, page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "a split view needs a desktop's width");
  app.expected.push(/unavailable/);
  await onServer(app, page);
  await app.quickOpen("Ficha da Ana");
  await modeOn(page, "Editar");
  await app.command("Dividir à direita");
  await expect(page.locator(".pane")).toHaveCount(2);
  await app.quickOpen("Ficha da Ana");
  await page.locator(".pane").nth(1).locator(".note-head .modes button", { hasText: "Editar" }).first().click();
  const texts = page.locator(".cm-content:visible");
  await expect(texts).toHaveCount(2);
  await texts.nth(1).click();
  await app.key("Mod+End");
  await down(app, page);
  await page.keyboard.type("perdeu a tocha");
  await expect(texts.nth(0)).toContainText("perdeu a tocha");
  await restarted(app, page);
  await expect.poll(() => inRoom(page)).toContain("perdeu a tocha");
  await page.waitForTimeout(500);
  expect(await inRoom(page)).toBe(`${TEXT}perdeu a tocha`);
  for (const i of [0, 1]) expect(times(await texts.nth(i).innerText(), "perdeu a tocha")).toBe(1);
});

test("a player, who may make no copy, the sheet changed by another meanwhile: her words over the new text, once", async ({ app, page }) => {
  app.expected.push(/unavailable/, /refused/);
  await onServer(app, page);
  await page.evaluate(() => {
    window.__harness.core.handlers.create_note = () => {
      throw { kind: "refused", message: "not allowed" };
    };
  });
  await app.quickOpen("Ficha da Ana");
  await modeOn(page, "Editar");
  await expect(page.locator(".cm-content:visible")).toContainText("um");
  await app.key("Mod+t");
  await openCard(app, page);
  await down(app, page);
  await page.keyboard.type("perdeu a tocha");
  // The link down for a while: the update gave up on its way.
  await page.waitForTimeout(300);
  await app.writeOutside(NOTE, TEXT.replace("um", "zero\num"));
  await restarted(app, page);
  await expect.poll(() => inRoom(page)).toContain("perdeu a tocha");
  await page.waitForTimeout(500);
  expect(await inRoom(page)).toBe(`${TEXT.replace("um", "zero\num")}perdeu a tocha`);
});

const TWO = "# Sessão 1\n\nMestre:\n\nBia:\n";
/** The note of two people open in a tab, the caret at the end of `line`. */
async function twoWriting(app, page, line) {
  await onServer(app, page);
  await app.writeOutside(NOTE, TWO);
  await app.folderChanged([NOTE], true);
  await app.quickOpen("Ficha da Ana");
  await modeOn(page, "Editar");
  const text = page.locator(".cm-content:visible");
  await expect(text).toContainText("Mestre:");
  await text.click();
  await app.key("Mod+Home");
  for (let i = 0; i < line; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  return text;
}

test("two people writing, each at a place of their own: both texts in the note, no copy, the caret where it was", async ({ app, page }) => {
  app.expected.push(/unavailable/);
  await twoWriting(app, page, 2);
  await page.keyboard.type(" m1");
  await expect.poll(() => inRoom(page)).toContain("Mestre: m1");
  await page.evaluate((n) => window.__harness.rooms.save(n), NOTE);
  await down(app, page);
  await page.keyboard.type(" m2 m3");
  // The room's last words, written as the server stopped: the start of what
  // is typed here, and the other's, above and below.
  await app.writeOutside(NOTE, "# Sessão 1, no porto\n\nMestre: m1 m2\n\nBia: b1 b2\n");
  await restarted(app, page);
  await expect.poll(() => inRoom(page)).toBe("# Sessão 1, no porto\n\nMestre: m1 m2 m3\n\nBia: b1 b2\n");
  await expect(page.locator("#status")).toContainText("foi posto de volta");
  await page.keyboard.type(" m4");
  await expect.poll(() => inRoom(page)).toBe("# Sessão 1, no porto\n\nMestre: m1 m2 m3 m4\n\nBia: b1 b2\n");
  expect(await app.calls("create_note")).toHaveLength(0);
});

test("both changed the same words: mine in a copy beside the note, and the typing goes on where it was", async ({ app, page }) => {
  app.expected.push(/unavailable/);
  await twoWriting(app, page, 2);
  await down(app, page);
  for (let i = 0; i < 7; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type("Narrador:");
  await app.writeOutside(NOTE, TWO.replace("Mestre:", "Jogador:"));
  await restarted(app, page);
  await expect.poll(async () => (await app.calls("create_note")).length).toBe(1);
  await expect(page.locator("#status")).toContainText("ao lado do arquivo");
  await expect.poll(() => inRoom(page)).toBe(TWO.replace("Mestre:", "Jogador:"));
  await page.keyboard.type(" oi");
  await expect.poll(() => inRoom(page)).toContain(" oi");
  expect((await inRoom(page)).startsWith("# Sessão 1\n\n")).toBe(true);
});

test("a text file, two in it: as a note", async ({ app, page }) => {
  app.expected.push(/unavailable/);
  await onServer(app, page);
  const FILE = "lista.txt";
  await app.writeOutside(FILE, "corda\n\ntocha\n");
  await app.folderChanged([FILE], true);
  await page.locator('#notes li[data-path="lista.txt"]').click();
  const text = page.locator(".cm-content:visible");
  await expect(text).toContainText("corda");
  await text.click();
  await app.key("Mod+End");
  await down(app, page);
  await page.keyboard.type("elmo");
  await app.writeOutside(FILE, "corda de seda\n\ntocha\n");
  await page.evaluate((n) => { window.__harness.rooms.forget(n); window.__harness.rooms.up = true; }, FILE);
  await app.emit("server-back", { url: "http://casa" });
  await expect.poll(() => page.evaluate((n) => window.__harness.rooms.text(n), FILE)).toBe("corda de seda\n\ntocha\nelmo");
  await page.keyboard.type(" novo");
  await expect.poll(() => page.evaluate((n) => window.__harness.rooms.text(n), FILE)).toBe("corda de seda\n\ntocha\nelmo novo");
  expect(await app.calls("create_file")).toHaveLength(0);
});
