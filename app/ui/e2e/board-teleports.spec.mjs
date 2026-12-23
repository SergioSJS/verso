// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Teleport points (ADR 0121 item 21, step T14), against the harness:
// - the game master's Teleporte mode on the rail: a point in one scene,
//   the board zoomed by the wheel meanwhile, its pair in another, both
//   written in one step of the history (one undo takes both away, one redo
//   brings both back); a half-made link given up by Esc writes nothing; a
//   point on a wall refused in words; a point picked shown to the players,
//   made one-way, removed (its pair then leads nowhere) — on a desktop and,
//   through the rail's bottom bar, on a phone (390 × 844);
// - in Tokens mode the game master's key press onto a point lands his token
//   in the other scene, and the board's view goes with it, centred on it
//   ("Heroina chegou à cena Torre"); the arrival never fires again;
// - a table player's window draws only the points she is served (shown
//   ones, cut to id, at and shown), and her token, teleported by the room
//   (the harness plays the server's `teleported`), takes her view to the
//   other scene, said by name ("Ana chegou à cena Torre").
// (ADR 0124 R7: Jogar is gone; these ran in it, now on the board.)

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const WALLS = { version: 1, segments: [{ id: "w1", line: [0, 600, 700, 600] }] };
const cripta = (extra = {}, walls = true) => ({ id: "cripta", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, ...(walls ? { walls: WALLS } : {}), ...extra } } });
const torre = (extra = {}) => ({ id: "torre", type: "group", label: "Torre", x: 1000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const hero = (dir, note = "Heroina") => ({ id: "t1", type: "file", file: `${dir}${note}.md`, x: 140, y: 70, width: 70, height: 70, verso: { token: { size: 1, name: note } } });

// A two-way link, shown (aaaa in Cripta ⇄ bbbb in Torre), and a hidden one-way link (cccc → dddd).
const LINKED_CRIPTA = [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }, { id: "tp-cccccccc", at: [455, 455], to: "tp-dddddddd" }];
const LINKED_TORRE = [{ id: "tp-bbbbbbbb", at: [245, 245], to: "tp-aaaaaaaa", shown: true }, { id: "tp-dddddddd", at: [105, 105] }];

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

async function openBoard(app, path, nodes, notes = []) {
  for (const n of notes) await app.writeOutside(n, "---\ntipo: personagem\n---\n# Herói\n");
  await app.writeOutside(path, layout({ nodes, edges: [] }));
  await app.folderChanged([...notes, path], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** Both scenes in view, in the middle of the board's pane. */
const frame = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 2000, st.height / 1100);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 850, scrollY: st.height / (2 * zoom) - 350 } });
  });

/** A point of the board (board units) on the page. */
const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

async function press(page, phone, x, y) {
  const p = await onPage(page, x, y);
  if (phone) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

const sceneOf = async (app, path, id) => JSON.parse(await app.file(path)).nodes.find((n) => n.id === id).verso.scene;
const pointsOf = async (app, path, id) => (await sceneOf(app, path, id)).teleports ?? null;
const bySave = (check) => expect.poll(check, { timeout: 8000 });
const said = (page) => page.getByTestId("board-tp-said");

/** The teleport editor: the rail's Teleporte mode (a phone's bottom bar too). */
async function openTool(app) {
  await app.railMode("teleport");
  await expect(app.page.getByTestId("board-teleports")).toBeVisible();
}

/** The board's view on Cripta, the scene in the middle. */
const onCripta = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 800, st.height / 800);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 350, scrollY: st.height / (2 * zoom) - 350 } });
  });

/** "ok" when the token `id` stands at (x, y) and the board's view is
 *  centred on it (decided 2026-11-18: "a tela tb centralizada no token"). */
