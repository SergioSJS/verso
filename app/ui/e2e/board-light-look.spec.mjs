// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How dynamic lighting looks (ADR 0121 item 11, the maintainer's B–E of
// 2026-11-20), for who runs the scene, by its painted pixels on the light's
// own canvas (`board-scene-light`, `useLightGlow.ts`), desktop and
// 390 × 844, light and dark themes:
//
// - B: the darkness over the map differs measurably between Dia (none),
//   Penumbra (a little) and Escuro (more) — his translucent;
// - C: a lamp's glow lifts the darkness, strongest at the lamp, warm in its
//   colour, and stops at a wall that stops light (darkness whole behind it);
// - D: a new torch flickers — its pixels change over time — and stops under
//   `prefers-reduced-motion`;
// - E: the scene chip's Dia / Penumbra / Escuro (one checked choice) change the level
//   (and it eases in rather than jumping).
//
// The cost of a frame with 30 lights is read from the canvas (`data-light-
// ms`) at 1440 × 900 and 390 × 844, and printed for the ADR. The player's
// side (her served glow, nothing of a light): e2e-server/board-lighting.

import fs from "node:fs";
import { test, expect } from "./fixtures.mjs";

/** The board as Obsidian lays a canvas out (another layout asks to be
 *  rewritten before a save). */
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

const PATH = "Mundo/Luz.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
// A mid grey map, so the darkness and the glow read on any theme.
const GREY = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAEUlEQVR4nGPoIBEwjGqghQYAOqzMAUEHmOUAAAAASUVORK5CYII=";
// A lamp at (250, 200): bright 10 ft (100 units), dim 20 ft (200); a wall
// that stops light across x = 400.
const LAMP = { id: "lt-lamp", x: 250, y: 200, bright: 10, dim: 20, color: "#ff9a3c", flicker: true };
const WALLS = { version: 1, segments: [{ id: "w1", line: [400, 0, 400, 400] }] };
const scene = (lights) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", walls: WALLS, lights } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/cinza.png", x: 0, y: 0, width: 800, height: 400 };

/** Where the shots for the maintainer go: the e2e results' mount when run
 *  by scripts/check-e2e.sh, else nowhere. */
const SHOTS = fs.existsSync("/out/e2e") ? "/out/e2e/lighting-visual-shots" : null;

async function openBoard(app, lights = [LAMP]) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty");
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mundo/cinza.png", GREY]);
  await app.writeOutside(PATH, layout({ nodes: [scene(lights), MAP], edges: [] }));
  await app.folderChanged([PATH, "Mundo/cinza.png"], true);
  await app.quickOpen("Luz");
  await app.boardReady();
  await app.settledView();
  await app.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.45 }, scrollX: 20, scrollY: 60 } }));
}

const sceneNode = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "cena");

/** The light canvas's pixel at a board point: its rgba. */
const pixel = (page, bx, by) =>
  page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-light"]');
    if (!c || c.width === 0) return null;
    const dpr = c.width / c.getBoundingClientRect().width;
    const z = s.zoom.value;
    const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z * dpr), Math.round((y + s.scrollY) * z * dpr), 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] };
  }, [bx, by]);
const alpha = async (page, x, y) => (await pixel(page, x, y))?.a ?? -1;
/** How much a pixel of the light canvas darkens the map: its alpha by how
 *  dark its colour is (the glow's warm tint darkens nothing). */
const shade = (p) => Math.round((p.a * (255 - (0.299 * p.r + 0.587 * p.g + 0.114 * p.b))) / 255);

/** The far floor's alpha at every frame for `ms`, recorded in the page
 *  (a level eases in over about a second, E). */
const recordFade = (page, ms) =>
  page.evaluate(
    ([t]) =>
      new Promise((done) => {
        const out = [];
        const end = performance.now() + t;
        const step = () => {
          const s = window.__VERSO_TEST__.board.getAppState();
          const c = document.querySelector('[data-testid="board-scene-light"]');
          const dpr = c.width / c.getBoundingClientRect().width;
          const z = s.zoom.value;
          out.push(c.getContext("2d").getImageData(Math.round((700 + s.scrollX) * z * dpr), Math.round((350 + s.scrollY) * z * dpr), 1, 1).data[3]);
          if (performance.now() < end) requestAnimationFrame(step);
          else done(out);
        };
        requestAnimationFrame(step);
      }),
    [ms],
  );

