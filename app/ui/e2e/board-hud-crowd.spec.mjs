// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's Tokens mode on a phone with tokens close together (ADR 0121
// items 4 and 13; the real round of 2026-11-18 on a phone, then in Jogar,
// which ADR 0124 R7 replaced by Tokens mode; was board-play-crowd.spec.mjs):
// - the selected token's HP pill lay over a neighbour's name plate ("Ana"
//   read "na"): it slides along its token, else goes below, clear of the
//   other tokens and their plates (panelPlace.ts);
// - the HUD's Ficha button touched its own token's plate ("Goblin 1 / PV
//   atuais"): a column keeps a gap from it;
// - the game master's "Vendo como" bar said "Nenhum fantasma · Ver tudo" and
//   not whose view it was; since 2026-11-19 there is no bar at all ("por que
//   tem tudo isso escrito?"): a screen reader is told the token's name.
// A finger opens the HUD by a second tap on the token selected (no right
// button), not soon enough to be a double tap (which opens its note).

import { test, expect } from "./fixtures.mjs";
import { hudRound } from "./hud.mjs";

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 400, height: 400, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const tok = (id, file, x, y, name) => ({ id, type: "file", file, x, y, width: 50, height: 50, verso: { token: { size: 1, name } } });
// Bia selected; Ana two cells up and one right: the pill above Bia met Ana's plate.
const BIA = tok("t1", "Mundo/Bia.md", 150, 250, "Bia");
const ANA = tok("t2", "Mundo/Ana.md", 200, 150, "Ana");
// The game master reads a token by its note's name: a long one.
const LONGNAME = "Goblin Chefe da Cripta dos Sussurros";
const LONG = tok("t3", `Mundo/${LONGNAME}.md`, 150, 250, "Chefe");
const sheet = (name, hp) => `---\ntipo: personagem\n---\n# ${name}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${name}\nhp: ${hp}\nhp_current: ${hp}\n\`\`\`\n`;
const NOTES = { "Mundo/Bia.md": sheet("Bia", 21), "Mundo/Ana.md": sheet("Ana", 18), [`Mundo/${LONGNAME}.md`]: sheet(LONGNAME, 7) };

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

async function openBoard(app, nodes) {
  const page = app.page;
  await app.open("?vault=empty&table=owner");
  await page.evaluate((notes) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    for (const p of notes) c.notes.set(p, { path: p, released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, Object.keys(NOTES));
  for (const [p, text] of Object.entries(NOTES)) await app.writeOutside(p, text);
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged([...Object.keys(NOTES), PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
}

const tokenOf = (page, id) => page.locator(`[data-testid="board-token"][data-token="${id}"]`);
const plateOf = (page, id) => page.locator(`.board-cards-plane > [data-testid="board-token-plate"][data-token-plate="${id}"]`);

/** A finger's tap on a token (it selects it); `hud`: a second tap, after a
 *  double tap's time, opens its buttons. */
async function tapToken(page, id, hud = false) {
  const t = tokenOf(page, id);
  await expect(t).toBeVisible();
  const b = await t.boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  if (hud) {
    await page.waitForTimeout(700);
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  return t;
}

const meets = (a, b, gap = 0) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the HP pill clears a neighbour's token and plate, and the HUD's buttons keep a gap from its own plate", async ({ app, page }, info) => {
    await openBoard(app, [scene(), BIA, ANA]);
    const bia = await tapToken(page, "t1", true);
    const hud = page.getByTestId("board-token-panel");
    await expect(hud).toBeVisible();
    await expect(page.getByTestId("board-token-panel-value")).toHaveText("21 / 21");
    await expect(hud).toHaveAttribute("data-mode", "ring");
    await page.waitForTimeout(300);
    await hudRound(page, bia, ".board-canvas");
    const pill = await hud.locator('[data-hud="pill"]').boundingBox();
    const ana = await tokenOf(page, "t2").boundingBox();
    const anaPlate = await plateOf(page, "t2").boundingBox();
    expect(anaPlate, "Ana's plate is drawn").not.toBeNull();
    expect(meets(pill, anaPlate), `pill ${JSON.stringify(pill)} over Ana's plate ${JSON.stringify(anaPlate)}`).toBe(false);
    expect(meets(pill, ana), "pill over Ana").toBe(false);
    // Its own plate: every button a gap (4 px) from it.
    const own = await plateOf(page, "t1").boundingBox();
    const btns = await hud.locator(".board-token-hud-btn").evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, id: e.dataset.testid }; }));
    for (const b of btns) expect(meets(b, own, 4), `${b.id} touches its own plate`).toBe(false);
    if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/crowd-hud-phone.png` });
  });

  // The merge's loose end (2026-11-20): at a low zoom a token near the
  // pane's left edge, its plate wider than it, had its two columns pushed
  // to one place, one over the other.
  test("at a low zoom near the left edge: the HUD's buttons apart, none over another, inside the window", async ({ app, page }) => {
    await openBoard(app, [scene(), LONG]);
    // About 35 % with the token near the left edge (34 px: the side panel's
    // edge, which a tap there opens, is narrower).
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      a.updateScene({ appState: { zoom: { value: 0.35 }, scrollX: -150 + 34 / 0.35, scrollY: 300 } });
    });
    await page.waitForTimeout(400);
    // A tap selects it; a second, well after a double tap's time, opens its buttons.
    const tb = await tokenOf(page, "t3").boundingBox();
    await page.touchscreen.tap(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await page.waitForTimeout(1200);
    await page.touchscreen.tap(tb.x + tb.width / 2, tb.y + tb.height / 2);
    const hud = page.getByTestId("board-token-panel");
    await expect(hud).toBeVisible();
    await expect(hud).toHaveAttribute("data-mode", "ring");
    await page.waitForTimeout(300);
    const btns = await hud.locator(".board-token-hud-btn").evaluateAll((es) => es.filter((e) => e.getClientRects().length > 0).map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, id: e.dataset.testid }; }));
    expect(btns.length).toBeGreaterThan(1);
    for (const b of btns) {
      expect(b.x, `${b.id} inside`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${b.id} inside`).toBeLessThanOrEqual(390);
      for (const c of btns) if (b !== c) expect(meets(b, c), `${b.id} over ${c.id}`).toBe(false);
      // Painted on top: its own middle shows it.
      const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".board-token-hud-btn")?.dataset.testid ?? null, [b.x + b.width / 2, b.y + b.height / 2]);
      expect(top, `${b.id} painted`).toBe(b.id);
    }
  });

  test("the game master's token view draws no chip (2026-11-19): the token picked is the view, a screen reader told its name", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), LONG]);
    await tapToken(page, "t3");
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t3");
    await expect(page.getByTestId("board-vision-told")).toContainText(LONGNAME);
    await expect(page.locator(".board-vision-view")).toHaveCount(0);
    await expect(page.getByTestId("board-vision-see-all")).toHaveCount(0);
  });
});