const landedAt = async (app, id, x, y) => {
  const e = (await app.scene()).find((el) => el.id === id);
  if (!e) return "no token";
  if (Math.abs(e.x - x) > 0.5 || Math.abs(e.y - y) > 0.5) return `at ${e.x},${e.y}`;
  const v = await app.view();
  const mid = { x: v.width / (2 * v.zoom) - v.scrollX, y: v.height / (2 * v.zoom) - v.scrollY };
  const off = Math.max(Math.abs(mid.x - (x + e.width / 2)), Math.abs(mid.y - (y + e.height / 2))) * v.zoom;
  return off <= 4 ? "ok" : `the view's middle ${Math.round(off)} px off it`;
};

/** A click (a tap) on the token `id`, in Tokens mode: it is selected. */
async function pickToken(app, phone, id) {
  const at = await app.centerOf(id);
  if (phone) await app.page.touchscreen.tap(at.x, at.y);
  else await app.page.mouse.click(at.x, at.y);
  await expect.poll(() => app.page.evaluate((i) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[i] === true, id)).toBe(true);
}

/** A key pressed on the board's Tokens layer (the selected token steps). */
async function key(page, k) {
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press(k);
}

const t1 = (page) => page.evaluate(() => {
  const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t1");
  return e ? [e.x, e.y] : null;
});

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const phone = size !== null;

    test("the game master links two scenes in one step, gives up a half link, is refused on a wall, shows, makes one-way and removes a point", async ({ app, page }) => {
      await app.open("");
      await openBoard(app, "Cena.canvas", [cripta(), torre()]);
      await frame(page);
      await openTool(app);
      await expect(page.getByTestId("board-tp-count")).toHaveText("Nenhum ponto");
      await expect(page.getByTestId("board-tp-oneway")).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByTestId("board-tp-shown")).toHaveAttribute("aria-pressed", "false");
      // The first point, a little off its cell's centre: snapped to it.
      await press(page, phone, 250, 440);
      await expect(said(page)).toHaveText("Primeiro ponto posto em Cripta. Agora o ponto aonde ele leva.");
      await expect(page.getByTestId("board-teleports")).toHaveAttribute("data-pending", "1");
      if (!phone) {
        // The board zooms meanwhile (Ctrl and the wheel over the tool's
        // layer, a pinch's small step: since 63f2c365 it zooms about the
        // pointer at Play's rate, a notch of 120 being more than threefold).
        const z0 = await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().zoom.value);
        const mid = await onPage(page, 850, 350);
        await page.mouse.move(mid.x, mid.y);
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, -20);
        await page.keyboard.up("Control");
        await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().zoom.value)).not.toBe(z0);
        await expect(page.getByTestId("board-teleports")).toHaveAttribute("data-pending", "1");
      }
      // Its pair, in the other scene.
      await press(page, phone, 1460, 450);
      await expect(said(page)).toHaveText("Pontos ligados: Cripta e Torre.");
      await expect(page.getByTestId("board-tp-count")).toHaveText("2 pontos");
      await bySave(() => pointsOf(app, "Cena.canvas", "torre")).toBeTruthy();
      const [a] = await pointsOf(app, "Cena.canvas", "cripta");
      const [b] = await pointsOf(app, "Cena.canvas", "torre");
      expect(a).toEqual({ id: expect.stringMatching(/^tp-[0-9a-f]{8}$/), at: [245, 455], to: b.id });
      expect(b).toEqual({ id: expect.stringMatching(/^tp-[0-9a-f]{8}$/), at: [455, 455], to: a.id });
      await expect.poll(() => page.getByTestId("board-scene-grid").getAttribute("data-teleports")).toBe("2");

      // One step of the history: one undo takes both away, one redo brings
      // both back. The rail has no Concluir: another mode puts the editor away.
      await app.railMode("draw");
      await expect(page.getByTestId("board-teleports")).toHaveCount(0);
      await page.locator(".board-canvas .excalidraw").focus();
      await page.keyboard.press("ControlOrMeta+z");
      await bySave(async () => [await pointsOf(app, "Cena.canvas", "cripta"), await pointsOf(app, "Cena.canvas", "torre")]).toEqual([null, null]);
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await bySave(async () => [(await pointsOf(app, "Cena.canvas", "cripta"))?.length, (await pointsOf(app, "Cena.canvas", "torre"))?.length]).toEqual([1, 1]);

      // A half link given up: nothing written. A point on the wall: refused.
      await openTool(app);
      await press(page, phone, 105, 315);
      await expect(page.getByTestId("board-teleports")).toHaveAttribute("data-pending", "1");
      await page.getByTestId("board-tp-cancel").click();
      await expect(said(page)).toHaveText("Ligação desfeita: nada foi gravado.");
      await expect(page.getByTestId("board-teleports")).not.toHaveAttribute("data-pending", "1");
      await press(page, phone, 385, 598);
      await expect(said(page)).toHaveText("Aqui há uma parede: ponha o ponto longe dela.");
      await expect(page.getByTestId("board-teleports")).not.toHaveAttribute("data-pending", "1");
      expect((await pointsOf(app, "Cena.canvas", "cripta")).length).toBe(1);

      // The point picked: shown to the players, one-way from it, removed.
      await press(page, phone, 245, 455);
      const balloon = page.getByTestId("board-tp-picked");
      await expect(balloon).toBeVisible();
      await expect(balloon).toHaveAttribute("data-picked", a.id);
      await expect(balloon).toHaveAccessibleName("Ponto de teleporte: ida e volta com Torre, escondido dos jogadores");
      await page.getByTestId("board-tp-point-shown").click();
      await bySave(async () => (await pointsOf(app, "Cena.canvas", "cripta"))[0].shown).toBe(true);
      await expect(page.getByTestId("board-tp-way")).toHaveAttribute("aria-pressed", "false");
      await page.getByTestId("board-tp-way").click();
      await bySave(async () => [(await pointsOf(app, "Cena.canvas", "cripta"))[0].to, (await pointsOf(app, "Cena.canvas", "torre"))[0].to]).toEqual([b.id, undefined]);
      await expect(page.getByTestId("board-tp-way")).toHaveAttribute("aria-pressed", "true");
      await expect(balloon).toHaveAccessibleName("Ponto de teleporte: leva a Torre, visível aos jogadores");
      await page.getByTestId("board-tp-remove").click();
      await expect(balloon).toHaveCount(0);
      await bySave(async () => [await pointsOf(app, "Cena.canvas", "cripta"), await pointsOf(app, "Cena.canvas", "torre")]).toEqual([null, [{ id: b.id, at: [455, 455] }]]);
      await expect(page.getByTestId("board-tp-count")).toHaveText("1 ponto");
      // The bar's switches: the next link one-way and shown, two places of one scene.
      const bg = (id) => page.getByTestId(id).evaluate((b) => getComputedStyle(b).backgroundColor);
      const off = await bg("board-tp-oneway");
      await page.getByTestId("board-tp-oneway").click();
      await page.getByTestId("board-tp-shown").click();
      await expect(page.getByTestId("board-tp-oneway")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("board-tp-shown")).toHaveAttribute("aria-pressed", "true");
      // On looks on (the real-app round of 2026-11-19: on and off read the same but for the icon).
      expect(await bg("board-tp-oneway")).not.toBe(off);
      await press(page, phone, 105, 105);
      await press(page, phone, 385, 105);
      await expect(said(page)).toHaveText("Dois pontos ligados em Cripta, só ida.");
      await bySave(async () => (await pointsOf(app, "Cena.canvas", "cripta"))?.length).toBe(2);
      const [c, d] = await pointsOf(app, "Cena.canvas", "cripta");
      expect(c).toEqual({ id: expect.stringMatching(/^tp-[0-9a-f]{8}$/), at: [105, 105], to: d.id, shown: true });
      expect(d).toEqual({ id: expect.stringMatching(/^tp-[0-9a-f]{8}$/), at: [385, 105], shown: true });
      // Esc never changes the mode (ADR 0124 item 6): the editor stays.
      await page.getByTestId("board-teleports").focus();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "teleport");
      await expect(page.getByTestId("board-teleports")).toBeVisible();
    });

    test("in Tokens mode the game master's key press onto a point lands the token in the other scene, and his view goes with it", async ({ app, page }) => {
      await app.open("");
      await openBoard(app, "Cena.canvas", [cripta({ teleports: LINKED_CRIPTA }), torre({ teleports: LINKED_TORRE }), hero("")], ["Heroina.md"]);
      await onCripta(page);
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      // His points of the scene in view, hidden ones too (2), drawn.
      await expect.poll(() => page.getByTestId("board-scene-grid").getAttribute("data-teleports")).toBe("2");
      await pickToken(app, phone, "t1");
      await key(page, "ArrowRight");
      // Onto aaaa: at bbbb's place, in Torre, the view centred on it.
      await expect.poll(() => t1(page)).toEqual([1210, 210]);
      await expect(page.getByTestId("board-teleport-said")).toHaveText("Heroina chegou à cena Torre");
      await expect.poll(() => landedAt(app, "t1", 1210, 210), { timeout: 8000 }).toBe("ok");
      await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Torre");
      // The arrival is never a departure: it stays.
      await page.waitForTimeout(300);
      expect(await t1(page)).toEqual([1210, 210]);
      // A plain move from there.
      await key(page, "ArrowDown");
      await expect.poll(() => t1(page)).toEqual([1210, 280]);
    });

    test("a player is drawn only the points she is served, and her token teleported by the room takes her view along", async ({ app, page }) => {
      await app.open("?vault=empty&table=player");
      await page.evaluate(() => {
        const c = window.__harness.campaign;
        c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
        c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
        c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
        window.__harness.emit("campaign-changed", { paths: [] });
        window.__harness.rooms.up = true;
        window.__harness.rooms.shadow = true;
        // Every point as the server holds them (board units): the room teleports her move.
        window.__harness.rooms.teleports = [
          { id: "cripta", rect: [0, 0, 700, 700], points: [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }, { id: "tp-cccccccc", at: [455, 455], to: "tp-dddddddd", shown: false }] },
          { id: "torre", rect: [1000, 0, 1700, 700], points: [{ id: "tp-bbbbbbbb", at: [1245, 245], to: "tp-aaaaaaaa", shown: true }, { id: "tp-dddddddd", at: [1105, 105], to: null, shown: false }] },
        ];
      });
      await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
      await app.emit("sync-status", SYNCED);
      // What the server serves her: the shown points, cut to id, at and shown; no hidden one, no `to`.
      const served = (list) => list.filter((p) => p.shown).map(({ id, at, shown }) => ({ id, at, shown }));
      await openBoard(app, "Mundo/Cena.canvas", [cripta({ teleports: served(LINKED_CRIPTA) }, false), torre({ teleports: served(LINKED_TORRE) }), hero("Mundo/", "Ana")], ["Mundo/Ana.md"]);
      // A table player lands on the board, in Tokens mode, on her token's scene.
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      await expect(page.getByTestId("board-play")).toHaveCount(0);
      await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Cripta");
      await expect
        .poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { room: !!r, shadow: r?.shadow }; }))
        .toEqual({ room: true, shadow: true });
      // Only the points she is served are drawn: one in her scene, never a hidden one.
      await expect.poll(() => page.getByTestId("board-scene-grid").getAttribute("data-teleports")).toBe("1");
      expect(await page.content()).not.toContain("tp-cccccccc");
      expect(await page.content()).not.toContain("tp-dddddddd");
      // Her move onto the shown point: the room puts her token in Torre, and her view follows.
      await pickToken(app, phone, "t1");
      // The game master called her here a moment ago: his note is up.
      await page.evaluate(() => window.__harness.where.summoned("Mundo/Cena.canvas", "cripta", null, "Mundo"));
      const called = page.getByTestId("board-called-note");
      await expect(called).toBeVisible({ timeout: 9000 });
      await key(page, "ArrowRight");
      await expect.poll(() => t1(page), { timeout: 8000 }).toEqual([1210, 210]);
      const arrived = page.getByTestId("board-teleport-said");
      await expect(arrived).toHaveText("Ana chegou à cena Torre");
      // Said under the notes that are up, never over one (the play test of 2026-12-23).
      await expect(arrived).toHaveClass(/is-shown/);
      const lies = await arrived.evaluate((e) => {
        const w = e.getBoundingClientRect();
        const others = [...e.parentElement.children].filter((o) => o !== e).map((o) => o.getBoundingClientRect()).filter((r) => r.height > 2);
        return { width: w.width, notes: others.length, over: others.filter((r) => w.top < r.bottom && w.bottom > r.top && w.left < r.right && w.right > r.left).length };
      });
      expect(lies.width).toBeGreaterThan(100);
      expect(lies.notes).toBeGreaterThan(0);
      expect(lies.over).toBe(0);
      await expect.poll(() => page.getByTestId("board-scene-grid").getAttribute("data-teleports")).toBe("1");
      // Her token at the landing, the view centred on it (decided
      // 2026-11-18: "no teleporte o token deve mover e a tela tb centralizada
      // no token"), though the shadow's version of it is no higher than her
      // move's: the landing from the room wins over the step she asked.
      await expect.poll(() => landedAt(app, "t1", 1210, 210), { timeout: 8000 }).toBe("ok");
      // "Meu token" (the rail's foot) goes to it there, from far away.
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 2000, scrollY: 2000 } }));
      await page.getByTestId("board-rail-mine").click();
      await expect.poll(() => landedAt(app, "t1", 1210, 210), { timeout: 8000 }).toBe("ok");
    });

    test("the game master seeing as a token: only what it sees is drawn, and its teleport takes his view there, centred on it", async ({ app, page }) => {
      // Solo play in a folder of this computer: the host's sight (the
      // harness's, a disc of 120 units round the token).
      await app.open("?vault=empty");
      const gob = { id: "t-gob", type: "file", file: "Goblin.md", x: 490, y: 420, width: 70, height: 70, verso: { token: { size: 1, name: "Goblin" } } };
      await openBoard(app, "Cena.canvas", [cripta({ teleports: LINKED_CRIPTA, vision: {} }), torre({ teleports: LINKED_TORRE, vision: {} }), hero(""), gob], ["Heroina.md", "Goblin.md"]);
      await onCripta(page);
      // Fog mode off (the default, 2026-11-19): he sees every token.
      const layer = page.locator(".board-vision-ghosts");
      await expect(page.locator('[data-testid="board-token"][data-token="t-gob"]')).toBeVisible();
      // Fog mode on (the top bar's switch; on a phone behind its ⋯): a token
      // picked shows only what its player sees. (Jogar left the tokens out of
      // sight undrawn; the board lays the sight's shade over them.)
      const fogMode = page.getByTestId("board-scene-bar-fog-mode");
      if (!(await fogMode.isVisible())) await page.getByTestId("board-scene-bar-more").click();
      await expect(fogMode).toHaveAttribute("aria-pressed", "false");
      await fogMode.click();
      await expect(fogMode).toHaveAttribute("aria-pressed", "true");
      if (phone) await page.keyboard.press("Escape");
      // Seeing as Heroina: her sight drawn.
      await pickToken(app, phone, "t1");
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      // Moved onto the point by someone else (the room's change): his view
      // goes with the token he sees as, centred on it at the landing.
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "t1" ? { ...e, x: 1210, y: 210, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
      });
      await expect.poll(() => landedAt(app, "t1", 1210, 210), { timeout: 8000 }).toBe("ok");
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await expect(page.getByTestId("board-teleport-said")).toHaveText("Heroina chegou à cena Torre");
    });
  });
}
