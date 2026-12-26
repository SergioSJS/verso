// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Two players at a dark table, the game master on the board (the
// real-device test of 2026-11-22, the Catacumba), as the server's
// end-to-end test: Ana carries a flickering torch, Bia has darkvision and
// no light, two cells apart in one room. Each is shown the other's token,
// and each moves her own with him in the room; saving her board says no
// "You only read this folder". Neither is shown the other's hit points,
// only the coarse state; her own token's she is. A wall he makes a door
// and opens lets their sight through it. The server's own:
// crates/verso-server/src/tests_board_two_players.rs.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, keyOnToken, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
const BOARD = JSON.stringify({
  nodes: [
    {
      id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: 700, height: 700,
      verso: { scene: { version: 1, grid: GRID, vision: {}, light: "dark",
        lights: [{ id: "zqlamp", x: 595, y: 350, bright: 2, dim: 4 }],
        walls: { version: 1, segments: [{ id: "zqwall1", line: [490, 0, 490, 280] }, { id: "zqwall2", line: [490, 280, 490, 700] }] } } },
    },
    { id: "zqalem", type: "text", text: "zqalem", x: 560, y: 315, width: 70, height: 70 },
    { id: "t-ana", type: "file", file: "Ana.md", x: 210, y: 280, width: 70, height: 70,
      verso: { token: { size: 1, name: "Ana", light: { bright: 3, dim: 6, flicker: true } } } },
    { id: "t-bia", type: "file", file: "Bia.md", x: 350, y: 280, width: 70, height: 70,
      verso: { token: { size: 1, name: "Bia", vision: { darkvision: 9 } } } },
    { id: "t-gob", type: "file", file: "Goblin.md", x: 140, y: 140, width: 70, height: 70,
      verso: { token: { size: 1, name: "Goblin" } } },
  ],
  edges: [],
});
const SHEET = (n, hp) => `# ${n}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${n}\nhp: ${hp}\nhp_current: ${hp}\n\`\`\`\n`;

const ids = (page) => page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).filter((e) => !e.isDeleted).map((e) => e.id));
const at = (page, id) => page.evaluate((i) => {
  const e = window.__VERSO_TEST__?.board?.getSceneElements().find((x) => x.id === i && !x.isDeleted);
  return e ? [e.x, e.y] : null;
}, id);

async function openBoard(page, folder) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill("Cena");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Cena");
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The table: the game master on the board, Ana and Bia reading the folder,
 *  each editing her sheet. */
async function table(browser, gm, info, label) {
  const tag = `${label}-${info.project.name}${info.repeatEachIndex ? `-${info.repeatEachIndex}` : ""}`;
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  await signedIn(gm, ADMIN.email, ADMIN.password);
  const folder = await api(gm, "POST", "/api/folders", { name: `Dupla ${tag}` });
  await gm.goto(`/?folder=${folder.id}`);
  await expect(gm.locator("#folder")).toHaveText(`Dupla ${tag}`, { timeout: 30_000 });
  await invoke(gm, "create_note", { name: "Ana", text: SHEET("Ana", 20) });
  await invoke(gm, "create_note", { name: "Bia", text: SHEET("Bia", 16) });
  await invoke(gm, "create_note", { name: "Goblin", text: SHEET("Goblin", 7) });
  const laid = await invoke(gm, "board_text", { json: BOARD });
  expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
  await invoke(gm, "campaign_make", { root: "" });
  const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
  const bia = await account(browser, gm, { email: `bia-${tag}@verso.test`, name: "Bia", password: "a senha da bia", folder: folder.id, role: "reader" });
  const status = await invoke(gm, "campaign_status", {});
  const id = (name) => status.players.find((p) => p.name === name).id;
  const set = (whole, rows) => ({ kind: "set", set: { whole, rows }, secret_name: null });
  await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see", []) });
  await invoke(gm, "access_set", { paths: ["Ana.md"], change: set("see", [{ account: id("Ana"), level: "edit" }]) });
  await invoke(gm, "access_set", { paths: ["Bia.md"], change: set("see", [{ account: id("Bia"), level: "edit" }]) });
  await openBoard(gm, folder.id);
  await openBoard(ana.page, folder.id);
  await openBoard(bia.page, folder.id);
  return { folder, ana, bia };
}

