// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The maintainer's phone at the table, 2026-11-22 (poco-1122/40-now.png):
// player Ana, Bia one cell above her — Bia's name and her "PV atuais
// 16/16" were drawn over Ana's token, which lay hidden under another
// player's information. A token's plate (its name, its bars) never lies
// over another token: it goes below its token, else above, else beside,
// else shows the name alone, else nothing; the viewer's own token is
// placed first. And a player reads only the names of the tokens that are
// not hers, never their sheet's values; the game master reads every bar.
// Boxes read from the page against each token's disc, at a phone's and a
// computer's size, for a player and for the game master.

import { test, expect } from "./fixtures.mjs";

const G = 50;
const GRID = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = (n, hp) => `# ${n}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${n}\nhp: ${hp}\nhp_current: ${hp}\n\`\`\`\n`;
const tok = (id, n, cx, cy) => ({ id, type: "file", file: `Mundo/${n}.md`, x: cx * G, y: cy * G, width: G, height: G, verso: { token: { size: 1, name: n } } });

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

/** Where Bia (and the others) stand round Ana, at (10, 8). */
const LAYOUTS = {
  // The maintainer's shot: Bia one cell straight above.
  above: [tok("bia", "Bia", 10, 7)],
  beside: [tok("bia", "Bia", 11, 8)],
  diagonal: [tok("bia", "Bia", 11, 7)],
  // One free cell between them.
  apart: [tok("bia", "Bia", 10, 6)],
  // Every cell round her taken.
  crowd: [tok("bia", "Bia", 10, 7), tok("cid", "Cid", 11, 7), tok("dan", "Dan", 11, 8), tok("eva", "Eva", 11, 9), tok("fil", "Fil", 10, 9), tok("gil", "Gil", 9, 9), tok("hal", "Hal", 9, 8), tok("ivo", "Ivo", 9, 7)],
};

/** A table on a server, the window `who` ("player": Ana, who edits Ana.md
 *  and reads the others; "owner": the game master); a scene with Ana at
 *  (10, 8) and `others` round her. */
async function furnish(app, who, others) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail.help", "1"));
  await app.open(`?vault=empty&table=${who}`);
  const notes = ["Ana", ...others.map((o) => o.verso.token.name)];
  const nodes = [{ id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: G * 20, height: G * 16, verso: { scene: { version: 1, grid: GRID } } }, tok("ana", "Ana", 10, 8), ...others];
  const files = { "Mundo/Cena.canvas": layout({ nodes, edges: [] }) };
  for (const n of notes) files[`Mundo/${n}.md`] = NOTE(n, n === "Ana" ? 20 : 16);
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(files), true);
  await app.page.evaluate((notes) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    for (const n of notes) {
      const p = `Mundo/${n}.md`;
      // Ana's sheet is hers; the others' she reads (the table sees them).
      c.notes.set(p, { path: p, released: true, secret_name: false, grant: n === "Ana" ? { kind: "player", account: "acc-ana" } : { kind: "none" } });
      c.sets.set(p, { whole: "see", rows: new Map(n === "Ana" ? [["acc-ana", "edit"]] : []) });
    }
    window.__harness.emit("campaign-changed", { paths: [] });
  }, notes);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The view at a token side of `px` screen pixels, Ana in its middle. */
async function zoomTo(app, px) {
  await app.page.evaluate(
    ([z, x, y]) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: {} } });
    },
    [px / G, G * 10.5, G * 8.5],
  );
  await app.settledView();
  await app.page.waitForTimeout(400);
}