/** A level from the scene chip's menu (E). */
async function chip(page, id) {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId(id).click();
}

/** The far floor's darkness once its fade is done (it takes a second). */
async function settled(page, x = 700, y = 350) {
  await expect(page.getByTestId("board-scene-light")).toHaveAttribute("data-easing", "off", { timeout: 8000 });
  await page.waitForTimeout(150);
  await expect(page.getByTestId("board-scene-light")).toHaveAttribute("data-easing", "off", { timeout: 8000 });
  return alpha(page, x, y);
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

for (const size of [null, { width: 390, height: 844 }])
  for (const theme of ["light", "dark"])
    test.describe(`${size ? "on a phone" : "on a desktop"}, ${theme}`, () => {
      if (size) test.use({ viewport: size, hasTouch: true });
      const tag = `${size ? "phone" : "desktop"}-${theme}`;

      test("the darkness by level, the glow stopped at a wall, the flicker and reduced motion", { tag: "@alone" }, async ({ app, page }, info) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
        await openBoard(app);
        // Dia: no darkness at all.
        await expect.poll(() => alpha(page, 700, 350), { timeout: 8000 }).toBe(0);
        const day = await settled(page);
        // Escuro (the scene chip's menu), written for everyone.
        const fade = recordFade(page, 1600);
        await chip(page, "board-scene-bar-light-dark");
        // It eases in over about a second: values between none and the whole.
        const steps = await fade;
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBe("dark");
        const dark = await settled(page);
        expect(dark, "Escuro is dark").toBeGreaterThan(day + 80);
        expect(
          steps.some((a) => a > day + 5 && a < dark - 5),
          `it eased in: ${steps}`,
        ).toBe(true);
        await shot(page, `escuro-${tag}`);
        // The glow: the lamp lifts the darkness, warm; strongest at it,
        // fading out, whole darkness behind the wall.
        const far = shade(await pixel(page, 700, 350));
        const lamp = await pixel(page, 250, 200);
        const mid = shade(await pixel(page, 370, 200));
        const behind = shade(await pixel(page, 430, 200));
        expect(shade(lamp), "lifted at the lamp").toBeLessThan(far - 50);
        expect(lamp.r - lamp.b, "warm in its colour").toBeGreaterThan(60);
        expect(mid, "fading out").toBeGreaterThan(shade(lamp));
        expect(mid, "but still lit").toBeLessThan(far);
        expect(behind, "the wall stops the glow").toBeGreaterThan(far - 6);
        // Penumbra: a little darkness, between the two.
        await chip(page, "board-scene-bar-light-dim");
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBe("dim");
        const dim = await settled(page);
        expect(dim, "Penumbra a little").toBeGreaterThan(day + 25);
        expect(dim, "less than Escuro").toBeLessThan(dark - 25);
        await shot(page, `penumbra-${tag}`);
        // The flicker: the lamp's edge changes over time (a few frames a
        // second, no geometry).
        await expect(page.getByTestId("board-scene-light")).toHaveAttribute("data-flicker", "on");
        // The chip's levels are one choice, the scene's checked (UX 5 and M1
        // of the real-app test of 2026-11-21).
        await page.getByTestId("board-scene-bar-scene").click();
        await expect(page.getByTestId("board-scene-bar-light-dim")).toHaveAttribute("aria-checked", "true");
        await expect(page.getByTestId("board-scene-bar-light-dark")).toHaveAttribute("aria-checked", "false");
        await expect(page.getByTestId("board-scene-bar-light-daylight")).toHaveAttribute("aria-checked", "false");
        await page.keyboard.press("Escape");
        const seen = new Set();
        for (let i = 0; i < 10; i++) {
          seen.add((await pixel(page, 250, 320)).a);
          if (SHOTS && size === null && theme === "dark" && i < 6) await page.locator(".board-canvas").screenshot({ path: `${SHOTS}/flicker-${i}.png` });
          await page.waitForTimeout(110);
        }
        expect(seen.size, "the flicker moves the pixels").toBeGreaterThan(2);
        // Reduced motion: still.
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(page.getByTestId("board-scene-light")).toHaveAttribute("data-flicker", "off", { timeout: 8000 });
        const still = new Set();
        for (let i = 0; i < 6; i++) {
          still.add((await pixel(page, 250, 320)).a);
          await page.waitForTimeout(110);
        }
        expect(still.size, "no flicker with reduced motion").toBe(1);
        // Dia: daylight again, no darkness.
        await chip(page, "board-scene-bar-light-daylight");
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBeUndefined();
        await expect.poll(() => alpha(page, 700, 350), { timeout: 8000 }).toBe(0);
        info.annotations.push({ type: "light", description: `day ${day} dim ${dim} dark ${dark} lamp ${lamp.a}` });
      });

      if (theme === "light")
        test("Tremula off in the light's balloon stops its flicker", async ({ app, page }) => {
          await page.emulateMedia({ reducedMotion: "no-preference" });
          await openBoard(app, [{ ...LAMP }]);
          await chip(page, "board-scene-bar-light-dark");
          await expect(page.getByTestId("board-scene-light")).toHaveAttribute("data-flicker", "on", { timeout: 8000 });
          const b = page.getByTestId("board-rail-light");
          if ((await b.count()) === 0 || !(await b.isVisible())) await page.getByTestId("board-rail-more").click();
          await page.getByTestId("board-rail-light").click();
          // The lamp picked by a click on it: its balloon.
          const p = await page.evaluate(() => {
            const s = window.__VERSO_TEST__.board.getAppState();
            const r = document.querySelector(".board-canvas").getBoundingClientRect();
            return { x: r.left + (250 + s.scrollX) * s.zoom.value, y: r.top + (200 + s.scrollY) * s.zoom.value };
          });
          if (size) await page.touchscreen.tap(p.x, p.y);
          else await page.mouse.click(p.x, p.y);
          await expect(page.getByTestId("board-light-flicker")).toBeChecked();
          await page.getByTestId("board-light-flicker").uncheck();
          await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.lights?.[0]?.flicker).toBeUndefined();
          await expect(page.getByTestId("board-scene-light")).toHaveAttribute("data-flicker", "off", { timeout: 8000 });
        });

      if (theme === "light")
        test("a flickering scene scrolled off the screen stops the flicker's clock, and starts it again in view (Fable 2026-11-21 board-ui I2)", async ({ app, page }) => {
          await page.emulateMedia({ reducedMotion: "no-preference" });
          await openBoard(app, [{ ...LAMP }]);
          await chip(page, "board-scene-bar-light-dark");
          const light = page.getByTestId("board-scene-light");
          await expect(light).toHaveAttribute("data-flicker", "on", { timeout: 8000 });
          const back = await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().scrollX);
          await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: -20000 } }));
          await expect(light).toHaveAttribute("data-flicker", "off", { timeout: 8000 });
          await page.evaluate((x) => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: x } }), back);
          await expect(light).toHaveAttribute("data-flicker", "on", { timeout: 8000 });
        });

      if (theme === "dark")
        test("@perf a frame with 30 lights", async ({ app, page }, info) => {
          if (!size) await page.setViewportSize({ width: 1440, height: 900 });
          const lights = Array.from({ length: 30 }, (_, i) => ({ id: `lt-${i}`, x: 60 + (i % 6) * 130, y: 50 + Math.floor(i / 6) * 75, bright: 5, dim: 10, flicker: true }));
          await openBoard(app, lights);
          await chip(page, "board-scene-bar-light-dark");
          await settled(page);
          const ms = [];
          for (let i = 0; i < 20; i++) {
            await page.waitForTimeout(90);
            ms.push(Number(await page.getByTestId("board-scene-light").getAttribute("data-light-ms")));
          }
          ms.sort((a, b) => a - b);
          const median = ms[Math.floor(ms.length / 2)];
          info.annotations.push({ type: "perf", description: `${size ? "390x844" : "1440x900"}: median ${median} ms, worst ${ms[ms.length - 1]} ms a frame, 30 lights` });
          console.log(`light frame ${size ? "390x844" : "1440x900"} ${info.project.name}: median ${median} ms, worst ${ms[ms.length - 1]} ms`);
          expect(median, "a frame of 30 lights stays light").toBeLessThan(16);
          await shot(page, `thirty-lights-${tag}`);
        });
    });