test("two players in a dark room see each other, move their own with the game master there, and see no other's hit points", async ({ browser, page: gm }, info) => {
  test.setTimeout(300_000);
  const opened = [];
  try {
    const { ana, bia } = await table(browser, gm, info, "ver");
    opened.push(ana.context, bia.context);
    // Each is shown the other's token: lit by Ana's torch, in Bia's sight.
    await expect.poll(() => ids(ana.page), { timeout: 30_000 }).toEqual(expect.arrayContaining(["t-ana", "t-bia"]));
    await expect.poll(() => ids(bia.page), { timeout: 30_000 }).toEqual(expect.arrayContaining(["t-ana", "t-bia"]));
    // Her own token's hit points, never the other's: the coarse state only.
    await expect(bia.page.locator('[data-testid="board-token"][data-token="t-bia"]')).toHaveAttribute("data-bar", /.+/, { timeout: 30_000 });
    await expect(bia.page.locator('[data-testid="board-token"][data-token="t-ana"]')).not.toHaveAttribute("data-bar", /.+/);
    expect(await bia.page.locator('[data-testid="board-token"][data-token="t-ana"]').getAttribute("aria-label")).not.toMatch(/20/);
    // Each moves her own token, the game master in the room: his board follows.
    await keyOnToken(bia.page, "t-bia", "ArrowDown");
    await expect.poll(() => at(gm, "t-bia"), { timeout: 30_000 }).toEqual([350, 350]);
    await keyOnToken(ana.page, "t-ana", "ArrowDown");
    await expect.poll(() => at(gm, "t-ana"), { timeout: 30_000 }).toEqual([210, 350]);
    await expect.poll(() => at(bia.page, "t-ana"), { timeout: 30_000 }).toEqual([210, 350]);
    await expect.poll(() => at(ana.page, "t-bia"), { timeout: 30_000 }).toEqual([350, 350]);
    // Saving her board: nothing of hers to write, and nothing said wrong.
    await bia.page.keyboard.press("ControlOrMeta+s");
    await bia.page.waitForTimeout(1500);
    expect(await bia.page.locator("#status").textContent()).not.toContain("Você só lê esta pasta");
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});

test("a wall the game master makes a door and opens lets the players' sight through it", async ({ browser, page: gm }, info) => {
  test.setTimeout(300_000);
  const opened = [];
  try {
    const { ana, bia } = await table(browser, gm, info, "porta");
    opened.push(ana.context, bia.context);
    await expect.poll(() => ids(bia.page), { timeout: 30_000 }).toContain("t-ana");
    expect(await ids(bia.page)).not.toContain("zqalem");
    // In his walls: the lower wall made a door (shut, as a door starts).
    await gm.evaluate(() => {
      const b = window.__VERSO_TEST__.board;
      b.updateScene({
        elements: b.getSceneElementsIncludingDeleted().map((e) => {
          if (e.id !== "cena") return e;
          const canvas = structuredClone(e.customData.canvas);
          for (const s of canvas.verso.scene.walls.segments) if (s.id === "zqwall2") s.door = {};
          return { ...e, customData: { ...e.customData, canvas }, version: e.version + 1, versionNonce: e.versionNonce + 1 };
        }),
      });
    });
    await expect.poll(async () => JSON.stringify(JSON.parse((await invoke(gm, "read_text", { path: "Cena.canvas" })).text).nodes[0].verso.scene.walls), { timeout: 30_000 }).toContain('"door"');
    expect(await ids(bia.page)).not.toContain("zqalem");
    // Opened: the lit card beyond it comes to both.
    await invoke(gm, "table_doors_edit", { board: "Cena.canvas", change: { kind: "set", scene: "cena", wall: "zqwall2", open: true, locked: false } });
    await expect.poll(() => ids(bia.page), { timeout: 30_000 }).toContain("zqalem");
    await expect.poll(() => ids(ana.page), { timeout: 30_000 }).toContain("zqalem");
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});

/** Whether the tokens' canvas draws anything at a board point (the face). */
const drawnAt = (page, x, y) =>
  page.evaluate(([x, y]) => {
    const c = document.querySelector('[data-testid="board-scene-tokens"]');
    const s = window.__VERSO_TEST__.board.getAppState();
    if (!c || c.clientWidth === 0) return false;
    const k = c.width / c.clientWidth;
    const px = Math.round((x + s.scrollX) * s.zoom.value * k);
    const py = Math.round((y + s.scrollY) * s.zoom.value * k);
    if (px < 0 || py < 0 || px >= c.width || py >= c.height) return false;
    return c.getContext("2d").getImageData(px, py, 1, 1).data[3] > 0;
  }, [x, y]);

/** His board moves the goblin to (x, y), as his drag does. */
const gmMoves = (gm, x, y) =>
  gm.evaluate(([x, y]) => {
    const b = window.__VERSO_TEST__.board;
    b.updateScene({ elements: b.getSceneElementsIncludingDeleted().map((e) => (e.id === "t-gob" ? { ...e, x, y, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
  }, [x, y]);

// The real-Mac review of 2026-11-23, the fourth time: the game master took
// the goblin into the dark and back into her light, and her board showed
// it only after a reload or a move of hers. Each time it comes back into
// her sight it is on her board and drawn where it stands, as it lands.
test("a token the game master takes into the dark and back is drawn on her board as it lands", async ({ browser, page: gm }, info) => {
  test.setTimeout(300_000);
  const opened = [];
  try {
    const { ana, bia } = await table(browser, gm, info, "volta");
    opened.push(ana.context, bia.context);
    const look = (page) => page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 20, scrollY: 20, zoom: { value: 1 } } }));
    await look(bia.page);
    await expect.poll(() => at(bia.page, "t-gob"), { timeout: 30_000 }).toEqual([140, 140]);
    await expect.poll(() => drawnAt(bia.page, 175, 175), { timeout: 10_000 }).toBe(true);
    for (const [x, y, lit] of [[40, 600, false], [140, 210, true], [40, 600, false], [280, 140, true]]) {
      await gmMoves(gm, x, y);
      if (lit) {
        await expect.poll(() => at(bia.page, "t-gob"), { timeout: 10_000, message: `back at ${x},${y}: on her board` }).toEqual([x, y]);
        await expect.poll(() => drawnAt(bia.page, x + 35, y + 35), { timeout: 5_000, message: `back at ${x},${y}: drawn` }).toBe(true);
      } else {
        await expect.poll(() => at(bia.page, "t-gob"), { timeout: 10_000, message: `in the dark at ${x},${y}` }).toBeNull();
      }
    }
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
