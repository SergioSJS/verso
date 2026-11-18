// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's notes in Jogar and ＋ Token photographed (ADR 0121 item
// 13, as requested by the maintainer 2026-11-18): runs only with
// SHOTS=<dir>, in chromium, and asserts nothing about looks. The dungeon's
// map with two note cards in a room (one hidden from the players) and one
// beside the scene: his Jogar with the cards, a card opened beside, the
// picker of ＋ Token, the token placed; the same on a phone (390 × 844).

import { test, expect } from "./fixtures.mjs";
import { layout, drawDungeon, WALLS, GRID, W, H } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;
test.skip(!OUT, "SHOTS not set");
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "photographed once, in chromium");
});

const NOTES = {
  "Ana.md": "---\ntipo: personagem\n---\n# Ana\n",
  "Goblin.md": "---\ntipo: criatura\n---\n# Goblin\n",
  "Altar.md": "# O altar\n\nUma pedra negra, fria ao toque. Quem a toca ouve o próprio nome sussurrado.\n\n- Teste de Sabedoria\n- Runas em anão antigo\n",
  "Tesouro.md": "# Tesouro escondido\n\nAtrás do altar: 300 moedas de prata e um anel de proteção.\n",
  "Pistas.md": "# Pistas da sessão\n\n1. O padre mentiu.\n2. O mapa está incompleto.\n",
};

async function open(app) {
  await app.open("");
  await drawDungeon(app.page, "cripta.png");
  for (const [n, t] of Object.entries(NOTES)) await app.writeOutside(n, t);
  const nodes = [
    { id: "cripta", type: "group", label: "Cripta", x: 0, y: 0, width: W, height: H, verso: { scene: { version: 1, map: "m1", grid: GRID, walls: WALLS } } },
    { id: "m1", type: "file", file: "cripta.png", x: 0, y: 0, width: W, height: H },
    { id: "altar", type: "file", file: "Altar.md", x: 770, y: 120, width: 300, height: 190 },
    { id: "tesouro", type: "file", file: "Tesouro.md", x: 1120, y: 120, width: 240, height: 150, verso: { secret: true } },
    { id: "pistas", type: "file", file: "Pistas.md", x: W + 120, y: 80, width: 300, height: 200 },
    { id: "t-ana", type: "file", file: "Ana.md", x: 210, y: 210, width: 70, height: 70, verso: { token: { size: 1, name: "Ana" } } },
    { id: "t-gob", type: "file", file: "Goblin.md", x: 910, y: 350, width: 70, height: 70, verso: { token: { size: 1 } } },
  ];
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged([...Object.keys(NOTES), "Cena.canvas", "cripta.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "phone" : "desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const tag = size ? "phone" : "desktop";

    test("the game master's Jogar with note cards, one opened beside, ＋ Token", async ({ app, page }) => {
      await open(app);
      await app.boardVerb("play", "board-scene-bar-play");
      await expect(page.getByTestId("board-play")).toBeVisible();
      const help = page.getByTestId("board-play-help");
      if (await help.count()) await help.getByRole("button").click();
      // The whole scene (on a phone the zoom is behind Mais: left as it opens).
      if (!size) await page.getByTestId("board-play-fit").click();
      await expect(page.locator('[data-testid="board-play-note"][data-card="altar"]')).toContainText("pedra negra");
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/notes-${tag}-1-gm-play-cards.png` });
      // ＋ Token: the picker, then the token at the view's middle.
      if (size) await page.getByTestId("board-play-more").click();
      else await page.getByTestId("board-play-add-token").hover();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/notes-${tag}-2-gm-add-token-button.png` });
      await page.getByTestId("board-play-add-token").click();
      const field = page.getByRole("combobox", { name: "Abrir…" });
      if (size) await field.click();
      await field.fill("Gob");
      await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Goblin");
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/notes-${tag}-3-gm-add-token-picker.png` });
      await field.press("Enter");
      await expect(page.locator('[data-testid="board-play-token"]')).toHaveCount(3);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/notes-${tag}-4-gm-add-token-placed.png` });
      // A click on a card: its note beside, Jogar stays.
      const card = page.locator('[data-testid="board-play-note"][data-card="altar"]');
      const b = await card.boundingBox();
      if (size) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await expect(page.locator(".pane .leaf:not([hidden])", { hasText: "pedra negra" }).last()).toBeAttached();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/notes-${tag}-5-gm-card-opened-beside.png` });
    });
  });
}
