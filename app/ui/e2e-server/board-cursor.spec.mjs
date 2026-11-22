// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's cursor per scene at a real server's table (ADR 0124 I6,
// DECIDED 2026-11-21 by the maintainer: his named cursor over a hidden
// goblin gave his intent away). A scene with no fog, the whole room seen by
// the player: with its switch *Mostrar meu cursor aos jogadores* off — the
// default — the game master's pointer moving inside the scene never reaches
// her websocket, and her board draws no cursor of his; with the switch on,
// it reaches her and is drawn, as before (F2). The switch itself never
// reaches her. The server's rule and canary:
// crates/verso-server/src/tests_board_cursor.rs.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
const boardOf = (extra = {}) =>
  JSON.stringify({
    nodes: [
      { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, ...extra } } },
      { id: "aceso", type: "text", text: "aceso", x: 70, y: 490, width: 70, height: 70 },
    ],
    edges: [],
  });

async function openBoard(page, folder, least) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill("Cena");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Cena");
  await box.press("Enter");
  await page.waitForFunction((n) => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= n && window.__VERSO_TEST__.board.getAppState().width > 0, least, { timeout: 30_000 });
}

const ids = (page) => page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).filter((e) => !e.isDeleted).map((e) => e.id));

/** The game master's mouse moved over the board point (x, y), a few steps. */
async function hover(page, x, y) {
  const at = await page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const z = s.zoom.value;
    return { x: s.offsetLeft + (bx + s.scrollX) * z, y: s.offsetTop + (by + s.scrollY) * z };
  }, [x, y]);
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(at.x + i * 3, at.y + i * 2);
    await page.waitForTimeout(120);
  }
}

/** The presence frames her socket received, decoded (an awareness update is
 *  base64 of its states' JSON). */
const told = (heard) =>
  heard
    .filter((f) => f.includes('"collab-awareness"'))
    .map((f) => {
      try {
        return Buffer.from(JSON.parse(f).payload.update, "base64").toString("latin1");
      } catch {
        return "";
      }
    })
    .join("\n");

/** The cursors her board draws: the others' pointers. */
const drawn = (page) =>
  page.evaluate(() => {
    const c = window.__VERSO_TEST__.board.getAppState().collaborators;
    return [...(c?.values?.() ?? [])].filter((p) => p.pointer).length;
  });

test.describe("the game master's cursor in a scene", () => {
  test.setTimeout(180_000);
  let opened;
  test.beforeEach(() => {
    opened = [];
  });
  test.afterEach(async () => {
    for (const c of opened) await c.close().catch(() => {});
  });

  for (const on of [false, true]) {
    test(`with the scene's switch ${on ? "on, it reaches the player where she sees" : "off (the default), it never reaches the player"}`, async ({ browser, page: gm }, info) => {
      test.skip(info.project.name === "phone", "a mouse's cursor");
      const tag = `${info.project.name}-${on ? "on" : "off"}`;
      await gm.context().addInitScript(() => {
        window.__VERSO_TEST__ = {};
      });
      await signedIn(gm, ADMIN.email, ADMIN.password);
      const folder = await api(gm, "POST", "/api/folders", { name: `Cursor ${tag}` });
      await gm.goto(`/?folder=${folder.id}`);
      await expect(gm.locator("#folder")).toHaveText(`Cursor ${tag}`, { timeout: 30_000 });
      const laid = await invoke(gm, "board_text", { json: boardOf(on ? { cursor: true } : {}) });
      expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
      await invoke(gm, "campaign_make", { root: "" });
      const ana = await account(browser, gm, { email: `ana-cursor-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
      opened.push(ana.context);
      await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
      const heard = [];
      ana.page.on("websocket", (ws) => ws.on("framereceived", (f) => heard.push(String(f.payload))));
      await openBoard(gm, folder.id, 2);
      await openBoard(ana.page, folder.id, 2);
      await expect.poll(() => ids(ana.page), { timeout: 30_000 }).toContain("aceso");
      // His cursor over the card inside the scene, open to her.
      await hover(gm, 105, 525);
      if (on) {
        await expect.poll(() => told(heard), { timeout: 15_000 }).toContain('"pointer"');
        await expect.poll(() => drawn(ana.page), { timeout: 15_000 }).toBeGreaterThan(0);
      } else {
        // Who is there still reaches her (the room's people), never his pointer.
        await expect.poll(() => told(heard), { timeout: 15_000 }).toContain('"user"');
        await ana.page.waitForTimeout(1500);
        expect(told(heard)).not.toContain('"pointer"');
        expect(await drawn(ana.page)).toBe(0);
      }
      expect(heard.join("\n")).not.toContain('"cursor":true');
    });
  }
});
