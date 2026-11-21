// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sound per scene (ADR 0124 item 11, step R9) against a real `verso
// serve`: the game master and two players, Ana and Bruno, in their own
// browsers, on one board of two scenes (Cripta, Torre) and a secret one.
//
// - Each window hears the ambience of the scene it plays: Ana's in the
//   Cripta plays the wind, Bruno's in the Torre the river; neither is told
//   the other's (no frame of her socket names his file).
// - The positional sources: Bruno's token in the Torre beside a fountain
//   hears it (a looping element, loud); a source of a file he does not see
//   and one in a scene he is not served never reach him — not their id,
//   their place, their radius nor their file (the visibility rule,
//   BLOCKING). Ana, in the Cripta, is told nothing of the Torre's sources.
//
// The elements' play() is stubbed: what is checked is what each window is
// told and plays.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const WAV = (() => {
  const n = 8000;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVE", 8);
  b.write("fmt ", 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(n, 24);
  b.writeUInt32LE(n, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b.toString("base64");
})();

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, sound: { src: "Sons/vento.wav" } } } },
    {
      id: "torre",
      type: "group",
      label: "Torre",
      x: 1000,
      y: 0,
      width: 700,
      height: 700,
      verso: {
        scene: {
          version: 1,
          grid: GRID,
          sound: { src: "Sons/rio.wav" },
          sounds: [
            { id: "zqfonte", x: 135, y: 135, radius: 6, src: "Sons/agua.wav" },
            { id: "zqoculta", x: 150, y: 150, radius: 6, src: "Segredo/zqsegredo.wav" },
          ],
        },
      },
    },
    { id: "zqcovil", type: "group", label: "Zqcovil", x: 2000, y: 0, width: 700, height: 700, verso: { secret: true, scene: { version: 1, grid: GRID, sounds: [{ id: "zqcovilfonte", x: 100, y: 100, radius: 6, src: "Sons/zqcaverna.wav" }] } } },
    { id: "t-ana", type: "file", file: "Ficha.md", x: 210, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
    { id: "t-bruno", type: "file", file: "Ficha.md", x: 1100, y: 100, width: 70, height: 70, verso: { token: { size: 1, name: "Herói" } } },
  ],
  edges: [],
});
/** What no player's window may be told of the sources. */
const NEVER = ["zqfonte", "zqoculta", "zqsegredo", "zqcovil", "zqcaverna", "radius"];

async function stub(context) {
  await context.addInitScript(() => {
    window.__VERSO_TEST__ = {};
    HTMLMediaElement.prototype.play = function () {
      this.dispatchEvent(new Event("playing"));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {};
  });
}

/** Every frame a page's socket received, as text. */
function frames(page) {
  const heard = [];
  page.on("websocket", (ws) => ws.on("framereceived", (f) => heard.push(typeof f.payload === "string" ? f.payload : Buffer.from(f.payload).toString("latin1"))));
  return heard;
}

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The view's middle on board point (x, y), at zoom 1. */
const lookAt = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - bx, scrollY: s.height / 2 - by } });
  }, [x, y]);

const ambience = (page) => page.evaluate(() => document.querySelector("audio.table-ambience-audio")?.dataset.path ?? null);
const loopGain = (page, path) => page.evaluate((p) => Number(document.querySelector(`audio.table-ambience-loop[data-path="${p}"]`)?.dataset.gain ?? 0), path);
const loops = (page) => page.evaluate(() => [...document.querySelectorAll("audio.table-ambience-loop")].map((a) => a.dataset.path));

