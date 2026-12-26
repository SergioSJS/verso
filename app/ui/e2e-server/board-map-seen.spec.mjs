// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's map picture on a board the players see (the scenario test of
// 2026-11-22 on universo-qa: Mapas/Vila de Pedravale.png, the map of a scene
// in daylight with no fog, was in both players' trees and downloadable,
// while the game master's Access dialog said "Não vê / oculto"). By the
// decided rule an attachment no set covers is seen by whoever sees a file
// that shows it (ADR 0113 K.3; ADR 0121 N-I8: "the picture takes the access
// of where it is put"), so the players may have it: the dialog now says
// who sees it and why. Once he fogs the scene and hides the picture, as the
// fog's first stroke asks (ADR 0121 Q6b), the players are refused the
// picture's file and get the map only as tiles.

import { expect, test } from "@playwright/test";
import { ADMIN, account, accessDialog, api, invoke, signedIn, tryInvoke } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Praça", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, map: "mapa", grid: { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, snap: true } } } },
    { id: "mapa", type: "file", file: "Mapas/Vila.png", x: 0, y: 0, width: 600, height: 400 },
  ],
  edges: [],
});

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 1 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The picture's file as her window asks for it: its HTTP status. */
const fetched = (page, folder) => page.evaluate(async (id) => (await fetch(`/f/${encodeURIComponent(id)}/Mapas/Vila.png`)).status, folder);

test("a map picture on a board the players see: the dialog says they see it; fogged and hidden, they get tiles only", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "one browser: the rule is the server's");
  test.setTimeout(240_000);
  const tag = `mapa-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Mapa ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Mapa ${tag}`, { timeout: 30_000 });
    const png = await gm.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 600;
      c.height = 400;
      const x = c.getContext("2d");
      x.fillStyle = "rgb(0,160,40)";
      x.fillRect(0, 0, 600, 400);
      return c.toDataURL("image/png").split(",")[1];
    });
    expect(await invoke(gm, "create_file", { path: "Mapas/Vila.png", base64: png })).toBe("Mapas/Vila.png");
    // Laid out as Obsidian lays a board: a board in another layout stays out of its room until its first save.
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Vila.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Vila.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await invoke(gm, "access_set", { paths: ["Vila.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });

    // Daylight, no fog: the board she sees shows the picture, so she has it.
    await ana.page.goto(`/?folder=${folder.id}`);
    await expect.poll(() => fetched(ana.page, folder.id), { timeout: 30_000 }).toBe(200);
    // His dialog says so, and why (it said "Não vê / oculto").
    await gm.goto(`/?folder=${folder.id}`);
    let dialog = await accessDialog(gm, "Mapas/Vila.png");
    await expect(dialog).toContainText("Sem acesso próprio: quem vê um board ou nota que mostra este arquivo também o vê.");
    await expect(dialog.getByRole("combobox", { name: "Ana", exact: true })).toHaveValue("see");
    await expect(dialog).toContainText("num board ou nota que vê");
    await gm.keyboard.press("Escape");

    // He fogs the scene; the first stroke asks to hide the picture; he does.
    await openBoard(gm, folder.id, "Vila.canvas");
    await gm.getByTestId("board-rail-fog").click();
    await gm.getByTestId("board-fog-more").click();
    await gm.getByTestId("board-fog-cover-all").click();
    await expect(gm.getByTestId("board-fog-ask")).toBeVisible({ timeout: 30_000 });
    await gm.getByTestId("board-fog-hide").click();
    await expect(gm.locator("#status")).toHaveText("A figura do mapa agora é “Não vê” para a mesa.", { timeout: 30_000 });

    // Her window: the picture's file refused, the map served only as tiles.
    await expect.poll(() => fetched(ana.page, folder.id), { timeout: 30_000 }).not.toBe(200);
    await expect
      .poll(async () => (await tryInvoke(ana.page, "table_fog_map", { table: "", board: "Vila.canvas", scene: "cena" }))?.state, { timeout: 30_000 })
      .not.toBe("whole");
    // His dialog: the picture's own access now, hidden from her.
    await gm.goto(`/?folder=${folder.id}`);
    dialog = await accessDialog(gm, "Mapas/Vila.png");
    await expect(dialog.getByRole("combobox", { name: "Ana", exact: true })).toHaveValue("none");
  } finally {
    for (const c of opened) await c.close();
  }
});
