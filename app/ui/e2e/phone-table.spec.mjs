// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's phone at the table (the VTT review of 2026-12-22): from her
// sheet back to the map, by a button in words and by the browser's Back;
// the sheet's and the HUD's buttons as big as a finger; the HUD in Tokens
// mode alone. With SHOTS=<dir>, each state photographed.

import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { furnish, overlap, shoot } from "./board-rail-kit.mjs";

const phoneOnly = (info) => test.skip(!info.project.name.startsWith("phone"), "a phone's");
const board = (page) => page.locator(".pane .leaf:not([hidden]) .board-root");
/** Her token's HUD: a first tap selects, a second opens it. */
async function hud(app, page) {
  const c = await app.centerOf("t1");
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForTimeout(700);
  await page.touchscreen.tap(c.x, c.y);
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
}
/** How far round its middle a press still reaches the button `el`, at most 22 px each way. */
const reach = (el) =>
  el.evaluate((b) => {
    b.scrollIntoView({ block: "center" });
    const r = b.getBoundingClientRect();
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    const hits = (dx, dy) => {
      const at = document.elementFromPoint(x + dx, y + dy);
      return at === b || b.contains(at);
    };
    const far = (dx, dy) => {
      let n = 0;
      while (n < 22 && hits(dx * (n + 1), dy * (n + 1))) n++;
      return n;
    };
    return { x: far(1, 0) + far(-1, 0), y: far(0, 1) + far(0, -1) };
  });

test("from her sheet back to the map: Mapa beside its name, and the browser's Back @layout", async ({ app, page }, info) => {
  phoneOnly(info);
  await furnish(app, { seat: "player", page: "web" });
  const back = page.locator(".phone-back");
  await expect(back).toBeHidden();
  await hud(app, page);
  await page.getByTestId("board-token-panel-open").tap();
  await expect(board(page)).toHaveCount(0);
  await expect(back).toBeVisible();
  await expect(back).toHaveText("Mapa");
  const [b, t] = [await back.boundingBox(), await page.locator(".phone-title").boundingBox()];
  expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
  expect(overlap(b, t)).toBe(false);
  await shoot(page, info, "phone-sheet-back");
  await back.tap();
  await expect(board(page)).toBeVisible();
  await expect(back).toBeHidden();
  // Again, and the phone's own Back this time: the window stays.
  if (!(await page.getByTestId("board-token-panel").isVisible())) await hud(app, page);
  await page.getByTestId("board-token-panel-open").tap();
  await expect(board(page)).toHaveCount(0);
  await page.goBack();
  await expect(board(page)).toBeVisible();
  // A sheet of tabs open over the map: Back closes it, the map stays.
  await page.locator(".phone-tabs").tap();
  await expect(page.locator(".phone-sheet")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".phone-sheet")).toHaveCount(0);
  await expect(board(page)).toBeVisible();
});

