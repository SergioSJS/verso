// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Jogar on a phone with tokens close together (ADR 0121 items 4 and 13; the
// real round of 2026-11-18 on a phone):
// - the selected token's HP pill lay over a neighbour's name plate ("Ana"
//   read "na"): it slides along its token, else goes below, clear of the
//   other tokens and their plates (panelPlace.ts);
// - the HUD's Ficha button touched its own token's plate ("Goblin 1 / PV
//   atuais"): a column keeps a gap from it;
// - the game master's "Vendo como" bar said "Nenhum fantasma · Ver tudo" and
//   not whose view it was: the token's name stays on the bar.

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

async function openPlay(app, nodes) {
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
  await page.getByTestId("board-scene-bar-play").click();
  const play = page.getByTestId("board-play");
  await expect(play).toBeVisible();
  return play;
}

async function tapToken(page, play, id) {
  const t = play.locator(`[data-testid="board-play-token"][data-token="${id}"]`);
  await expect(t).toBeVisible();
  const b = await t.boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  return t;
}

const meets = (a, b, gap = 0) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the HP pill clears a neighbour's token and plate, and the HUD's buttons keep a gap from its own plate", async ({ app, page }, info) => {
    const play = await openPlay(app, [scene(), BIA, ANA]);
    const bia = await tapToken(page, play, "t1");
    const hud = play.getByTestId("board-token-panel");
    await expect(hud).toBeVisible();
    await expect(play.getByTestId("board-token-panel-value")).toHaveText("21 / 21");
    await expect(hud).toHaveAttribute("data-mode", "ring");
    await page.waitForTimeout(300);
    await hudRound(page, bia, '[data-testid="board-play-stage"]', play);
    const pill = await hud.locator('[data-hud="pill"]').boundingBox();
    const ana = await play.locator('[data-testid="board-play-token"][data-token="t2"]').boundingBox();
    const anaPlate = await play.locator('[data-testid="board-play-plate"][data-token="t2"]').boundingBox();
    expect(anaPlate, "Ana's plate is drawn").not.toBeNull();
    expect(meets(pill, anaPlate), `pill ${JSON.stringify(pill)} over Ana's plate ${JSON.stringify(anaPlate)}`).toBe(false);
    expect(meets(pill, ana), "pill over Ana").toBe(false);
    // Its own plate: every button a gap (4 px) from it.
    const own = await play.locator('[data-testid="board-play-plate"][data-token="t1"]').boundingBox();
    const btns = await hud.locator(".board-token-hud-btn").evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, id: e.dataset.testid }; }));
    for (const b of btns) expect(meets(b, own, 4), `${b.id} touches its own plate`).toBe(false);
    if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/crowd-hud-phone.png` });
  });

  test("the game master's Vendo como keeps whose view it is, the name shortened rather than gone", async ({ app, page }, info) => {
    const play = await openPlay(app, [scene({ vision: {} }), LONG]);
    await tapToken(page, play, "t3");
    const view = play.getByTestId("board-vision-view");
    await expect(view).toBeVisible();
    await expect(view).toContainText(`Vendo como ${LONGNAME}`);
    const who = view.getByTestId("board-edit-who");
    await expect(who).toBeVisible();
    await expect(who).toHaveText(LONGNAME);
    const w = await who.boundingBox();
    const done = await view.getByTestId("board-vision-see-all").boundingBox();
    // On the bar, beside "Ver tudo", a few letters at least, inside the screen.
    expect(w.width).toBeGreaterThan(40);
    expect(w.x).toBeGreaterThanOrEqual(0);
    expect(w.x + w.width).toBeLessThanOrEqual(done.x + 0.5);
    expect(Math.abs(w.y + w.height / 2 - (done.y + done.height / 2))).toBeLessThan(done.height / 2);
    if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/crowd-vendo-como-phone.png` });
    // "Ver tudo" still goes back.
    await play.getByTestId("board-vision-see-all").click();
    await expect(view).toHaveCount(0);
  });
});
