// A token moved by a finger (ADR 0121 item 5a, decided 2026-11-21): the
// arrows round the token selected, a cell each, held they repeat; a tap on
// the map asks "Mover?" with the way drawn and its distance, and nothing
// moves without *Sim*; the buttons and the arrows never stand together.

import { test, expect } from "./fixtures.mjs";
import { furnish, inside, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const tok = async (app) => {
  const n = JSON.parse(await app.file(PATH)).nodes.find((x) => x.id === "t1");
  return [n.x, n.y];
};
const token = (page) => page.locator('[data-testid="board-token"][data-token="t1"]');
/** A tap at a place `dx`, `dy` cells from the token's middle, as drawn. */
const tapBy = async (page, dx, dy) => {
  const b = await token(page).boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2 + dx * b.width, b.y + b.height / 2 + dy * b.height);
};

/** The view on the heroine's room, her cells wider than a finger. */
const closer = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    a.updateScene({ appState: { zoom: { value: 0.75 }, scrollX: s.width / 1.5 - 315, scrollY: s.height / 1.5 - 280 } });
  });

test.describe("a token walked by a finger", () => {
  const fingers = (info) => test.skip(!info.project.use.hasTouch, "a finger's: the phone and tablet projects");
  test("@layout the arrows stand round it, one cell each; a second tap opens the buttons in their place", async ({ app, page }, info) => {
    fingers(info);
    await furnish(app, { solo: true });
    await tapBy(page, 0, 0);
    const pad = page.getByTestId("board-walk-pad");
    await expect(pad).toBeVisible();
    // Each a finger's size, none over another nor over the token.
    const boxes = await pad.locator("button").evaluateAll((l) => l.map((b) => b.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBeGreaterThanOrEqual(5);
    for (const b of boxes) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    const at = await token(page).boundingBox();
    const over = (a, b) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) < 43;
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(over(a, b)).toBe(false)));
    expect(boxes.every((b) => !over(b, at))).toBe(true);
    await shoot(page, info, "walk-pad");
    await page.getByTestId("board-walk-e").tap();
    await expect.poll(() => tok(app)).toEqual([350, 280]);
    await page.getByTestId("board-walk-ne").tap();
    await expect.poll(() => tok(app)).toEqual([420, 210]);
    // The buttons in the arrows' place, then nothing.
    await tapBy(page, 0, 0);
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
    await expect(pad).toHaveCount(0);
  });

  test("@layout a tap on the map asks with the way and its distance: Não leaves it, Sim walks it", async ({ app, page }, info) => {
    fingers(info);
    await furnish(app, { solo: true });
    await closer(page);
    await tapBy(page, 0, 0);
    await expect(page.getByTestId("board-walk-pad")).toBeVisible();
    // The card's own tools (over the map on a phone) are Desenho's.
    if (info.project.name.startsWith("phone")) await expect(page.getByTestId("board-tool-swap")).toBeHidden();
    // Through the wall under the room: said, nothing asked.
    await tapBy(page, 0, 3);
    await expect(page.getByTestId("board-move-said")).toContainText("Não há caminho");
    await tapBy(page, 1, -3);
    const ask = page.getByTestId("board-walk-ask");
    await expect(ask).toContainText("4,5 m");
    await expect(page.getByTestId("board-walk-way")).toHaveAttribute("data-steps", "3");
    await shoot(page, info, "walk-ask");
    await page.getByTestId("board-walk-no").tap();
    await expect(ask).toHaveCount(0);
    expect(await tok(app)).toEqual([280, 280]);
    await tapBy(page, 1, -3);
    await page.getByTestId("board-walk-yes").tap();
    await expect.poll(() => tok(app)).toEqual([350, 70]);
    await expect(page.getByTestId("board-walk-going")).toHaveCount(0);
    // Still the one selected, its arrows back.
    await expect(page.getByTestId("board-walk-pad")).toBeVisible();
  });

  // On a real phone, 2026-12-23: the question covered the very place tapped.
  test("@layout a place tapped where the question would stand is not covered: the question goes to the head", async ({ app, page }, info) => {
    fingers(info);
    await furnish(app, { solo: true });
    await closer(page);
    await tapBy(page, 0, 0);
    await expect(page.getByTestId("board-walk-pad")).toBeVisible();
    // The cell one east and three north, 160 px over the map's foot.
    const at = await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { scrollX: s.width / 2 / 0.75 - 385, scrollY: (s.height - 160) / 0.75 - 105 } });
      return { x: s.offsetLeft + s.width / 2, y: s.offsetTop + s.height - 160 };
    });
    await page.touchscreen.tap(at.x, at.y);
    const ask = page.getByTestId("board-walk-ask");
    await expect(ask).toContainText("4,5 m");
    await shoot(page, info, "walk-ask-head");
    const b = await ask.boundingBox();
    expect(at.y > b.y - 20 && at.y < b.y + b.height + 20, "the question is clear of the place").toBe(false);
    expect(inside(b, await page.locator(".excalidraw").first().boundingBox())).toBe(true);
    await page.getByTestId("board-walk-yes").tap();
    await expect.poll(() => tok(app)).toEqual([350, 70]);
  });

  test("@layout an arrow held at the screen's edge: the view goes with the token, the wall stops it, and the finger's lift ends it", async ({ app, page }, info) => {
    test.skip(info.project.name !== "phone-chromium", "a finger held is sent by Chromium's own protocol");
    await furnish(app, { solo: true });
    // Her arrows just fit: a cell east and the east one would be off screen.
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: 0.75 }, scrollX: (s.width - 90) / 0.75 - 315, scrollY: s.height / 1.5 - 315 } });
    });
    await tapBy(page, 0, 0);
    const east = page.getByTestId("board-walk-e");
    await expect(east).toBeVisible();
    const said = page.getByTestId("board-move-said");
    const before = Number(await said.getAttribute("data-n"));
    const b = await east.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    // Two cells to the wall, then held against it for a good while.
    await expect.poll(() => tok(app)).toEqual([420, 280]);
    await expect(said).toContainText("parede");
    await page.waitForTimeout(1200);
    expect(Number(await said.getAttribute("data-n")) - before, "the wall is said once, never once a repeat").toBe(1);
    // Wholly on screen, its arrows with it.
    const view = await page.locator(".excalidraw").first().boundingBox();
    expect(inside(await token(page).boundingBox(), view)).toBe(true);
    await expect(east).toBeVisible();
    expect(inside(await east.boundingBox(), view)).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await shoot(page, info, "walk-edge");
    // Let go: nothing walks by itself, and the next press is a step again.
    await page.getByTestId("board-walk-w").tap();
    await expect.poll(() => tok(app)).toEqual([350, 280]);
    await page.waitForTimeout(700);
    expect(await tok(app)).toEqual([350, 280]);
  });

  // On a real phone, 2026-12-23: the line of help half under the bar of modes.
  test("@layout over a phone's gesture strip, the foot's line and the question stand clear of the bar of modes", async ({ app, page }, info) => {
    test.skip(info.project.name !== "phone-chromium", "the strip is set by Chromium's own protocol");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 25 } });
    await furnish(app, { solo: true });
    const bar = async () => (await page.locator(".board-rail").boundingBox()).y;
    expect(await page.locator(".board-rail").evaluate((r) => parseFloat(getComputedStyle(r).paddingBottom))).toBe(25);
    const clear = async (sel) => {
      const b = await page.locator(sel).first().boundingBox();
      expect(b.y + b.height, sel).toBeLessThanOrEqual((await bar()) + 1);
    };
    await clear(".board-sub");
    const foot = page.locator(".board-edit-foot > *").first();
    if (await foot.isVisible()) await clear(".board-edit-foot > *");
    expect(await page.locator(".board-edit-foot").evaluate((f) => parseFloat(getComputedStyle(f).bottom))).toBeGreaterThanOrEqual(50 + 25);
    await closer(page);
    await tapBy(page, 0, 0);
    await tapBy(page, 1, -3);
    await expect(page.getByTestId("board-walk-ask")).toBeVisible();
    await clear('[data-testid="board-walk-ask"]');
    await shoot(page, info, "walk-strip");
  });

  // On a real phone, 2026-12-23: lying down, the map was out of sight.
  test("@layout the screen turned: the token in the middle of the board stays there, and back", async ({ app, page }, info) => {
    fingers(info);
    await furnish(app, { solo: true });
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: 0.75 }, scrollX: s.width / 1.5 - 315, scrollY: s.height / 1.5 - 315 } });
    });
    const off = async () => {
      const [t, v] = [await token(page).boundingBox(), await page.locator(".excalidraw").first().boundingBox()];
      return Math.round(Math.hypot(t.x + t.width / 2 - v.x - v.width / 2, t.y + t.height / 2 - v.y - v.height / 2));
    };
    await expect.poll(off).toBeLessThan(12);
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    await expect.poll(async () => (await page.locator(".excalidraw").first().boundingBox()).width).toBeGreaterThan(width);
    await expect.poll(off).toBeLessThan(40);
    await shoot(page, info, "turned");
    // Android gives a turn in steps: still lying down, but small, and then the
    // screen upright. After a rest, as a person would.
    await page.waitForTimeout(1300);
    const wide = async () => (await page.locator(".excalidraw").first().boundingBox()).width;
    await page.setViewportSize({ width: Math.round(height / 2), height: 260 });
    await expect.poll(wide).toBeLessThan(height / 2 + 1);
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await page.locator(".excalidraw").first().boundingBox()).height).toBeGreaterThan(height / 2);
    await expect.poll(off).toBeLessThan(40);
  });

  test("a mouse has no arrows, and its click on the map lets the token go", async ({ app, page }) => {
    await furnish(app, { solo: true });
    const b = await token(page).boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(token(page)).toHaveClass(/is-selected/);
    await expect(page.getByTestId("board-walk-pad")).toHaveCount(0);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height * 3.5);
    await expect(token(page)).not.toHaveClass(/is-selected/);
    await expect(page.getByTestId("board-walk-ask")).toHaveCount(0);
  });
});