/** Every token's disc and every plate's drawn parts, from the page. */
function readBoard(page) {
  return page.evaluate(() => {
    const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
    const tokens = [...document.querySelectorAll('.board-card-slot [data-testid="board-token"]')].map((e) => {
      const r = e.getBoundingClientRect();
      return { id: e.dataset.token, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: Math.min(r.width, r.height) / 2, box: box(r) };
    });
    const parts = [];
    for (const p of document.querySelectorAll(".board-token-plate")) {
      if (getComputedStyle(p).visibility === "hidden" || getComputedStyle(p).display === "none") continue;
      for (const e of p.querySelectorAll(".board-play-plate-name, .board-play-plate-bar")) {
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || getComputedStyle(e).display === "none") continue;
        parts.push({ of: p.dataset.tokenPlate, kind: e.classList.contains("board-play-plate-name") ? "name" : "bar", text: e.textContent, ...box(r) });
      }
    }
    return { tokens, parts };
  });
}

/** Whether the box `b` meets the disc `t` (more than half a pixel in). */
const overDisc = (b, t) => {
  const dx = Math.max(b.x - t.cx, 0, t.cx - (b.x + b.w));
  const dy = Math.max(b.y - t.cy, 0, t.cy - (b.y + b.h));
  return Math.hypot(dx, dy) < t.r - 0.5;
};
const meets = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** No plate's part over any token's disc, its own or another's, nor over another plate's part. */
function expectClear({ tokens, parts }, at) {
  for (const p of parts) {
    for (const t of tokens) expect(overDisc(p, t), `${at}: ${p.of}'s ${p.kind} "${p.text}" over ${t.id}'s token`).toBe(false);
    for (const q of parts) if (q !== p && q.of !== p.of) expect(meets(p, q), `${at}: ${p.of}'s ${p.kind} over ${q.of}'s ${q.kind}`).toBe(false);
  }
}

test.beforeEach(async ({}, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
});

for (const who of ["player", "owner"]) {
  const seat = who === "player" ? "player Ana" : "the game master";
  for (const name of ["above", "beside", "diagonal", "apart"]) {
    test(`${seat}, Bia ${name} Ana: no name or bar over a token; Ana's plate under her @layout`, async ({ app, page }) => {
      await furnish(app, who, LAYOUTS[name]);
      for (const px of [40, 60]) {
        await zoomTo(app, px);
        const at = `${name}, tokens of ${px} px`;
        await expect(page.locator('.board-token-plate[data-token-plate="ana"] .board-play-plate-name')).toHaveText("Ana");
        await expect(page.locator('.board-token-plate[data-token-plate="bia"] .board-play-plate-name')).toHaveText("Bia");
        const seen = await readBoard(page);
        expectClear(seen, at);
        // Ana's own plate where it always was: under her, her name and her bar.
        const ana = seen.tokens.find((t) => t.id === "ana");
        const mine = seen.parts.filter((p) => p.of === "ana");
        expect(mine.map((p) => p.kind), at).toEqual(["name", "bar"]);
        for (const p of mine) {
          expect(p.y, `${at}: Ana's ${p.kind} under her`).toBeGreaterThanOrEqual(ana.cy + ana.r - 0.5);
          expect(Math.abs(p.x + p.w / 2 - ana.cx), `${at}: Ana's ${p.kind} centred under her`).toBeLessThanOrEqual(1);
        }
        const bias = seen.parts.filter((p) => p.of === "bia").map((p) => p.kind);
        // A player reads only Bia's name; the game master reads her bar too.
        expect(bias, at).toEqual(who === "player" ? ["name"] : ["name", "bar"]);
      }
      if (who === "player") await expect(page.locator('.board-token-plate[data-token-plate="bia"] [data-testid="board-token-plate-bar"]')).toHaveCount(0);
    });
  }

  test(`${seat}, Ana with a token on every side: no name or bar over a token @layout`, async ({ app, page }) => {
    await furnish(app, who, LAYOUTS.crowd);
    for (const px of [40, 60]) {
      await zoomTo(app, px);
      await expect(page.locator('.board-token-plate[data-token-plate="ana"]')).toHaveCount(1);
      expectClear(await readBoard(page), `the crowd, tokens of ${px} px`);
    }
  });
}
