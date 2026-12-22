// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pausar in solo play (the maintainer's answer B2 of 2026-11-19: "pause
// also in solo") and Space as Pausar on the mode rail (ADR 0124 item 8):
//
// - in a folder of this computer with no table the one who plays has the
//   top bar's Pausar; the scene paused, the note says so (no game master
//   named) and stays after the window is opened again (this app's storage,
//   never the board's file);
// - another window of the app hears it (its storage event);
// - Space tapped on the board in Tokens mode pauses the scene in view and
//   lets it go on; a Space held to pan does not;
// - the note, at a desktop's and a phone's size, lies inside the board and
//   over none of the rail, its sub-rail, the foot's line and the top bar.

import { test, expect } from "./fixtures.mjs";
import { furnish, inside, overlap, railBoxes, shoot } from "./board-rail-kit.mjs";

const bytes = (app) => app.file("Mundo/Cena.canvas");
const pauseKey = (page) => page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("verso.board.pause:")) ?? null);

test("solo play: Pausar in the top bar, the note, kept for the next opening, never in the file", async ({ app, page }, info) => {
  await furnish(app, { solo: true });
  const before = await bytes(app);
  const pause = page.getByTestId("board-scene-bar-pause");
  await expect(pause).toBeVisible();
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await expect(pause).toHaveAttribute("aria-label", "Pausar a cena");
  await pause.click();
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  const note = page.getByTestId("board-pause-note");
  await expect(note).toHaveText("Cena pausada: Cripta");
  await expect(page.getByTestId("board-move-said")).toHaveText("A cena Cripta foi pausada.");
  await shoot(page, info, "pause-01-solo");
  // Session state: the board's file is not touched.
  expect(await bytes(app)).toBe(before);
  // Opened again (the window loaded anew, the folder's files written again): still paused.
  await furnish(app, { solo: true });
  await expect(page.getByTestId("board-pause-note")).toHaveText("Cena pausada: Cripta");
  await expect(page.getByTestId("board-scene-bar-pause")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("board-scene-bar-pause").click();
  await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
  expect(await pauseKey(page)).toBeNull();
});

test("solo play: another window's pause is heard", async ({ app, page }) => {
  await furnish(app, { solo: true });
  await page.getByTestId("board-scene-bar-pause").click();
  await expect(page.getByTestId("board-pause-note")).toBeVisible();
  const key = await pauseKey(page);
  expect(key).not.toBeNull();
  // Another window of the app lets the scene go on: this one hears its storage event.
  await page.evaluate((k) => {
    localStorage.removeItem(k);
    window.dispatchEvent(new StorageEvent("storage", { key: k, oldValue: '["cena"]', newValue: null }));
  }, key);
  await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-pause")).toHaveAttribute("aria-pressed", "false");
  await page.evaluate((k) => window.dispatchEvent(new StorageEvent("storage", { key: k, oldValue: null, newValue: '["cena"]' })), key);
  await expect(page.getByTestId("board-pause-note")).toHaveText("Cena pausada: Cripta");
});

test("Space tapped in Tokens mode pauses the scene in view and lets it go on; held to pan, it does not", async ({ app, page }) => {
  await furnish(app, { solo: true });
  const layer = page.getByTestId("board-tokens-mode");
  await layer.focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("board-pause-note")).toHaveText("Cena pausada: Cripta");
  await expect(page.getByTestId("board-scene-bar-pause")).toHaveAttribute("aria-pressed", "true");
  await layer.focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
  await expect(page.getByTestId("board-move-said")).toHaveText("A cena Cripta continua.");
  // Held while the map is dragged: a pan, no pause.
  const view = await app.view();
  const at = await app.toPage(12 * 70, 10 * 70);
  await layer.focus();
  await page.keyboard.down("Space");
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 120, at.y - 60, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await app.settledView(view);
  await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
  // In Medir (an editor's own Space) it pauses nothing.
  await page.keyboard.press("m");
  await expect(page.getByTestId("board-rail-measure")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".board-ruler").focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
});

test("@layout the pause's note at this size: inside the board, over nothing of the rail's", async ({ app, page }, info) => {
  await furnish(app, { solo: true });
  // On a phone the bar's Pausar may sit behind ⋯; the board's own sheet has it too.
  const pause = page.getByTestId("board-scene-bar-pause");
  if (await pause.isVisible()) await pause.click();
  else {
    await page.getByTestId("board-scene-bar-more").click();
    await page.getByTestId("board-scene-bar-more-menu").getByTestId("board-scene-bar-pause").click();
  }
  await expect(page.getByTestId("board-pause-note")).toBeVisible();
  const canvas = await page.locator(".board-canvas").boundingBox();
  const b = await railBoxes(page);
  expect(inside(b.pause, canvas), "the note inside the board").toBe(true);
  for (const k of ["rail", "sub", "foot", "bar"]) expect(overlap(b.pause, b[k]), `the note over the ${k}`).toBe(false);
  const islands = async () => {
    const out = [];
    for (const isl of await page.locator(".excalidraw .Island, .excalidraw .App-toolbar").all()) if (await isl.isVisible()) out.push(await isl.boundingBox());
    return out;
  };
  for (const ib of await islands()) expect(overlap(b.pause, ib), "the note over Excalidraw's tools").toBe(false);
  await shoot(page, info, "pause-02-layout");
  // In Desenho, Excalidraw's own toolbar is back: the note stays clear of it.
  await page.getByTestId("board-rail-draw").click();
  await expect(page.getByTestId("board-rail-draw")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(300);
  const note = await page.getByTestId("board-pause-note").boundingBox();
  expect(inside(note, canvas)).toBe(true);
  for (const ib of await islands()) expect(overlap(note, ib), "the note over Excalidraw's tools in Desenho").toBe(false);
  expect(overlap(note, (await railBoxes(page)).rail)).toBe(false);
  await shoot(page, info, "pause-03-draw");
});

// A table's player (QA of 2026-11-20, F10): the game master's pause, said
// on her board, lay over the foot's line of what to do now. The note now
// stands at the board's top (answer B2's move): it is over none of the
// rail's parts, at every size.
test("@layout a player's pause note, from the game master, over nothing of the rail's", async ({ app, page }, info) => {
  await furnish(app, { seat: "player" });
  // A finger's window shows the foot's line once the first help is closed.
  const help = page.locator(".board-rail-help");
  await expect.poll(async () => (await help.isVisible()) || (await page.locator(".board-edit-foot").first().isVisible())).toBe(true);
  if (await help.isVisible()) await help.getByRole("button").click();
  await expect(page.locator(".board-edit-foot").first()).toBeVisible();
  await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["cena"]));
  const note = page.getByTestId("board-pause-note");
  await expect(note).toBeVisible();
  await expect(note).toContainText("Cripta");
  const canvas = await page.locator(".board-canvas").boundingBox();
  const b = await railBoxes(page);
  expect(b.foot, "the foot's line is shown").not.toBeNull();
  expect(inside(b.pause, canvas), "the note inside the board").toBe(true);
  for (const k of ["rail", "sub", "foot", "bar"]) expect(overlap(b.pause, b[k]), `the note over the ${k}`).toBe(false);
  await shoot(page, info, "pause-04-player");
});
