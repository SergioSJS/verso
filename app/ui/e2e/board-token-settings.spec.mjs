// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The maintainer's requests of 2026-11-18 (testing 2a3595ed), against the
// harness:
// - A: a token hidden from the players shows the game master an eye-slash
//   badge and a dimmed ring, on the board and in Jogar; a player's window
//   has neither the token nor any badge;
// - C: every button of "Ajustes do token" is an icon with its words, and
//   has an accessible name;
// - F: the token's bar is the tracker chosen in its settings, named by the
//   tracker's own name (the HUD's pill, Jogar's plate, the token's name for
//   a screen reader); "Nenhuma" takes the bar away; a second, small bar;
//   the choice written as `verso.token.tracker` / `tracker2`;
// - "Mover livre" in the token's ⋯ in Jogar, the game master's, its state
//   shown; not in Preparar's ⋯.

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
// Three trackers: Vida (health), Estresse (stress), Relógio (clock).
const SHEET = "---\ntipo: personagem\n---\n# Feiticeira\n\n```statblock\nlayout: facts-trackers\nname: Feiticeira\nhealth: 5\nhealth_max: 8\nstress: 2\nstress_max: 6\nclock: 1\nclock_size: 4\n```\n";
const GOB = "---\ntipo: criatura\n---\n# Zqgoblin\n";

