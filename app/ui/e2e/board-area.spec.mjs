// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Area templates, *Área* (ADR 0121 item 3, amended 2026-11-20; the
// maintainer's answers of 2026-11-19), in the browser harness, the mode
// rail on (ADR 0124: a tool of the Medir mode's sub-rail):
//
// - Medir's sub-rail offers *Régua · Área*; Área's layer places a round
//   area at the grid intersection pressed, painted over the scene's fog
//   (the pixels of the scene canvas change to the area's colour there);
// - a drag aims a cone (eight directions on a square grid); the origin
//   chosen by a press, framed, said; Delete deletes it, ⌘Z brings it back;
//   the pointer over an origin names who placed it;
// - the settings: the size in the scene's units, the origin (a cell's
//   centre);
// - an area stays drawn on the board when Medir is left (the rail is
//   always on, ADR 0124 R7: no ruler's bar without it, and no Jogar to
//   draw areas in — the board is where they are drawn);
// - the same on a phone (390 × 844): the sub-rail is a row above the
//   bottom bar, a tap places, nothing covers the map's middle;
// - in light and in dark.
//
// With SHOTS=<dir>, in Chromium and on the phone, each step is photographed.

import { test, expect } from "./fixtures.mjs";

const OUT = process.env.SHOTS;
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const FOG = { id: "nevoa", type: "rectangle", x: 0, y: 0, width: 8, height: 8, locked: true, opacity: 0, strokeColor: "transparent", backgroundColor: "transparent", customData: { verso: { fog: { of: "cena", n: 1, op: ["rect", "cover", 0, 0, 700, 1000] } } } };
const BOARD = {
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID, fogged: true } } },
    { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
  ],
  edges: [],
  verso: { version: 1, drawing: [FOG] },
};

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

async function furnish(app, theme) {
  await app.page.emulateMedia({ colorScheme: theme });
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=owner");
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside("Mundo/Cena.canvas", layout(BOARD));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Cena.canvas"], true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(app.page.getByTestId("board-rail")).toBeVisible();
}

/** The mean colour of the scene canvas round a board point (6 × 6 pixels). */
const paint = (page, [bx, by]) =>
  page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-grid"]');
    const z = s.zoom.value * (window.devicePixelRatio || 1);
    const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z) - 3, Math.round((y + s.scrollY) * z) - 3, 6, 6).data;
    const m = [0, 0, 0, 0];
    for (let i = 0; i < d.length; i++) m[i % 4] += d[i] / (d.length / 4);
    return m.map(Math.round);
  }, [bx, by]);
/** Whether a colour is the area's orange laid on what was there: more red than blue, and more opaque. */
const orange = (now, was) => now[0] - now[2] > 40 && now[3] >= was[3];

const areas = (page) =>
  page.evaluate(() =>
    window.__VERSO_TEST__.board
      .getSceneElements()
      .filter((e) => !e.isDeleted && e.customData?.verso?.area)
      .map((e) => ({ id: e.id, opacity: e.opacity, locked: e.locked, frameId: e.frameId, ...e.customData.verso.area })),
  );
const shoot = async (page, info, name) => {
  if (OUT && (info.project.name === "chromium" || info.project.name === "phone-chromium")) await page.screenshot({ path: `${OUT}/${name}.png` });
};

async function openArea(page, phone) {
  const measure = page.getByTestId("board-rail").locator('[data-mode="measure"]');
  if (phone) await measure.tap();
  else await measure.click();
  const choice = page.getByTestId("board-measure-area");
  await expect(choice).toBeVisible();
  if (phone) await choice.tap();
  else await choice.click();
  await expect(page.getByTestId("board-area")).toBeVisible();
}

