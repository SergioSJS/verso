// Solo and local play (ADR 0121 item 10, decided 2026-11-18 at the
// maintainer's request, "Deveria funcionar sem servidor"): in a folder of
// this computer with no table, the bar offers "Visão dos tokens" on a scene
// with tokens and no vision, one click writes the scene's vision and the
// party's range; Jogar opens in Explorar — only what the party sees, the
// goblin out of sight not drawn, the memory asked of the host with
// `explore` — and "Explorar" off shows everything; a click on a token shows
// its sight with the chip; at a table none of it is asked (the server's).

import { test, expect } from "./fixtures.mjs";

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

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 800, height: 400 };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const ANA = { id: "t-ana", type: "file", file: "Mundo/Ana.md", x: 50, y: 50, width: 50, height: 50, verso: { token: { size: 1 } } };
const GOB = { id: "t-gob", type: "file", file: "Mundo/Goblin.md", x: 700, y: 300, width: 50, height: 50, verso: { token: { size: 1, name: "Goblin" } } };

async function openBoard(app, nodes, table) {
  await app.open(`?vault=empty${table ? "&table=owner" : ""}`);
  if (table)
    await app.page.evaluate(() => {
      const c = window.__harness.campaign;
      c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
      window.__harness.emit("campaign-changed", { paths: [] });
    });
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mundo/mapa.png", PNG]);
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  await app.writeOutside("Mundo/Goblin.md", "# Goblin\n");
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", "Mundo/Goblin.md", PATH, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}
const calls = (page, cmd) => page.evaluate((c) => window.__harness.solo.calls.filter(([k]) => k === c).map(([, a]) => a), cmd);
const nodeOf = async (app, id) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === id);

test.describe("solo play in a folder of this computer", () => {
  test("one click turns token vision on: the scene's vision and the party's range of 12 cells, as one step", async ({ app, page }) => {
    await openBoard(app, [scene(), MAP, ANA, GOB], false);
    // A rare action: behind the bar's ⋯ (2026-11-18).
    await page.getByTestId("board-scene-bar-more").click();
    const on = page.getByTestId("board-scene-bar-vision-on");
    await expect(on).toBeVisible();
    await on.click();
    await expect.poll(async () => (await nodeOf(app, "cena"))?.verso?.scene?.vision).toEqual({});
    const ana = await nodeOf(app, "t-ana");
    expect(ana.verso.token.vision).toEqual({ range: 18 });
    expect(ana.verso.token.party).toBe(true);
    // The goblin has a public name: not the party's, no range given.
    expect((await nodeOf(app, "t-gob")).verso.token.vision).toBeUndefined();
    await page.getByTestId("board-scene-bar-more").click();
    await expect(page.getByTestId("board-scene-bar-vision-on")).toHaveCount(0);
  });

  test("Jogar explores: only what the party sees, the goblin out of sight not drawn; Explorar off shows all; a click shows a token's sight", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA, GOB], false);
    await page.getByTestId("board-scene-bar-play").click();
    const play = page.getByTestId("board-play");
    const explore = page.getByTestId("board-play-explore");
    await expect(explore).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await calls(page, "board_solo_sight")).some((a) => a.explore === true && a.token === null)).toBe(true);
    await expect(play.locator('[data-testid="board-play-token"][data-token="t-ana"]')).toBeVisible();
    await expect(play.locator('[data-testid="board-play-token"][data-token="t-gob"]')).toHaveCount(0);
    // Only the scene's frame, tokens and fog are sent: never the map's card.
    const sent = JSON.parse((await calls(page, "board_solo_sight")).at(-1).elements).map((e) => e.id).sort();
    expect(sent).toEqual(["cena", "t-ana", "t-gob"]);
    await explore.click();
    await expect(explore).toHaveAttribute("aria-pressed", "false");
    await expect(play.locator('[data-testid="board-play-token"][data-token="t-gob"]')).toBeVisible();
    const tok = play.locator('[data-testid="board-play-token"][data-token="t-ana"]');
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(play.getByTestId("board-vision-view")).toContainText(/Vendo como Ana|Seeing as Ana/);
    await expect.poll(async () => (await calls(page, "board_solo_sight")).some((a) => a.token === "t-ana" && a.explore === false)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(play.getByTestId("board-vision-view")).toHaveCount(0);
  });

  test("Preparar outlines the party's sight when its switch is on, seen along the walls too, and draws none when it is off (the UX review's I7)", async ({ app, page }) => {
    // Ana's room closed by a wall at x = 200, inside her range (6 m: 200 px):
    // her sight's edge runs along it, drawn over the wall's own line.
    const walls = { version: 1, segments: [{ id: "w1", line: [200, 0, 200, 400] }] };
    await openBoard(app, [scene({ vision: {}, walls }), MAP, { ...ANA, verso: { token: { size: 1, name: "Ana", party: true, vision: { range: 6 } } } }, GOB], false);
    // The host's sight (the harness's disc) reaching past the wall.
    await page.evaluate(() => (window.__harness.solo.reach = 400));
    const sw = page.getByTestId("board-scene-bar-sight");
    await expect(sw).toHaveAttribute("aria-pressed", "true");
    // Asked again with that reach: off and on.
    await sw.click();
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-pressed", "true");
    // The party's outline, asked of the host with no token and nothing written.
    await expect.poll(async () => (await calls(page, "board_solo_sight")).some((a) => a.token === null && a.explore === false), { timeout: 8000 }).toBe(true);
    const ghosts = page.locator(".board-vision-ghosts");
    const drawn = async () => Number((await ghosts.getAttribute("data-sight-shapes")) ?? 0) + Number((await ghosts.getAttribute("data-sight-squares")) ?? 0);
    await expect.poll(drawn, { timeout: 8000 }).toBeGreaterThan(0);
    /** Orange pixels of the board's scene layer: in the room, and on the
     *  wall's own line (where the wall's line is drawn), along it. */
    const orange = () =>
      page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const c = document.querySelector('[data-testid="board-scene-grid"]');
        if (!c) return null;
        const g = c.getContext("2d");
        const dpr = c.width / c.getBoundingClientRect().width;
        const z = s.zoom.value;
        const isOrange = (d) => d[3] > 100 && d[0] > 180 && d[0] - d[2] > 100;
        const at = (sx, sy) => g.getImageData(Math.round(sx * dpr), Math.round(sy * dpr), 1, 1).data;
        let room = 0;
        for (let x = 0; x < 200; x += 3) for (let y = 0; y < 300; y += 3) if (isOrange(at((x + s.scrollX) * z, (y + s.scrollY) * z))) room++;
        let wall = 0;
        const wx = (200 + s.scrollX) * z;
        for (let y = 20; y < 180; y += 4) if ([-1, 0, 1].some((k) => isOrange(at(wx + k, (y + s.scrollY) * z)))) wall++;
        return { room, wall };
      });
    await expect.poll(async () => (await orange())?.room ?? 0, { timeout: 8000 }).toBeGreaterThan(0);
    // Along the wall the edge is seen, not hidden under the wall's line.
    await expect.poll(async () => (await orange())?.wall ?? 0).toBeGreaterThan(20);
    await sw.click();
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await expect.poll(drawn).toBe(0);
  });

  test("at a table the host's solo sight is never asked: the server is the judge", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA, GOB], true);
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await expect(page.getByTestId("board-play-explore")).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(await calls(page, "board_solo_sight")).toEqual([]);
  });
});