test("the token's buttons are a finger's, and stay in Tokens mode @layout", async ({ app, page }, info) => {
  phoneOnly(info);
  await furnish(app, { seat: "player" });
  await app.writeOutside("Mundo/Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n\n```statblock\nlayout: cairn-monster\nname: Heroína\nhp: 12\nhp_current: 7\n```\n");
  await app.folderChanged(["Mundo/Heroina.md"], true);
  await hud(app, page);
  await expect(page.getByTestId("board-token-panel-less")).toBeVisible();
  const boxes = await page.getByTestId("board-token-panel").evaluate((root) =>
    [...root.querySelectorAll("button")].filter((b) => b.offsetWidth > 0).map((b) => {
      const r = b.getBoundingClientRect();
      return { id: b.dataset.testid, col: b.closest("[data-hud]")?.dataset.hud, x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (const b of boxes) expect(Math.min(b.width, b.height), JSON.stringify(b)).toBeGreaterThanOrEqual(44);
  const col = boxes.filter((b) => b.col === "left").sort((a, b) => a.y - b.y);
  for (let i = 1; i < col.length; i++) expect(col[i].y - col[i - 1].y - col[i - 1].height).toBeGreaterThanOrEqual(7.5);
  await shoot(page, info, "phone-hud");
  // Written in, the field is as tall as the number was.
  await page.getByTestId("board-token-panel-value").tap();
  expect((await page.getByTestId("board-token-panel-field").boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.getByTestId("board-token-panel-field").press("Escape");
  // Medir: nothing of the token over the ruler.
  await page.getByTestId("board-rail").locator('[data-mode="measure"]').tap();
  await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
  await shoot(page, info, "phone-hud-measure");
  // Back in Tokens mode they wait for her tap, as before.
  await page.getByTestId("board-rail").locator('[data-mode="tokens"]').tap();
  await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
});

test("a sheet's controls reach 44 px round a finger @layout", async ({ app, page }, info) => {
  phoneOnly(info);
  await app.open("?vault=empty");
  const sample = readFileSync(new URL("../src/statblock/builtin/samples/dnd5e-character.yaml", import.meta.url), "utf8").replace("death_successes: 0", "death_successes: 1");
  await app.writeOutside("Mira.md", `# Mira\n\n\`\`\`statblock\nlayout: dnd5e-character\n${sample}\`\`\`\n`);
  await app.folderChanged(["Mira.md"], true);
  await app.quickOpen("Mira");
  const card = page.locator(".preview:visible .statblock-card");
  await expect(card).toBeVisible();
  const small = [];
  for (const [what, one] of [["PV − +", ".statblock-step:not(:disabled)"], ["a save's box", "button.statblock-box"], ["a score's die", ".statblock-score .dice-button"], ["Rolar", ".statblock-roll-go"], ["Normal", ".statblock-roll-input"], ["the card's tools", ".statblock-tools button"]]) {
    const all = await card.locator(one).all();
    expect(all.length, what).toBeGreaterThan(0);
    for (const b of all) {
      const r = await reach(b);
      if (r.x < 42 || r.y < 42) small.push(`${what} ${JSON.stringify(r)}`);
    }
  }
  expect(small).toEqual([]);
  await page.evaluate(() => document.querySelector(".statblock-card").scrollIntoView());
  await shoot(page, info, "phone-sheet");
  await card.locator("button.statblock-box").first().scrollIntoViewIfNeeded();
  await shoot(page, info, "phone-sheet-saves");
  await card.locator(".statblock-score .dice-button").first().tap();
  for (const id of [".dice-again", ".dice-close"]) {
    const b = await card.locator(`.dice-pop ${id}`).first().boundingBox();
    expect(Math.min(b.width, b.height), id).toBeGreaterThanOrEqual(43.5);
  }
  await shoot(page, info, "phone-sheet-roll");
});

test("a note shown to her is its card alone: no notice of the same note over it @layout", async ({ app, page }, info) => {
  phoneOnly(info);
  await furnish(app, { seat: "player" });
  const toast = page.locator(".notify-toast", { hasText: "Pista" });
  // Mostrar à mesa of a hidden note: released, then shown.
  await page.evaluate(() => window.__harness.play.reveal(["Mundo/Pista.md"]));
  await expect(toast).toBeVisible();
  await page.evaluate(() => {
    const h = window.__harness;
    h.campaign.notes.set("Mundo/Pista.md", { path: "Mundo/Pista.md", released: true, secret_name: false, grant: { kind: "none" } });
    return h.play.show("Mundo/Pista.md");
  });
  await expect(page.locator(".play-shown")).toContainText("Uma pegada no barro");
  await expect(toast).toHaveCount(0);
  await shoot(page, info, "phone-shown");
  // Told after the card, the same; another note is still said.
  await page.evaluate(() => window.__harness.play.reveal(["Mundo/Pista.md"]));
  await page.evaluate(() => window.__harness.play.reveal(["Mundo/Heroina.md"]));
  await expect(page.locator(".notify-toast", { hasText: "Heroina" })).toBeVisible();
  await expect(toast).toHaveCount(0);
});

test("another's token dragged says so on the board, as Bloqueado is @layout", async ({ app, page }, info) => {
  phoneOnly(info);
  await furnish(app, { seat: "player", mine: false });
  await app.settledView();
  const c = await app.centerOf("t1");
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 6, { steps: 6 });
  await page.mouse.up();
  const said = page.getByTestId("board-move-said");
  await expect(said).toHaveText("Esse token não é seu.");
  await expect(said).toBeVisible();
  await expect(said).toHaveAttribute("data-shown", "1");
  await shoot(page, info, "phone-not-mine");
});

test("sideways the bar of modes and the panel's tab reach the right edge @layout", async ({ app, page }, info) => {
  phoneOnly(info);
  await page.setViewportSize({ width: 844, height: 390 });
  await furnish(app, { seat: "player" });
  const rail = await page.getByTestId("board-rail").boundingBox();
  expect(Math.round(rail.x + rail.width)).toBe(844);
  const tab = await page.locator(".edge-right").boundingBox();
  expect(Math.round(tab.x + tab.width)).toBe(844);
  await shoot(page, info, "phone-sideways");
});
