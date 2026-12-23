// A player's doors (decided by the maintainer on 2026-11-22: players see the
// door icons and open or shut an unlocked door with a click, as in every
// VTT). The server tells her the doors she sees — where each icon goes,
// open or shut, locked or not (`table_doors_seen`, played here by the
// harness) —; a click turns one (`table_door_turn`), a locked one is
// refused with words; the table's word that the doors changed makes her
// window ask again.

import { test, expect } from "./fixtures.mjs";

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };

test("a player sees the doors she is told of, opens and shuts one, and is told a locked one is locked", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await app.open("?vault=empty&table=player");
  await page.evaluate((path) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(path, { path, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    window.__harness.doors.seen.set(path, [
      { scene: "cena", wall: "d1", x: 300, y: 200, open: false, locked: false },
      { scene: "cena", wall: "d2", x: 500, y: 200, open: false, locked: true },
    ]);
  }, PATH);
  const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const group = page.getByTestId("board-doors-player");
  const d1 = group.locator('[data-door="d1"]');
  const d2 = group.locator('[data-door="d2"]');
  await expect(d1).toHaveAttribute("data-state", "shut");
  await expect(d2).toHaveAttribute("data-state", "locked");
  // Each icon where the board has the door's middle.
  for (const [loc, x, y] of [[d1, 300, 200], [d2, 500, 200]]) {
    const want = await app.toPage(x, y);
    const b = await loc.boundingBox();
    expect(Math.abs(b.x + b.width / 2 - want.x)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(b.y + b.height / 2 - want.y)).toBeLessThanOrEqual(1.5);
  }
  // Opened, then shut, by a click on its icon (in Tokens mode, by its place).
  const at = await app.toPage(300, 200);
  await page.mouse.click(at.x, at.y);
  await expect(d1).toHaveAttribute("data-state", "open");
  await page.mouse.click(at.x, at.y);
  await expect(d1).toHaveAttribute("data-state", "shut");
  // Locked: said, and still locked.
  const lk = await app.toPage(500, 200);
  await page.mouse.click(lk.x, lk.y);
  await expect(page.getByText(/Esta porta está trancada|This door is locked/).first()).toBeVisible();
  await expect(d2).toHaveAttribute("data-state", "locked");
  // Unlocked a moment ago, her icon not told yet: her click is the server's to
  // answer, and opens it (the review of 2026-12-22).
  await page.evaluate((path) => {
    const h = window.__harness.doors;
    h.seen.set(path, h.seen.get(path).map((d) => (d.wall === "d2" ? { ...d, locked: false } : d)));
  }, PATH);
  await page.mouse.click(lk.x, lk.y);
  await expect(d2).toHaveAttribute("data-state", "open");
  await page.mouse.click(lk.x, lk.y);
  await expect(d2).toHaveAttribute("data-state", "shut");
  // The game master opened it: the table says the doors changed, she asks again.
  await page.evaluate((path) => {
    const h = window.__harness.doors;
    h.seen.set(path, h.seen.get(path).map((d) => (d.wall === "d2" ? { ...d, open: true, locked: false } : d)));
    return h.toldSeen(path);
  }, PATH);
  await expect(d2).toHaveAttribute("data-state", "open");
});

// On a slow device the server's answer comes before the board's layer is
// there to hold the icons: they stood one over the other in its corner until
// the view next moved, or the doors were asked again.
test("doors told before the board's first frame are drawn in their places", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await app.open("?vault=empty&table=player");
  await page.evaluate((path) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(path, { path, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    const doors = [{ scene: "cena", wall: "d1", x: 300, y: 200, open: false, locked: false }];
    // From the board's opening, no frame is drawn before the doors were told.
    const raf = window.requestAnimationFrame.bind(window);
    const held = [];
    let hold = false;
    let asked = 0;
    window.__drawn = () => (asked > 0 && held.length > 0 ? [asked, held.length] : null);
    window.requestAnimationFrame = (cb) => raf((t) => (hold ? held.push(cb) : cb(t)));
    window.addEventListener("keydown", (e) => { if (e.key === "Enter") hold = true; }, true);
    window.__harness.doors.seen.get = () => { asked++; return doors; };
    // Let go: where the icon is at the first frame that has it.
    window.__letGo = () =>
      new Promise((done) => {
        hold = false;
        for (const cb of held.splice(0)) raf(cb);
        const look = () => {
          const b = document.querySelector('[data-testid="board-doors-player"] [data-door="d1"]');
          if (b) done(b.style.transform);
          else raf(look);
        };
        raf(look);
      });
  }, PATH);
  const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await expect.poll(() => page.evaluate(() => window.__drawn())).not.toBeNull();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__letGo())).toMatch(/^translate\(\d+px, \d+px\)/);
});