// The darkness's tone per scene (ADR 0121 item 11, DECIDED 2026-11-21): one
// control in the scene's settings, the players' darkness at Escuro; the
// game master's translucent tone (what this window draws) follows it in
// proportion.
test("the scene's darkness is set in its settings, written, and drawn lighter", async ({ app, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(app);
  await chip(page, "board-scene-bar-light-dark");
  await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBe("dark");
  const before = await settled(page);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  const slider = page.getByTestId("board-scene-darkness");
  await expect(slider).toHaveAccessibleName(/Escuridão para os jogadores/);
  await expect(slider).toHaveValue("86");
  await slider.fill("43");
  await expect(page.getByTestId("board-scene-darkness-out")).toHaveText("43%");
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.darkness).toBe(0.43);
  const after = await settled(page);
  expect(after, `half as dark: ${before} → ${after}`).toBeLessThan(before - 30);
  expect(Math.abs(after - before / 2), "in proportion").toBeLessThan(6);
  // Back to the default: the key leaves the file.
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  await page.getByTestId("board-scene-darkness").fill("86");
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => "darkness" in ((await sceneNode(app))?.verso?.scene ?? { darkness: 1 })).toBe(false);
});

// Each light in its own colour (DECIDED 2026-11-21): a switch of the scene's
// settings, off by default, whose words say the players then see the
// light's colour; written as `hues: true`, off leaves the key out.
test("the scene's switch for each light in its own colour says what the players see, and is written", async ({ app, page }) => {
  await openBoard(app);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  const hues = page.getByTestId("board-scene-hues");
  await expect(hues).not.toBeChecked();
  await expect(hues).toHaveAccessibleName("Cada luz na sua cor");
  await expect(hues).toHaveAccessibleDescription(/os jogadores passam a ver a cor de cada luz/);
  await hues.check();
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.hues).toBe(true);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  await expect(page.getByTestId("board-scene-hues")).toBeChecked();
  await page.getByTestId("board-scene-hues").uncheck();
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => "hues" in ((await sceneNode(app))?.verso?.scene ?? { hues: 1 })).toBe(false);
});