for (const theme of ["light", "dark"]) {
  test(`an area is placed at an intersection and painted over the fog; a cone aimed; chosen, deleted and undone (${theme})`, async ({ app, page }, info) => {
    test.skip(info.project.name.startsWith("phone") || info.project.name.startsWith("tablet"), "the desktop's");
    await furnish(app, theme);
    await openArea(page, false);
    const sub = page.getByTestId("board-rail-sub");
    // Régua · Área, the four shapes, the settings, Apagar.
    for (const id of ["board-measure-ruler", "board-measure-area", "board-area-shape-circle", "board-area-shape-square", "board-area-shape-cone", "board-area-shape-line", "board-area-settings-open", "board-area-remove"]) await expect(sub.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId("board-area-remove")).toBeDisabled();

    // Under the fog, before: the scene canvas there.
    const inside = [595, 385];
    const before = await paint(page, inside);
    // A press near the intersection (490, 350): a round area of 4 cells there.
    const p = await app.toPage(496, 343);
    await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await areas(page)).length).toBe(1);
    const [a] = await areas(page);
    expect(a).toMatchObject({ of: "cena", shape: "circle", at: [490, 350], size: 4, from: "corner", opacity: 0, locked: true, frameId: "cena" });
    await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-areas", "1");
    await expect(page.getByTestId("board-area-said")).toContainText("Redonda de 20 ft");
    // Painted over the fog: orange where the fog was.
    await expect.poll(async () => orange(await paint(page, inside), before), { message: `${before}` }).toBe(true);
    // Outside its radius, nothing of it.
    const far = await paint(page, [1295, 875]);
    expect(far[0] - far[2]).toBeLessThan(40);
    await shoot(page, info, `area-01-circle-${theme}`);

    // The pointer over its origin names who placed it.
    const o = await app.toPage(490, 350);
    await page.mouse.move(o.x + 2, o.y + 2);
    await expect(page.getByTestId("board-area-tip")).toContainText("Área do mestre");

    // A cone aimed by a drag to the east, from the intersection (1050, 700).
    await page.getByTestId("board-area-shape-cone").click();
    const c0 = await app.toPage(1052, 702);
    const c1 = await app.toPage(1250, 712);
    await page.mouse.move(c0.x, c0.y);
    await page.mouse.down();
    await page.mouse.move(c1.x, c1.y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await areas(page)).length).toBe(2);
    const cone = (await areas(page)).find((x) => x.shape === "cone");
    expect(cone).toMatchObject({ at: [1050, 700], dir: 0, size: 3, angle: 53.13 });
    await expect(page.getByTestId("board-area")).toHaveAttribute("data-picked", /.+/);
    await shoot(page, info, `area-02-cone-${theme}`);

    // The circle chosen by its origin, framed; Delete deletes it; ⌘Z brings it back.
    await page.mouse.click(o.x, o.y);
    await expect(page.getByTestId("board-area")).toHaveAttribute("data-picked", a.id);
    await expect(page.getByTestId("board-area-remove")).toBeEnabled();
    await page.keyboard.press("+");
    await expect.poll(async () => (await areas(page)).find((x) => x.id === a.id)?.size).toBe(5);
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await areas(page)).length).toBe(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await areas(page)).length).toBe(2);

    // The settings: the size in the scene's units; the origin a cell's centre.
    await page.getByTestId("board-area-shape-circle").click();
    await page.getByTestId("board-area-settings-open").click();
    const pop = page.getByTestId("board-area-settings-pop");
    await expect(pop).toBeVisible();
    await expect(pop.getByTestId("board-area-size")).toHaveText("20 ft");
    await pop.getByTestId("board-area-smaller").click();
    await expect(pop.getByTestId("board-area-size")).toHaveText("15 ft");
    // The origins under their name, in one column: one stood beside it and two below (2026-12-22).
    const name = await pop.locator('.board-area-from .board-area-label').boundingBox();
    for (const o of ["corner", "centre", "token"]) expect((await pop.getByTestId(`board-area-from-${o}`).boundingBox()).y).toBeGreaterThanOrEqual(name.y + name.height - 1);
    await pop.getByTestId("board-area-from-centre").click();
    await shoot(page, info, `area-03-settings-${theme}`);
    await page.keyboard.press("Escape");
    const q = await app.toPage(1270, 120);
    await page.mouse.click(q.x, q.y);
    await expect.poll(async () => (await areas(page)).length).toBe(3);
    const centred = (await areas(page)).find((x) => x.at[0] === 1295);
    expect(centred).toMatchObject({ at: [1295, 105], size: 3, from: "centre" });
  });

  test.describe(`on a phone (${theme})`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test(`a tap places an area, painted; the tools a row above the bar (${theme}) @layout`, async ({ app, page }, info) => {
      await furnish(app, theme);
      await openArea(page, true);
      const rail = await page.getByTestId("board-rail").boundingBox();
      const sub = await page.getByTestId("board-rail-sub").boundingBox();
      expect(sub.y + sub.height).toBeLessThanOrEqual(rail.y + 1);
      expect(sub.x).toBeGreaterThanOrEqual(0);
      expect(sub.x + sub.width).toBeLessThanOrEqual(390);
      for (const id of ["board-measure-area", "board-area-shape-circle", "board-area-settings-open", "board-area-remove"]) {
        const b = await page.getByTestId(id).boundingBox();
        expect(b, id).not.toBeNull();
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(38);
      }
      // The map's middle in view; a tap there places a round area.
      const st = await page.evaluate(() => {
        const s = window.__VERSO_TEST__.board.getAppState();
        return { x: -s.scrollX + s.width / (2 * s.zoom.value), y: -s.scrollY + s.height / (2 * s.zoom.value) };
      });
      const at = [Math.round(st.x / 70) * 70, Math.round(st.y / 70) * 70];
      const inside = [at[0] + 35, at[1] + 35];
      const before = await paint(page, inside);
      const t = await app.toPage(at[0] + 4, at[1] - 3);
      await page.touchscreen.tap(t.x, t.y);
      await expect.poll(async () => (await areas(page)).length).toBe(1);
      expect((await areas(page))[0]).toMatchObject({ shape: "circle", at, size: 4 });
      await expect.poll(async () => orange(await paint(page, inside), before), { message: `${before}` }).toBe(true);
      await shoot(page, info, `area-04-phone-${theme}`);
      // Chosen by a tap on its origin; deleted from the row.
      const o = await app.toPage(at[0], at[1]);
      await page.touchscreen.tap(o.x, o.y);
      await expect(page.getByTestId("board-area-remove")).toBeEnabled();
      await page.getByTestId("board-area-remove").tap();
      await expect.poll(async () => (await areas(page)).length).toBe(0);
    });
  });
}

test("an area stays drawn on the board when Medir is left for Tokens", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone") || info.project.name.startsWith("tablet"), "the desktop's");
  await app.open("?vault=empty");
  await app.writeOutside("Mundo/Cena.canvas", layout(BOARD));
  await app.folderChanged(["Mundo/Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await openArea(page, false);
  const p = await app.toPage(490, 350);
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await areas(page)).length).toBe(1);
  // Leaving the mode leaves the tool; the area stays drawn, over the fog.
  await app.railMode("tokens");
  await expect(page.getByTestId("board-area")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-areas", "1");
});
