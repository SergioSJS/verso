// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sound per scene (ADR 0124 item 11, step R9), as lesson 20's "Som"
// teaches it, in a folder of this computer (solo play: the window's own
// state, nothing sent), on the board's mode rail:
//
// - Som's sub-rail holds *Som da cena*; its pop-out chooses the scene's
//   file (written in `verso.scene.sound`), Tocar plays it on the window's
//   ambience element, Parar stops it; the person's own *Meu volume do
//   ambiente* is there too;
// - a click on the map puts a sound source (the file asked once), written
//   in `verso.scene.sounds`, drawn on the canvas, its balloon beside it;
//   the window hears it from the view's middle: a looping element at its
//   gain;
// - the pop-out and the balloon lie inside the screen, off the rail, their
//   pixels painted.
//
// Desktop and 390 × 844, light and dark. Audio is not heard in a test: the
// elements and their state are. What a player is served is the server's
// canary (`crates/verso-server/src/tests_table_ambience.rs`) and
// `e2e-server/board-sound.spec.mjs`.

import { test, expect } from "./fixtures.mjs";
import { furnish, inside, overlap } from "./board-rail-kit.mjs";

/** A WAV of `seconds` of silence. */
function wav(seconds = 20) {
  const rate = 4000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVE", 8);
  b.write("fmt ", 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b.toString("base64");
}

/** How many pixels of each box differ clearly from its own corner. */
async function inkIn(page, boxes) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, boxes }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return boxes.map((b) => {
        const x = Math.round((b.x + 4) * k);
        const y = Math.round((b.y + 4) * k);
        const w = Math.max(1, Math.round((b.width - 8) * k));
        const h = Math.max(1, Math.round((b.height - 8) * k));
        if (x < 0 || y < 0 || x + w > c.width || y + h > c.height) return -1;
        const d = g.getImageData(x, y, w, h).data;
        const [r0, g0, b0] = [d[0], d[1], d[2]];
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 90) n++;
        return n;
      });
    },
    { png, boxes },
  );
}