test("each window hears its own scene's sound; a player hears only the sources she is served, from her token, and never where", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "three windows side by side");
  test.setTimeout(240_000);
  const tag = `som-${info.project.name}`;
  const opened = [];
  try {
    await stub(gm.context());
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Som ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Som ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\nos heróis\n" });
    for (const path of ["Sons/vento.wav", "Sons/rio.wav", "Sons/agua.wav", "Sons/zqcaverna.wav", "Segredo/zqsegredo.wav"]) expect(await invoke(gm, "create_file", { path, base64: WAV })).toBe(path);
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "reindex", {});
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    const bruno = await account(browser, gm, { email: `bruno-${tag}@verso.test`, name: "Bruno", password: "a senha do bruno", folder: folder.id, role: "reader" });
    opened.push(ana.context, bruno.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas", "Sons/vento.wav", "Sons/rio.wav", "Sons/agua.wav"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    for (const c of [ana.context, bruno.context]) await stub(c);
    const anaHeard = frames(ana.page);
    const brunoHeard = frames(bruno.page);

    await openBoard(gm, folder.id, "Cena");
    await openBoard(ana.page, folder.id, "Cena");
    await openBoard(bruno.page, folder.id, "Cena");
    await expect(ana.page.getByTestId("board-rail")).toBeVisible({ timeout: 30_000 });
    await expect(bruno.page.getByTestId("board-rail")).toBeVisible({ timeout: 30_000 });
    await lookAt(ana.page, 350, 350);
    await lookAt(bruno.page, 1135, 135);
    await lookAt(gm, 350, 350);

    // The game master plays each scene's sound (Som da cena's Tocar, here
    // by its command; the panel is the harness spec's).
    const play = (scene, path) => gm.evaluate(([s, p]) => window.__TAURI_INTERNALS__.invoke("table_play_scene", { path: p, at: { board: "Cena.canvas", scene: s }, looping: true, ask: false, table: "" }), [scene, path]);
    await expect.poll(async () => (await play("cena", "Sons/vento.wav").then((r) => r?.playback?.scene ?? null, () => null)), { timeout: 30_000 }).toBe("cena");
    expect((await play("torre", "Sons/rio.wav"))?.playback?.scene).toBe("torre");

    // Each window hears the scene it plays, from /f/.
    await expect.poll(() => ambience(ana.page), { timeout: 30_000 }).toBe("Sons/vento.wav");
    await expect.poll(() => ambience(bruno.page), { timeout: 30_000 }).toBe("Sons/rio.wav");
    expect(await ana.page.evaluate(() => document.querySelector("audio.table-ambience-audio")?.getAttribute("src"))).toContain("vento.wav");
    // The game master's window hears his own scene's.
    await expect.poll(() => ambience(gm), { timeout: 30_000 }).toBe("Sons/vento.wav");

    // Bruno beside the fountain hears it, loud; nothing of the hidden file
    // nor of the secret scene's source.
    await expect.poll(() => loopGain(bruno.page, "Sons/agua.wav"), { timeout: 30_000 }).toBeGreaterThan(0.5);
    expect(await loops(bruno.page)).toEqual(["Sons/agua.wav"]);
    // Ana in the Cripta hears no source of the Torre.
    await ana.page.waitForTimeout(3000);
    expect(await loops(ana.page)).toEqual([]);

    // What their sockets were told: never a source's id, place, radius or
    // a file they do not see; Ana never the Torre's sound, Bruno never the
    // Cripta's.
    const anaText = anaHeard.join("\n");
    const brunoText = brunoHeard.join("\n");
    for (const w of NEVER) {
      expect(anaText, `${w} reached Ana`).not.toContain(w);
      expect(brunoText, `${w} reached Bruno`).not.toContain(w);
    }
    // The files they see are listed to them anyway: only what the sound
    // frames say is theirs to judge here.
    const sound = (all) => all.filter((f) => f.includes('"ambience"') || f.includes('"sounds"')).join("\n");
    expect(sound(anaHeard)).toContain("vento.wav");
    expect(sound(anaHeard)).not.toContain("rio.wav");
    expect(sound(anaHeard)).not.toContain("agua.wav");
    expect(sound(brunoHeard)).toContain("agua.wav");
    expect(sound(brunoHeard)).not.toContain("vento.wav");
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
