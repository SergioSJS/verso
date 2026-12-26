// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A new token's public name (ADR 0121 Q12, decided by the maintainer
// 2026-11-18), against the harness: at a table, the game master drops a
// note a player edits (Ana's sheet, Bia edits it) on a scene as a token, and
// its public name is the note's name; a note no player edits (Goblin) gets
// none. Cleared in "Ajustes do token", the name stays clear: applied again,
// and with the board read again.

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } };
const FILES = ["Mundo/Ana.md", "Mundo/Goblin.md", "Mundo/Cena.canvas"];

async function furnish(app) {
  const page = app.page;
  await app.open("?vault=empty&table=owner");
  await app.writeOutside("Mundo/Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
  await app.writeOutside("Mundo/Goblin.md", "---\ntipo: criatura\n---\n# Goblin\n");
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes: [SCENE], edges: [] }));
  await app.folderChanged(FILES, true);
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    const set = (whole, rows) => ({ whole, rows: new Map(rows) });
    c.sets.set("Mundo", set("see", []));
    // Bia edits Ana's sheet; nobody but the game master edits the goblin.
    c.sets.set("Mundo/Ana.md", set("see", [["acc-bia", "edit"]]));
    for (const path of ["Mundo/Ana.md", "Mundo/Goblin.md", "Mundo/Cena.canvas"]) c.notes.set(path, { path, released: true, audience: { kind: "table" }, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.folderChanged(FILES, true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const folder = page.locator('#notes summary[data-folder="Mundo"]');
  if ((await folder.getAttribute("aria-expanded")) !== "true") await folder.click();
}

/** A note dragged from the file tree onto the board at (x, y), made a token. */
async function dropToken(app, page, path, x, y) {
  const row = page.locator(`#notes li[data-path="${path}"]`);
  await row.scrollIntoViewIfNeeded();
  const from = await row.boundingBox();
  const to = await app.toPage(x, y);
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  const ask = page.getByRole("dialog", { name: "Token ou cartão?" });
  await expect(ask).toBeVisible();
  await expect(page.getByTestId("board-drop-ask-token")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(ask).toBeHidden();
}

const tokensOf = async (app, file) => JSON.parse(await app.file("Mundo/Cena.canvas")).nodes.filter((n) => n.file === file);

async function openSettings(app, page, id) {
  // Tokens mode (ADR 0124): a right click opens the token's HUD.
  const c = await app.centerOf(id);
  await page.mouse.click(c.x, c.y, { button: "right" });
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
  await page.getByTestId("board-token-panel-menu").click();
  await page.getByTestId("board-token-panel-settings").click();
  const dialog = page.getByTestId("board-token-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("a token of a note a player edits takes its name as the public name; a monster's none; cleared, it stays clear", async ({ app, page }) => {
  await furnish(app);
  await dropToken(app, page, "Mundo/Ana.md", 245, 245);
  await expect.poll(async () => (await tokensOf(app, "Mundo/Ana.md")).map((n) => n.verso?.token ?? null), { timeout: 8000 }).toEqual([{ size: 1, name: "Ana", number: 1 }]);
  await dropToken(app, page, "Mundo/Goblin.md", 455, 455);
  await expect.poll(async () => (await tokensOf(app, "Mundo/Goblin.md")).map((n) => n.verso?.token ?? null), { timeout: 8000 }).toEqual([{ size: 1, number: 1 }]);

  // Cleared by the game master in Ajustes do token: written with no name.
  const [ana] = await tokensOf(app, "Mundo/Ana.md");
  let dialog = await openSettings(app, page, ana.id);
  await expect(dialog.getByTestId("board-token-name")).toHaveValue("Ana");
  await dialog.getByTestId("board-token-name").fill("");
  await dialog.getByTestId("board-token-apply").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await tokensOf(app, "Mundo/Ana.md"))[0].verso.token, { timeout: 8000 }).toEqual({ size: 1, number: 1 });

  // Applied again: still clear, never filled again.
  await page.keyboard.press("Escape");
  dialog = await openSettings(app, page, ana.id);
  await expect(dialog.getByTestId("board-token-name")).toHaveValue("");
  await dialog.getByTestId("board-token-apply").click();
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(600);
  expect((await tokensOf(app, "Mundo/Ana.md"))[0].verso.token).toEqual({ size: 1, number: 1 });

  // The board read again (another note, then the board): still clear.
  await page.keyboard.press("Escape");
  await app.quickOpen("Goblin");
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  dialog = await openSettings(app, page, ana.id);
  await expect(dialog.getByTestId("board-token-name")).toHaveValue("");
  await page.keyboard.press("Escape");
  expect((await tokensOf(app, "Mundo/Ana.md"))[0].verso.token).toEqual({ size: 1, number: 1 });
});

// The gate of 2026-11-18: a note the table only READS, though its grant says
// "group" (an older or stale answer), gets no public name: only who edits it
// (`edits`) fills one, or the file name would be made public by accident.
test("a note the table only reads gets no public name, whatever its grant says", async ({ app, page }) => {
  await furnish(app);
  await app.writeOutside("Mundo/Orc.md", "---\ntipo: criatura\n---\n# Orc\n");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.sets.set("Mundo/Orc.md", { whole: "see", rows: new Map() });
    c.notes.set("Mundo/Orc.md", { path: "Mundo/Orc.md", released: true, audience: { kind: "table" }, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.folderChanged(["Mundo/Orc.md"], true);
  await dropToken(app, page, "Mundo/Orc.md", 455, 245);
  await expect.poll(async () => (await tokensOf(app, "Mundo/Orc.md")).map((n) => n.verso?.token ?? null), { timeout: 8000 }).toEqual([{ size: 1, number: 1 }]);
});

// The gate of 2026-11-18 (f07): a player who does not see Bia's sheet saw
// her token as "B", though `Bia token.png` was in her own tree. A token of
// a note a player edits is made with its token-image as its public picture
// too (the player is served only the public face, never the note's).
test("a token of a note a player edits takes its token-image as the public picture", async ({ app, page }) => {
  await furnish(app);
  await app.writeOutside("Mundo/Bia.md", '---\ntoken-image: "[[Bia token.png]]"\n---\n# Bia\n');
  await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 40;
    c.getContext("2d").fillRect(0, 0, 20, 20);
    const b = atob(c.toDataURL("image/png").split(",")[1]);
    window.__harness.core.put("Mundo/Bia token.png", Uint8Array.from(b, (ch) => ch.charCodeAt(0)));
    const h = window.__harness.campaign;
    h.sets.set("Mundo/Bia.md", { whole: "none", rows: new Map([["acc-bia", "edit"]]) });
    h.notes.set("Mundo/Bia.md", { path: "Mundo/Bia.md", released: true, audience: { kind: "players", accounts: ["acc-bia"] }, secret_name: false, grant: { kind: "player", account: "acc-bia" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.folderChanged(["Mundo/Bia.md", "Mundo/Bia token.png"], true);
  await dropToken(app, page, "Mundo/Bia.md", 455, 245);
  await expect
    .poll(async () => (await tokensOf(app, "Mundo/Bia.md")).map((n) => n.verso?.token ?? null), { timeout: 8000 })
    .toEqual([{ size: 1, name: "Bia", image: "Mundo/Bia token.png", number: 1 }]);
});