async function stubPlay(page) {
  await page.addInitScript(() => {
    window.__plays = [];
    HTMLMediaElement.prototype.play = function () {
      window.__plays.push(this.getAttribute("src"));
      this.dispatchEvent(new Event("playing"));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {};
  });
}

async function openBoard(app, page) {
  app.expectFault(/request failed: \/__vault\/Sons\//);
  await stubPlay(page);
  await furnish(app, { solo: true });
  await page.evaluate((b64) => {
    for (const name of ["vento", "rio"]) window.__harness.core.handlers.create_file({ path: `Sons/${name}.wav`, base64: b64 });
  }, wav());
  await app.folderChanged(["Sons/vento.wav", "Sons/rio.wav"], true);
}

/** A rail mode, behind the phone's ⋯ when it holds it. */
async function mode(page, id) {
  const b = page.getByTestId(`board-rail-${id}`);
  if ((await b.count()) === 0 || !(await b.isVisible())) await page.getByTestId("board-rail-more").click();
  await page.getByTestId(`board-rail-${id}`).click();
}

/** The pick dialog's file `name` (its whole label: Verso's own sounds, listed
 *  first, have names of their own, "Vento (rajada 1)", "Rio / água corrente"). */
const pick = (page, name) => page.locator(".table-sound-pick-item", { hasText: new RegExp(`^${name}$`) }).click();

const scene = async (app) => JSON.parse(await app.file("Mundo/Cena.canvas")).nodes.find((n) => n.id === "cena").verso.scene;
const box = (l) => l.boundingBox();

for (const size of [null, { width: 390, height: 844 }])
  for (const theme of ["light", "dark"])
    test.describe(`${size ? "on a phone" : "on a desktop"}, ${theme}`, () => {
      if (size) test.use({ viewport: size, hasTouch: true });
      const phone = size !== null;

      test("Som: the scene's sound chosen and played, a source put and heard, painted inside the screen", async ({ app, page }) => {
        await page.emulateMedia({ colorScheme: theme });
        const screen = page.viewportSize();
        await openBoard(app, page);
        await mode(page, "sound");
        await expect(page.getByTestId("board-sounds")).toBeVisible();
        const head = page.getByTestId("board-sound-scene");
        await expect(head).toBeVisible();
        const hb = await box(head);
        expect(inside(hb, { x: 0, y: 0, ...screen }), "Som da cena inside the screen").toBe(true);
        (await inkIn(page, [hb])).forEach((n) => expect(n, "Som da cena's icon painted").toBeGreaterThan(12));

        // The scene's sound: its file chosen, written in the scene's record.
        await head.click();
        const pop = page.getByTestId("board-sound-scene-pop");
        await expect(pop).toBeVisible();
        await page.getByTestId("board-sound-file").click();
        await pick(page, "vento");
        await expect.poll(async () => (await scene(app)).sound?.src).toBe("Sons/vento.wav");
        // The pop-out stays after the choice, Tocar next for the keys (UX 9
        // of the real-app test of 2026-11-21).
        await expect(pop).toBeVisible();
        await expect(page.getByTestId("board-sound-play")).toBeFocused();
        // Tocar: the window's ambience element plays it (solo: this window's own).
        await page.getByTestId("board-sound-play").click();
        await expect.poll(() => page.evaluate(() => document.querySelector("audio.table-ambience-audio")?.dataset.path ?? null)).toBe("Sons/vento.wav");
        await expect(page.getByTestId("board-sound-play")).toHaveAttribute("aria-pressed", "true");
        // The pop-out inside the screen, off the rail, painted.
        const pb = await box(pop);
        expect(inside(pb, { x: 0, y: 0, ...screen }), "the pop-out inside the screen").toBe(true);
        const rail = await box(page.getByTestId("board-rail"));
        expect(overlap(pb, rail), "the pop-out over the rail").toBe(false);
        (await inkIn(page, [pb])).forEach((n) => expect(n, "the pop-out painted").toBeGreaterThan(40));
        // The person's own volume, kept on this device.
        await page.getByTestId("board-sound-mine").fill("35");
        await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("verso:table-sound") ?? "{}").ambience)).toBe(35);
        // Parar.
        await page.getByTestId("board-sound-play").click();
        await expect.poll(() => page.evaluate(() => document.querySelector("audio.table-ambience-audio")?.dataset.path ?? "")).toBe("");
        // One of Verso's own sounds (2026-11-21): an effect, which plays once,
        // fetched from the window's own files; then back to the folder's file.
        await page.getByTestId("board-sound-file").click();
        await page.locator(".table-sound-pick-item", { hasText: /^(Porta abrindo \(1\)|Door opening \(1\))$/ }).click();
        await expect.poll(async () => (await scene(app)).sound?.src).toBe("verso:sound/porta-abre-1");
        expect((await scene(app)).sound?.loop).toBe(false);
        if (!(await pop.isVisible())) await head.click();
        await expect(page.getByTestId("board-sound-loop")).not.toBeChecked();
        await page.getByTestId("board-sound-play").click();
        await expect.poll(() => page.evaluate(() => document.querySelector("audio.table-ambience-audio")?.dataset.path ?? null)).toBe("verso:sound/porta-abre-1");
        await page.getByTestId("board-sound-play").click();
        await page.getByTestId("board-sound-file").click();
        await pick(page, "vento");
        await expect.poll(async () => (await scene(app)).sound?.src).toBe("Sons/vento.wav");
        await page.keyboard.press("Escape");

        // A source put at the view's middle: the file asked once.
        const mid = await page.evaluate(() => {
          const r = document.querySelector(".board-canvas").getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        if (phone) await page.touchscreen.tap(mid.x, mid.y);
        else await page.mouse.click(mid.x, mid.y);
        await pick(page, "rio");
        await expect.poll(async () => (await scene(app)).sounds?.length ?? 0).toBe(1);
        const src = (await scene(app)).sounds[0];
        expect(src.src).toBe("Sons/rio.wav");
        expect(src.radius).toBeGreaterThan(0);
        await expect(page.getByTestId("board-sound-picked")).toBeVisible();
        await expect.poll(() => page.locator('[data-testid="board-scene-grid"]').getAttribute("data-sounds")).toBe("1");
        // Heard from the view's middle: a looping element, loud.
        await expect.poll(() => page.evaluate(() => Number(document.querySelector('audio.table-ambience-loop[data-path="Sons/rio.wav"]')?.dataset.gain ?? 0))).toBeGreaterThan(0.5);
        const bb = await box(page.getByTestId("board-sound-picked"));
        expect(inside(bb, { x: 0, y: 0, ...screen }), "the balloon inside the screen").toBe(true);
        (await inkIn(page, [bb])).forEach((n) => expect(n, "the balloon painted").toBeGreaterThan(40));
        // Removed: no source, nothing heard.
        await page.getByTestId("board-sound-remove").click();
        await expect.poll(async () => (await scene(app)).sounds).toBeUndefined();
        await expect.poll(() => page.evaluate(() => document.querySelectorAll("audio.table-ambience-loop").length)).toBe(0);
      });
    });

// "Nada tocando" stood in the Música tab while the scene's sound was heard
// (the VTT review of 2026-12-22): the tab names it, and says it paused no
// longer once it stops.
test("the Música tab says the scene's sound that is heard, not \"Nada tocando\"", async ({ app, page }) => {
  await openBoard(app, page);
  const tab = async () => {
    await page.evaluate(() => document.body.classList.remove("no-right"));
    await page.locator("#right-tabs").getByRole("tab", { name: /^Música/ }).click();
  };
  await tab();
  const now = page.locator(".music-now");
  await expect(now.locator(".music-empty")).toContainText("Nada tocando");
  await mode(page, "sound");
  await page.getByTestId("board-sound-scene").click();
  await page.getByTestId("board-sound-file").click();
  await pick(page, "vento");
  await page.getByTestId("board-sound-play").click();
  await expect(now.locator(".music-scene")).toHaveText("Som da cena: vento");
  await expect(now.locator(".music-empty")).toBeHidden();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-music-${test.info().project.name}.png` });
  await page.getByTestId("board-sound-play").click();
  await expect(now.locator(".music-scene")).toBeHidden();
  await expect(now.locator(".music-empty")).toBeVisible();
});

// The list to choose from (2026-12-22): more than fifty sounds, chosen by
// name alone, were first heard with the whole table. Each has a button that
// plays it in this window only, and a field finds one by its name.
for (const phone of [false, true])
  test.describe(`the list of sounds, ${phone ? "on a phone" : "on a desktop"}`, () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("a sound is heard here alone before it is chosen, and found by its name", async ({ app, page }) => {
      await openBoard(app, page);
      await page.evaluate(() => {
        window.__quiet = 0;
        HTMLMediaElement.prototype.pause = function () {
          window.__quiet++;
        };
      });
      await mode(page, "sound");
      await page.getByTestId("board-sound-scene").click();
      await page.getByTestId("board-sound-file").click();
      const list = page.locator(".table-sound-pick");
      const rows = list.locator(".table-sound-pick-row:visible");
      const all = await rows.count();
      expect(all).toBeGreaterThan(20);
      const said = list.locator(".table-sound-pick-said");
      await expect(said).toHaveText("O botão ao lado do nome toca só para você.");

      // Found without its accents; a group with none of it goes.
      const find = list.getByLabel("Buscar som");
      const tall = (await list.boundingBox()).height;
      await find.fill("FLORESTA");
      await expect(rows).toHaveCount(2);
      expect((await list.boundingBox()).height, "the box keeps its height").toBe(tall);
      await expect(list.locator(".table-sound-pick-group:visible")).toHaveCount(1);
      await find.fill("agua corrente");
      await expect(rows).toHaveCount(1);
      await find.fill("xyz");
      await expect(rows).toHaveCount(0);
      await expect(said).toHaveText("Nenhum som com esse nome.");
      await find.fill("floresta");

      // Heard here: one at a time, its button stops it, the list stays open.
      const plays = () => page.evaluate(() => window.__plays);
      const before = (await plays()).length;
      const first = rows.nth(0).locator(".table-sound-pick-hear");
      const second = rows.nth(1).locator(".table-sound-pick-hear");
      if (phone) {
        const b = await first.boundingBox();
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
      }
      await first.click();
      await expect(first).toHaveAccessibleName(/^Parar: Floresta/);
      await second.click();
      await expect(first).toHaveAccessibleName(/^Ouvir só aqui: Floresta/);
      await expect(second).toHaveAccessibleName(/^Parar: Floresta/);
      expect((await plays()).length).toBe(before + 2);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-sound-pick-${phone ? "phone" : "desk"}-${test.info().project.name}.png` });
      const quiet = await page.evaluate(() => window.__quiet);
      await second.click();
      await expect(second).toHaveAccessibleName(/^Ouvir só aqui: Floresta/);
      expect(await page.evaluate(() => window.__quiet)).toBeGreaterThan(quiet);
      // Nothing of it is the scene's.
      expect((await scene(app)).sound).toBeUndefined();

      // The keys: the arrows walk the names, left is the row's hearing button,
      // a letter begins the search.
      if (!phone) {
        await find.fill("floresta");
        await find.press("ArrowDown");
        await expect(rows.nth(0).locator(".table-sound-pick-item")).toBeFocused();
        await page.keyboard.press("ArrowLeft");
        await expect(first).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(second).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await expect(rows.nth(1).locator(".table-sound-pick-item")).toBeFocused();
        await find.fill("");
        await list.locator(".table-sound-pick-item").first().focus();
        await page.keyboard.type("chuva");
        await expect(find).toHaveValue("chuva");
        await expect(rows).not.toHaveCount(all);
        await find.fill("floresta");
      }

      // Chosen while it plays here: it stops, and the scene has it.
      await first.click();
      const then = await page.evaluate(() => window.__quiet);
      await rows.nth(0).locator(".table-sound-pick-item").click();
      await expect(list).toHaveCount(0);
      expect(await page.evaluate(() => window.__quiet)).toBeGreaterThan(then);
      await expect.poll(async () => (await scene(app)).sound).toBeTruthy();
    });
  });