const board = (dir) => ({
  nodes: [
    GROUP,
    { id: "t1", type: "file", file: `${dir}Feiticeira.md`, x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Feiticeira" } } },
    { id: "zqhidden", type: "file", file: `${dir}Goblin.md`, x: 420, y: 140, width: 70, height: 70, verso: { token: { size: 1 }, secret: true } },
  ],
  edges: [],
});

async function openBoard(app, dir = "") {
  await app.writeOutside(`${dir}Feiticeira.md`, SHEET);
  await app.writeOutside(`${dir}Goblin.md`, GOB);
  await app.writeOutside(`${dir}Cena.canvas`, layout(board(dir)));
  await app.folderChanged([`${dir}Feiticeira.md`, `${dir}Goblin.md`, `${dir}Cena.canvas`], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

async function furnishTable(app, who) {
  await app.open(`?vault=empty&table=${who}`);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Feiticeira.md", { path: "Mundo/Feiticeira.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

const tokenNode = async (app, file, id) => JSON.parse(await app.file(file)).nodes.find((n) => n.id === id)?.verso?.token ?? null;

/** A click on a token on the board (Preparar): its HUD. */
async function pick(app, page, id) {
  const c = await app.centerOf(id);
  await page.mouse.click(c.x, c.y);
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
}

async function openSettings(app, page, id) {
  await pick(app, page, id);
  await page.getByTestId("board-token-panel-menu").click();
  await page.getByTestId("board-token-panel-settings").click();
  const dialog = page.getByTestId("board-token-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("A: a token hidden from the players", () => {
  test("the game master sees its badge on the board and in Jogar; hiding one from the HUD shows it", async ({ app, page }) => {
    await furnishTable(app, "owner");
    await openBoard(app, "Mundo/");
    const hidden = page.locator('[data-testid="board-token"][data-token="zqhidden"]');
    await expect(hidden).toHaveClass(/is-hidden/);
    await expect(hidden.getByTestId("board-token-hidden")).toBeVisible();
    await expect(hidden).toHaveAttribute("aria-label", /escondido dos jogadores/);
    // Not by colour alone: the eye-slash badge, a shape, alone; no dashed
    // ring and the face not dimmed (one ring round a token, 2026-11-19).
    // (Its ::after is its one ring since the gate of 2026-11-19: never dashed.)
    expect(await hidden.evaluate((e) => [getComputedStyle(e, "::after").borderTopStyle, getComputedStyle(e, "::after").outlineStyle].includes("dashed"))).toBe(false);
    expect(await hidden.locator(":is(.board-token-picture, .board-token-initials)").first().evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
    const shown = page.locator('[data-testid="board-token"][data-token="t1"]');
    await expect(shown.getByTestId("board-token-hidden")).toHaveCount(0);
    // The HUD's eye hides t1: its badge comes.
    await pick(app, page, "t1");
    await page.getByTestId("board-token-panel-hide").click();
    await expect(shown.getByTestId("board-token-hidden")).toBeVisible();
    await page.getByTestId("board-token-panel-hide").click();
    await expect(shown.getByTestId("board-token-hidden")).toHaveCount(0);
    await page.keyboard.press("Escape");
    // In Jogar the same badge, on the token itself.
    await page.getByTestId("board-scene-bar-play").click();
    const play = page.getByTestId("board-play");
    await expect(play).toBeVisible();
    const inPlay = play.locator('[data-testid="board-play-token"][data-token="zqhidden"]');
    await expect(inPlay.getByTestId("board-token-hidden")).toBeVisible();
    await expect(play.locator('[data-testid="board-play-token"][data-token="t1"]').getByTestId("board-token-hidden")).toHaveCount(0);
  });

  // The harness does not run the server's cut for the board under Jogar
  // (board_sight, tested in Rust and e2e-server): the player's Jogar is
  // read, as board-play-mode.spec.mjs reads it, and no badge anywhere —
  // the badge is the game master's, whatever a window holds.
  test("a player's window has neither the hidden token nor any badge", async ({ app, page }) => {
    await furnishTable(app, "player");
    await openBoard(app, "Mundo/");
    const play = page.getByTestId("board-play");
    await expect(play).toBeVisible({ timeout: 10_000 });
    await expect(play.locator('[data-testid="board-play-token"][data-token="t1"]')).toBeVisible();
    await expect(play.locator('[data-token="zqhidden"]')).toHaveCount(0);
    await expect(page.getByTestId("board-token-hidden")).toHaveCount(0);
    await expect(page.locator(".board-token.is-hidden")).toHaveCount(0);
    const html = await play.evaluate((e) => e.outerHTML);
    for (const w of ["zqhidden", "Zqgoblin"]) expect(html).not.toContain(w);
    expect(await page.evaluate(() => document.body.outerHTML)).not.toContain("escondido dos jogadores");
  });
});

test.describe("C and F: the token's settings", () => {
  test("every button is an icon with its words and an accessible name", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    const dialog = await openSettings(app, page, "t1");
    const buttons = dialog.getByRole("button");
    const n = await buttons.count();
    expect(n).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < n; i++) {
      const b = buttons.nth(i);
      await expect(b.locator("svg.vtt-ico")).toHaveCount(1);
      await expect(b.locator(".vtt-btn-text")).not.toHaveText("");
      expect((await b.evaluate((e) => e.textContent ?? "")).trim().length).toBeGreaterThan(0);
    }
    for (const name of ["Aplicar", "Cancelar", "Voltar a ser um cartão", "Escolher imagem…"]) await expect(dialog.getByRole("button", { name, exact: true })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(dialog).toBeHidden();
  });

  test("the bar: the first tracker by default, Estresse chosen, a second bar, Nenhuma; each named by its tracker", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    const token = page.locator('[data-testid="board-token"][data-token="t1"]');
    // By default: the sheet's first tracker, Vida.
    await expect(token).toHaveAttribute("data-bar", "health");
    await expect(token).toHaveAttribute("aria-label", /Vida: 5 de 8/);

    let dialog = await openSettings(app, page, "t1");
    const pickBar = dialog.getByTestId("board-token-bar-key");
    await expect(pickBar).toHaveAccessibleName("Barra");
    await expect(pickBar.locator("option")).toHaveText(["Vida", "Estresse", "Relógio", "Nenhuma"]);
    await expect(pickBar).toHaveValue("health");
    await pickBar.selectOption({ label: "Estresse" });
    await dialog.getByTestId("board-token-apply").click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => tokenNode(app, "Cena.canvas", "t1"), { timeout: 8000 }).toEqual({ size: 1, name: "Feiticeira", tracker: "stress" });
    await expect(token).toHaveAttribute("data-bar", "stress");
    await expect(token).toHaveAttribute("aria-label", /Estresse: 2 de 6/);
    // The HUD's pill names it and steps it.
    await pick(app, page, "t1");
    await expect(page.getByTestId("board-token-panel-label")).toHaveText("Estresse");
    await expect(page.getByTestId("board-token-panel-value")).toHaveText("2 / 6");
    await page.getByTestId("board-token-panel-more").click();
    await expect.poll(async () => (await app.file("Feiticeira.md")).includes("stress: 3"), { timeout: 8000 }).toBe(true);
    expect(await app.file("Feiticeira.md")).toContain("health: 5");
    // The folder's watcher, as the app's tells the board (the harness does not).
    await app.folderChanged(["Feiticeira.md"]);
    await expect(page.getByTestId("board-token-panel-value")).toHaveText("3 / 6");
    await page.keyboard.press("Escape");

    // A second, small bar: Relógio.
    dialog = await openSettings(app, page, "t1");
    const pickBar2 = dialog.getByTestId("board-token-bar2-key");
    await expect(pickBar2.locator("option")).toHaveText(["Nenhuma", "Vida", "Relógio"]);
    await pickBar2.selectOption({ label: "Relógio" });
    await dialog.getByTestId("board-token-apply").click();
    await expect.poll(() => tokenNode(app, "Cena.canvas", "t1"), { timeout: 8000 }).toEqual({ size: 1, name: "Feiticeira", tracker: "stress", tracker2: "clock" });
    // On the board the bars are the plate's, under the token (2026-11-19).
    await expect(page.locator('[data-testid="board-token-plate"][data-token-plate="t1"]').getByTestId("board-token-plate-bar2")).toBeVisible();
    await expect(token).toHaveAttribute("aria-label", /Estresse: 3 de 6, Relógio: 1 de 4/);
    // In Jogar the plate names both trackers.
    await page.keyboard.press("Escape");
    await page.getByTestId("board-scene-bar-play").click();
    const play = page.getByTestId("board-play");
    const tok = play.locator('[data-testid="board-play-token"][data-token="t1"]');
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(play.locator('[data-testid="board-play-plate-bar"][data-bar="stress"]')).toContainText("Estresse 3/6");
    await expect(play.locator('[data-testid="board-play-plate-bar2"][data-bar="clock"]')).toContainText("Relógio 1/4");
    await page.keyboard.press("Escape");
    await page.getByTestId("board-play-prepare").click();
    await expect(play).toBeHidden();

    // Nenhuma: no bar on the token, none in the HUD, the players' bar off with it.
    dialog = await openSettings(app, page, "t1");
    await dialog.getByTestId("board-token-bar-key").selectOption({ label: "Nenhuma" });
    await expect(dialog.getByTestId("board-token-bar2-key")).toBeDisabled();
    await expect(dialog.getByTestId("board-token-bar")).toBeDisabled();
    await dialog.getByTestId("board-token-apply").click();
    await expect.poll(() => tokenNode(app, "Cena.canvas", "t1"), { timeout: 8000 }).toEqual({ size: 1, name: "Feiticeira", tracker: false });
    await expect(page.locator('[data-testid="board-token-plate"][data-token-plate="t1"]').getByTestId("board-token-plate-bar")).toHaveCount(0);
    await expect(token).not.toHaveAttribute("aria-label", /Estresse|Vida|Relógio/);
    await pick(app, page, "t1");
    await expect(page.getByTestId("board-token-panel-value")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Back to Vida, the first: nothing written for it.
    dialog = await openSettings(app, page, "t1");
    await dialog.getByTestId("board-token-bar-key").selectOption({ label: "Vida" });
    await dialog.getByTestId("board-token-apply").click();
    await expect.poll(() => tokenNode(app, "Cena.canvas", "t1"), { timeout: 8000 }).toEqual({ size: 1, name: "Feiticeira" });
    await expect(token).toHaveAttribute("data-bar", "health");
  });
});

test.describe("Mover livre in the token's ⋯", () => {
  test("in Jogar the game master's ⋯ has it, its state shown; Preparar's has not", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await pick(app, page, "t1");
    await page.getByTestId("board-token-panel-menu").click();
    await expect(page.getByTestId("board-token-panel-menu-list")).toBeVisible();
    await expect(page.getByTestId("board-token-panel-free")).toHaveCount(0);
    await page.getByTestId("board-token-panel-menu").click();
    await expect(page.getByTestId("board-token-panel-menu-list")).toHaveCount(0);
    await page.getByTestId("board-scene-bar-play").click();
    const play = page.getByTestId("board-play");
    const tok = play.locator('[data-testid="board-play-token"][data-token="t1"]');
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await play.getByTestId("board-token-panel-menu").click();
    const free = play.getByTestId("board-token-panel-free");
    await expect(free).toHaveAttribute("role", "menuitemcheckbox");
    await expect(free).toHaveAttribute("aria-checked", "false");
    await expect(free).toContainText("Mover livre");
    await expect(free).toContainText("desligado");
    await expect(free.locator("svg.vtt-ico")).toHaveCount(1);
    await free.click();
    await expect(play.getByTestId("board-token-panel-menu-list")).toHaveCount(0);
    await expect(page.locator("#status")).toContainText("Mover livre: ligado");
    await play.getByTestId("board-token-panel-menu").click();
    await expect(play.getByTestId("board-token-panel-free")).toHaveAttribute("aria-checked", "true");
    await expect(play.getByTestId("board-token-panel-free")).toContainText("ligado");
    // Off again (this window's switch, never written).
    await play.getByTestId("board-token-panel-free").click();
    await play.getByTestId("board-token-panel-menu").click();
    await expect(play.getByTestId("board-token-panel-free")).toHaveAttribute("aria-checked", "false");
  });
});