// A game master gave a lamp a colour and his players went on seeing it warm,
// with nothing said (2026-12-22): the scene's switch stands by the colour.
test("a light given a colour offers, by its side, that the players see colours", async ({ app, page }) => {
  await openBoard(app);
  await page.getByTestId("board-rail-light").click();
  await app.settledView();
  const at = await page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (600 + s.scrollX) * s.zoom.value, y: r.top + (200 + s.scrollY) * s.zoom.value };
  });
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId("board-light-picked")).toBeVisible();
  const see = page.getByTestId("board-light-hues");
  await page.getByTestId("board-light-color").fill("#22cc44");
  await expect(see).toBeVisible();
  await expect(see).not.toBeChecked();
  await see.check();
  await expect(page.getByTestId("board-light-said")).toContainText("os jogadores veem cada luz na sua cor");
  await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.hues, { timeout: 8000 }).toBe(true);
  await see.uncheck();
  await expect.poll(async () => "hues" in ((await sceneNode(app))?.verso?.scene ?? { hues: 1 }), { timeout: 8000 }).toBe(false);
});

// His light against a wall, close up (the maintainer, 2026-11-23: "a visão
// de mestre ainda tem a quina na sombra"): each light is drawn from its
// polygon at the screen's resolution, so the lit floor runs on to the wall
// and the darkness starts at it — a picture made small and scaled up
// blurred a few board units of the wall's edge into a step.
test("his light stays sharp at a wall when zoomed in", async ({ app, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(app, [{ ...LAMP, flicker: false }]);
  await chip(page, "board-scene-bar-light-dark");
  await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBe("dark");
  await settled(page);
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 3 }, scrollX: -330, scrollY: -120 } }));
  await expect.poll(async () => (await pixel(page, 400, 200))?.a ?? -1, { timeout: 8000 }).toBeGreaterThan(0);
  await settled(page, 430, 200);
  const far = shade(await pixel(page, 430, 200));
  const before = shade(await pixel(page, 396, 200));
  const at = shade(await pixel(page, 399, 200));
  const past = shade(await pixel(page, 401, 200));
  expect(before, "lit before the wall").toBeLessThan(far - 15);
  expect(Math.abs(at - before), `lit right up to the wall: ${before} → ${at}`).toBeLessThanOrEqual(4);
  expect(past, "whole darkness past it").toBeGreaterThan(far - 6);
});
