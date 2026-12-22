// A token moved by a finger (ADR 0121 item 5a, decided 2026-11-21): the
// arrows round the token selected, a cell each, held they repeat; a tap on
// the map asks "Mover?" with the way drawn and its distance, and nothing
// moves without *Sim*; the buttons and the arrows never stand together.

import { test, expect } from "./fixtures.mjs";
import { furnish, shoot } from "./board-rail-kit.mjs";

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
