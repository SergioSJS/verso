// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The room the frame leaves to the work (ADR 0076, the maintainer's
// decisions of 2026-11-20 on the space audit): at six window sizes, light
// and dark, a note, a board and (at 1440) a split of the two, measured as
// the audit measured them — a point every 8 px and what is on top there —
// and pictured. The measures are kept beside the pictures (e2e/space.mjs);
// the spec fails when the useful share falls under the audit's floor.

import { test, expect } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";
import { faults, keep, measure, outDir } from "./space.mjs";

const SIZES = [[1920, 1080], [1440, 900], [1180, 760], [900, 700], [768, 1024], [390, 844]];
/** The audit's "with the proposal" share of a note's text and of a board's
 *  map, a point or two under (the harness's demo note and board are not
 *  the QA server's, and the sampling's error is about half a point); the
 *  phone's board waits for its scene bar's own merge (ADR 0124). */
const FLOOR = process.env.SPACE_BASELINE ? {} : {
  note: { 1920: 42, 1440: 55, 1180: 59, 900: 80, 768: 80, 390: 74 },
  board: { 1920: 73, 1440: 65, 1180: 59, 900: 80, 768: 80, 390: 78 },
};

/** A long note with no properties, as the audit's "Comece aqui". */
const NOTE = ["# Mesa de teste", "", ...Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1}: a mesa se reúne, o mestre descreve a cripta e cada jogadora diz o que a sua personagem faz, uma de cada vez, até a cena acabar.\n`)].join("\n");

async function shot(page, name) {
  await page.screenshot({ path: `${outDir()}/${name}.png` });
}

for (const [w, h] of SIZES) {
  test(`the frame leaves the work its room at ${w}×${h}, light and dark`, async ({ app, page }, info) => {
    test.skip(info.project.name !== "chromium", "measured once, in one engine");
    test.setTimeout(120_000);
    // The audit's floor is of the window with the bar of a single tab
    // hidden: a setting since 2026-12-10, the bar itself taking one row.
    await page.addInitScript(() => {
      if (!localStorage.getItem("verso.settings")) localStorage.setItem("verso.settings", JSON.stringify({ hideOneTab: true }));
    });
    const out = {};
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: w, height: h });
      // A note of the demo vault.
      await app.open();
      await app.writeOutside("Comece aqui.md", NOTE);
      await app.folderChanged(["Comece aqui.md"], true);
      await app.quickOpen("Comece aqui");
      await expect(page.locator(".pane.focused div.preview")).toBeVisible();
      await page.waitForTimeout(400);
      out[`note-${scheme}`] = await measure(page);
      out[`note-${scheme}`].faults = await faults(page);
      await shot(page, `note-${w}-${scheme}`);
      // A board with a scene, the game master's, the rail on.
      await furnish(app, { seat: "owner" });
      await page.waitForTimeout(400);
      out[`board-${scheme}`] = await measure(page);
      out[`board-${scheme}`].faults = await faults(page);
      await shot(page, `board-${w}-${scheme}`);
      // Focus mode (item 7), where the audit measured it.
      if (scheme === "light" && (w === 1440 || w === 1180)) {
        await app.key("Mod+Shift+f");
        await page.waitForTimeout(400);
        out["board-focus"] = await measure(page);
        out["board-focus"].faults = await faults(page);
        await shot(page, `board-${w}-focus`);
        await app.key("Mod+Shift+f");
      }
      if (w === 1440) {
        await app.key("Mod+\\");
        await app.quickOpen("Pista");
        await expect(page.locator(".pane.focused .note-title")).toBeVisible();
        await page.waitForTimeout(400);
        out[`split-${scheme}`] = await measure(page);
        out[`split-${scheme}`].faults = await faults(page);
        await shot(page, `split-${w}-${scheme}`);
      }
    }
    keep(`space-${w}x${h}`, out);
    // Nothing of the chrome covered, cut or laid over another, on the painted pixels.
    for (const [view, m] of Object.entries(out)) expect(m.faults, `${view} at ${w}`).toEqual([]);
    const floor = FLOOR;
    if (floor.note) expect(out["note-light"].useful, `a note's text at ${w}`).toBeGreaterThanOrEqual(floor.note[w]);
    if (floor.board) expect(out["board-light"].useful, `a board's map at ${w}`).toBeGreaterThanOrEqual(floor.board[w]);
  });
}

// As the window comes, the tab bar shown: nothing covered, cut or laid over another.
test("with the bar of a single tab shown, nothing of the frame covers another part", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "measured once, in one engine");
  test.setTimeout(120_000);
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await app.open();
    await app.writeOutside("Comece aqui.md", NOTE);
    await app.folderChanged(["Comece aqui.md"], true);
    await app.quickOpen("Comece aqui");
    await expect(page.locator(".pane.focused div.preview")).toBeVisible();
    await page.waitForTimeout(400);
    expect(await faults(page), `a note at ${w}`).toEqual([]);
    await furnish(app, { seat: "owner" });
    await page.waitForTimeout(400);
    expect(await faults(page), `a board at ${w}`).toEqual([]);
  }
});
