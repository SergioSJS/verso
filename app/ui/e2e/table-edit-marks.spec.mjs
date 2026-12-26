// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pencil of the notes a player edits, in the file list (ADR 0113 F). It
// went until a reload (2026-12-22) once the list was drawn again, for a note
// made or renamed, and once the server answered anew what the window can do,
// as it does when a lost connection comes back.

import { test, expect } from "./fixtures.mjs";

test("the pencil stays on a player's own note when the list is drawn again and when what the window can do is answered anew", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "the list is in a drawer; the same rows");
  await app.open("?vault=empty&table=player&side=server&role=reader");
  for (const [p, text] of Object.entries({ "Minha.md": "# Minha\n", "Livre.md": "# Livre\n" })) await app.writeOutside(p, text);
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Livre.md", { path: "Livre.md", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Minha.md", { path: "Minha.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.folderChanged(["Minha.md", "Livre.md"], true);
  const pencil = page.locator('#notes li[data-path="Minha.md"] .edit-mark');
  await expect(pencil).toBeVisible();
  await expect(page.locator("#notes .edit-mark")).toHaveCount(1);
  // Another note comes to the folder: the list is drawn again.
  await app.writeOutside("Nova.md", "# Nova\n");
  await page.evaluate(() => window.__harness.campaign.notes.set("Nova.md", { path: "Nova.md", released: true, secret_name: false, grant: { kind: "none" } }));
  await app.folderChanged(["Nova.md"], true);
  await expect(page.locator('#notes li[data-path="Nova.md"]')).toBeVisible();
  await expect(pencil).toBeVisible();
  // The capabilities answered anew.
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    const was = h["capabilities"];
    h["capabilities"] = () => ({ ...was(), latency_ms: 31 });
    window.__asked = 0;
    addEventListener("verso:can-changed", () => window.__asked++);
    dispatchEvent(new CustomEvent("verso:role", { detail: "reader" }));
  });
  await expect.poll(() => page.evaluate(() => window.__asked)).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await expect(pencil).toBeVisible();
  await expect(page.locator("#notes .edit-mark")).toHaveCount(1);
});
