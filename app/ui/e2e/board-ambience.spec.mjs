// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Animated maps (ADR 0121 items 9 and 11), as lesson 27's "Animated maps"
// teaches them, against the harness: a scene whose map is a video draws the
// video alone, muted and looping, still under "reduce motion"; the game
// master gives a scene rain in its dialog, written in the scene's record as
// the core serves it, drawn on one canvas over the map that moves — and
// stops, a still tint left, under "reduce motion"; a frame's cost measured
// at 1,500 pixels. Also at a phone's size (390 × 844).

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Caverna", x: 0, y: 0, width: 1500, height: 1000, verso: { scene: { version: 1, map: "video", grid: GRID } } };
const VIDEO = { id: "video", type: "file", file: "Caverna.mp4", x: 0, y: 0, width: 1500, height: 1000 };
const BOARD = { nodes: [SCENE, VIDEO], edges: [] };

/** A board in Obsidian's own layout (a board in another is kept out of its room until saved). */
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

async function openBoard(app) {
  await app.open("");
  // A short video the browser makes itself (a canvas recorded), so the card
  // has something real to play; an engine that records nothing leaves the
  // card's own bytes, which are enough for the element's attributes.
  await app.page.evaluate(async (p) => {
    let bytes = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
    try {
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 200;
      const g = c.getContext("2d");
      const rec = new MediaRecorder(c.captureStream(10));
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.start();
      for (let i = 0; i < 10; i++) {
        g.fillStyle = `rgb(${20 * i},80,120)`;
        g.fillRect(0, 0, 320, 200);
        await new Promise((r) => setTimeout(r, 60));
      }
      await new Promise((r) => {
        rec.onstop = r;
        rec.stop();
      });
      const blob = new Blob(parts);
      if (blob.size > 0) bytes = new Uint8Array(await blob.arrayBuffer());
    } catch {
      // No recorder here: the stand-in bytes above.
    }
    window.__harness.core.put(p, bytes);
  }, "Caverna.mp4");
  await app.writeOutside("Cena.canvas", layout(BOARD));
  await app.folderChanged(["Cena.canvas", "Caverna.mp4"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

const fileOf = async (app) => JSON.parse(await app.file("Cena.canvas"));
const bySave = async (check) => expect.poll(check, { timeout: 8000 }).toBeTruthy();

async function sceneDialog(page) {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  const dialog = page.getByTestId("board-scene-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a video map is drawn as the video alone, muted and looping, still under reduce motion", async ({ app, page }) => {
      await openBoard(app);
      const card = page.getByTestId("board-video-map");
      await expect(card).toBeVisible();
      const video = card.locator("video");
      await expect(video).toHaveAttribute("loop", "");
      await expect(video).toHaveAttribute("playsinline", "");
      expect(await video.evaluate((v) => v.muted)).toBe(true);
      // No head nor title: drawn bare, as a picture is.
      await expect(page.locator(".board-card-bare .board-card-video")).toHaveCount(1);
      // The window behind another app (real-app retest 2026-11-22, the Mac's
      // video maps gone while Calendar had focus): the frame shown is kept on a
      // canvas under the video, drawn again as the window loses the focus.
      const still = card.locator("canvas.board-video-still");
      await expect(still).toHaveCount(1);
      const framed = await video.evaluate(
        (v) =>
          new Promise((done) => {
            if (v.readyState >= 2) return done(true);
            v.addEventListener("loadeddata", () => done(true), { once: true });
            setTimeout(() => done(false), 4000);
          }),
      );
      // An engine that recorded nothing has no frame to keep (the stand-in bytes).
      if (framed) {
        await still.evaluate((c) => void (c.width = 0));
        await page.evaluate(() => window.dispatchEvent(new Event("blur")));
        await expect.poll(() => still.evaluate((c) => c.width)).toBeGreaterThan(0);
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect.poll(() => video.evaluate((v) => v.paused)).toBe(true);
      await page.emulateMedia({ reducedMotion: "no-preference" });
    });

    test("rain set in the scene's dialog is written, drawn and stilled under reduce motion", async ({ app, page }) => {
      await openBoard(app);
      await sceneDialog(page);
      const kind = page.getByTestId("board-scene-weather-kind");
      await expect(kind).toHaveAccessibleName(/Efeito/);
      await expect(page.getByTestId("board-scene-weather-strength")).toBeDisabled();
      await kind.selectOption("rain");
      await page.getByTestId("board-scene-weather-strength").selectOption("strong");
      await page.getByTestId("board-scene-apply").click();
      await bySave(async () => {
        const s = (await fileOf(app)).nodes.find((n) => n.id === "cena");
        return s?.verso?.scene?.weather?.kind === "rain" && s.verso.scene.weather.strength === "strong";
      });
      const sky = page.getByTestId("board-scene-weather");
      await expect(sky).toBeVisible();
      await expect(sky).toHaveAttribute("data-moving", "1");
      await expect(page.getByTestId("board-scene-weather-said")).toHaveText("Clima de “Caverna”: chuva, forte.");
      // A frame's cost, the scene laid out 1,500 pixels wide.
      await expect.poll(() => sky.getAttribute("data-draw-ms"), { timeout: 5000 }).not.toBeNull();
      const ms = Number(await sky.getAttribute("data-draw-ms"));
      console.log(`MEASURE weather (rain, strong) a frame in the browser: ${ms} ms`);
      expect(ms).toBeLessThan(4);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(sky).toHaveAttribute("data-moving", "0");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await expect(sky).toHaveAttribute("data-moving", "1");
      // Taken off: none, the key gone and the canvas with it.
      await sceneDialog(page);
      await page.getByTestId("board-scene-weather-kind").selectOption("none");
      await page.getByTestId("board-scene-apply").click();
      await bySave(async () => !("weather" in ((await fileOf(app)).nodes.find((n) => n.id === "cena")?.verso?.scene ?? { weather: 1 })));
      await expect(sky).toHaveCount(0);
    });

    // UX 4 of the real-app test of 2026-11-21: the weather was four steps
    // deep in the scene's settings; the scene chip's "Clima ›" holds it.
    test("the scene chip's Clima › sets the weather in two clicks, the scene's own checked", async ({ app, page }) => {
      await openBoard(app);
      await page.getByTestId("board-scene-bar-scene").click();
      await page.getByTestId("board-scene-bar-weather").click();
      await expect(page.getByTestId("board-scene-bar-weather-none")).toHaveAttribute("aria-checked", "true");
      await page.getByTestId("board-scene-bar-weather-snow-medium").click();
      await bySave(async () => {
        const s = (await fileOf(app)).nodes.find((n) => n.id === "cena");
        return s?.verso?.scene?.weather?.kind === "snow" && s.verso.scene.weather.strength === "medium";
      });
      await page.getByTestId("board-scene-bar-scene").click();
      await page.getByTestId("board-scene-bar-weather").click();
      await expect(page.getByTestId("board-scene-bar-weather-snow-medium")).toHaveAttribute("aria-checked", "true");
      await page.getByTestId("board-scene-bar-scene-sub-back").click();
      await expect(page.getByTestId("board-scene-bar-weather")).toBeVisible();
      // Back from the submenu the focus is on Clima ›, so the keys stay in
      // the menu (I5 of 2026-11-22): ArrowLeft from the submenu likewise,
      // and Esc then closes the menu, not the board's selection.
      await expect(page.getByTestId("board-scene-bar-weather")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("board-scene-bar-scene-sub-back")).toBeVisible();
      await page.keyboard.press("ArrowLeft");
      await expect(page.getByTestId("board-scene-bar-weather")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-scene-bar-scene-menu")).toBeHidden();
      await expect(page.getByTestId("board-scene-bar-scene")).toBeFocused();
    });
  });
}

// The weather's frame rate is this device's (ADR 0121 item 11, DECIDED
// 2026-11-21): Settings › Board, 30 by default, applied to the board
// already open; never written into the board's file.
test("the weather's frame rate is set in Settings › Board, 30 by default, and never in the file", async ({ app, page }) => {
  await openBoard(app);
  await sceneDialog(page);
  await page.getByTestId("board-scene-weather-kind").selectOption("snow");
  await page.getByTestId("board-scene-apply").click();
  const sky = page.getByTestId("board-scene-weather");
  await expect(sky).toHaveAttribute("data-fps", "30");
  await page.locator('.ribbon-item[data-id="settings"]').click();
  await page.locator(".settings-nav-item", { hasText: "Board" }).click();
  const pick = page.locator(".settings-body").getByRole("combobox", { name: /Quadros por segundo do clima/ });
  await expect(pick).toHaveValue("30");
  await pick.selectOption("12");
  await page.keyboard.press("Escape");
  await expect(sky).toHaveAttribute("data-fps", "12");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("verso.settings") ?? "{}").boardWeatherFps);
  expect(saved).toBe(12);
  expect(await app.file("Cena.canvas")).not.toContain("fps");
});
