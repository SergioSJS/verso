// Solo and local play (ADR 0121 item 10, decided 2026-11-18 at the
// maintainer's request, "Deveria funcionar sem servidor"): in a folder of
// this computer with no table, the bar offers "Visão dos tokens" on a scene
// with tokens and no vision, one click writes the scene's vision and the
// party's range. The game master sees everything until he turns fog mode
// on (decided 2026-11-19): then the party's fog, translucent, asked of the
// host with `explore`, every token still drawn; a click on a token in
// Tokens mode shows its sight (its shade over what it does not see); at a
// table none of it is asked (the server's). On the board since Jogar was
// removed (ADR 0124 R7).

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
  test("one click turns token vision on: the scene's vision and the party's darkvision of 12 cells, as one step", async ({ app, page }) => {
    await openBoard(app, [scene(), MAP, ANA, GOB], false);
    // A rare action: behind the bar's ⋯ (2026-11-18).
    await page.getByTestId("board-scene-bar-more").click();
    const on = page.getByTestId("board-scene-bar-vision-on");
    await expect(on).toBeVisible();
    await on.click();
    await expect.poll(async () => (await nodeOf(app, "cena"))?.verso?.scene?.vision).toEqual({});
    const ana = await nodeOf(app, "t-ana");
    expect(ana.verso.token.vision).toEqual({ darkvision: 18 });
    expect(ana.verso.token.party).toBe(true);
    // The goblin has a public name: not the party's, no darkvision given.
    expect((await nodeOf(app, "t-gob")).verso.token.vision).toBeUndefined();
    await page.getByTestId("board-scene-bar-more").click();
    await expect(page.getByTestId("board-scene-bar-vision-on")).toHaveCount(0);
  });

  test("on the board: fog mode off shows everything; on, the party's fog asked with explore and every token drawn; a token picked shows its sight", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA, GOB], false);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    const token = (id) => page.locator(`[data-testid="board-token"][data-token="${id}"]`);
    const ghosts = page.locator(".board-vision-ghosts");
    // No Explorar and no players' sight switch any more: fog mode, off.
    await expect(page.getByTestId("board-scene-bar-explore")).toHaveCount(0);
    await expect(page.getByTestId("board-scene-bar-sight")).toHaveCount(0);
    const fogMode = page.getByTestId("board-scene-bar-fog-mode");
    await expect(fogMode).toHaveAttribute("aria-pressed", "false");
    await expect(token("t-gob")).toBeVisible();
    await page.waitForTimeout(500);
    expect((await calls(page, "board_solo_sight")).filter((a) => a.explore === true)).toEqual([]);
    await fogMode.click();
    await expect(fogMode).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await calls(page, "board_solo_sight")).some((a) => a.explore === true && a.token === null)).toBe(true);
    // Translucent to him: the goblin out of the party's sight still drawn.
    await expect(token("t-ana")).toBeVisible();
    await expect(token("t-gob")).toBeVisible();
    // Only the scene's frame, tokens and fog are sent: never the map's card.
    const sent = JSON.parse((await calls(page, "board_solo_sight")).at(-1).elements).map((e) => e.id).sort();
    expect(sent).toEqual(["cena", "t-ana", "t-gob"]);
    // A click on Ana in Tokens mode: her sight, as her player sees it.
    const at = await app.centerOf("t-ana");
    await page.mouse.click(at.x, at.y);
    await expect(ghosts).toHaveAttribute("data-viewing", "t-ana");
    await expect(page.getByTestId("board-vision-told")).toHaveText(/Visão de Ana|Ana's view/);
    await expect.poll(async () => (await calls(page, "board_solo_sight")).some((a) => a.token === "t-ana" && a.explore === false)).toBe(true);
    // (Jogar left the goblin out of her sight undrawn; the board lays her
    // sight's shade over it.) Esc lets her go: everything again.
    await page.getByTestId("board-tokens-mode").focus();
    await page.keyboard.press("Escape");
    await expect(ghosts).toHaveAttribute("data-viewing", "");
    await expect(token("t-gob")).toBeVisible();
  });

  test("the board in fog mode draws the party's fog, translucent, and its sight's edge along the walls; off draws nothing (2026-11-19)", async ({ app, page }) => {
    // Ana's room closed by a wall at x = 200, inside her range (6 m: 200 px):
    // her sight's edge runs along it, drawn over the wall's own line.
    const walls = { version: 1, segments: [{ id: "w1", line: [200, 0, 200, 400] }] };
    await openBoard(app, [scene({ vision: {}, walls }), MAP, { ...ANA, verso: { token: { size: 1, name: "Ana", party: true, vision: { range: 6 } } } }, GOB], false);
    // The host's sight (the harness's disc) reaching past the wall.
    await page.evaluate(() => (window.__harness.solo.reach = 400));
    const sw = page.getByTestId("board-scene-bar-fog-mode");
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("board-scene-bar-sight")).toHaveCount(0);
    const ghosts = page.locator(".board-vision-ghosts");
    /** The scene layer's pixels: orange ones on the wall's line, and the
     *  alpha far from the party (the goblin's corner). */
    const look = () =>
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
        let wall = 0;
        const wx = (200 + s.scrollX) * z;
        for (let y = 20; y < 180; y += 4) if ([-1, 0, 1].some((k) => isOrange(at(wx + k, (y + s.scrollY) * z)))) wall++;
        return { wall, far: at((620 + s.scrollX) * z, (120 + s.scrollY) * z)[3] };
      });
    await page.waitForTimeout(500);
    expect((await look())?.far ?? 0).toBe(0);
    await sw.click();
    await expect(sw).toHaveAttribute("aria-pressed", "true");
    // The party's fog, asked of the host with no token, explored written.
    await expect.poll(async () => (await calls(page, "board_solo_sight")).some((a) => a.token === null && a.explore === true), { timeout: 8000 }).toBe(true);
    await expect.poll(async () => Number((await ghosts.getAttribute("data-players-fog")) ?? 0), { timeout: 8000 }).toBeGreaterThan(0);
    // Covered for the party, translucent to him: the map reads through it.
    await expect.poll(async () => (await look())?.far ?? 0, { timeout: 8000 }).toBeGreaterThan(100);
    expect((await look())?.far ?? 255).toBeLessThan(200);
    // Along the wall the edge is seen, not hidden under the wall's line.
    await expect.poll(async () => (await look())?.wall ?? 0).toBeGreaterThan(20);
    await sw.click();
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => Number((await ghosts.getAttribute("data-players-fog")) ?? 0)).toBe(0);
    await expect.poll(async () => (await look())?.far ?? 255).toBe(0);
  });

  test("at a table the host's solo sight is never asked: the server is the judge", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA, GOB], true);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    await expect(page.getByTestId("board-scene-bar-explore")).toHaveCount(0);
    // A click on a token there: still nothing asked of this computer.
    const at = await app.centerOf("t-ana");
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(400);
    expect(await calls(page, "board_solo_sight")).toEqual([]);
  });
});
