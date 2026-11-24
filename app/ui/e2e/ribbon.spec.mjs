// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A button hidden from the ribbon has a way back (src/ribbon.ts): the
// gear is never hidden, the status bar says where the others come back
// from, the gear's menu shows them again, and the settings' Appearance
// lists every button with its switch. The file list's toggle (Arquivos)
// stands at the foot, the button right above the gear, on every size of
// computer's window and on the web; the right panel has no ribbon button.
import { expect, test } from "./fixtures.mjs";
import { existsSync, mkdirSync } from "node:fs";

// In the Docker run (scripts/check-e2e.sh) /out/e2e comes back to app/ui/e2e/results.
const SHOTS = existsSync("/out/e2e") ? "/out/e2e/rail" : "/tmp/rail-shots";

test("a hidden ribbon button comes back, and the gear never hides", async ({ app, page }) => {
  await app.open();
  const files = page.locator('.ribbon-item[data-id="quick"]');
  const gear = page.locator('.ribbon-item[data-id="settings"]');
  await files.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Ocultar este botão" }).click();
  await expect(files).toHaveCount(0);
  await expect(page.locator("#status")).toContainText("Ajustes › Aparência");
  // The gear's menu: no "hide", and the hidden one comes back from it.
  await gear.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Ocultar este botão" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: /Mostrar botões ocultos \(1\)/ })).toBeVisible();
  await page.keyboard.press("Escape");
  // Hidden again from the settings, and shown again there.
  await gear.click();
  await page.locator(".settings-nav-item", { hasText: "Aparência" }).click();
  const row = page.locator(".setting", { has: page.locator(".setting-title", { hasText: /^Abrir…$/ }) });
  await expect(row.locator("input")).not.toBeChecked();
  await row.locator(".switch").click();
  await expect(files).toHaveCount(1);
  await expect(page.locator(".setting", { has: page.locator(".setting-title", { hasText: /^Ajustes$/ }) }).locator("input")).toHaveCount(0);
});

test("the file list's toggle is the button right above the gear: it hides and brings back the list, the top has none, the right panel's is gone", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a computer's window");
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open("?frame=mac");
  const files = page.locator('.ribbon-item[data-id="files"]');
  const gear = page.locator('.ribbon-item[data-id="settings"]');
  // Right above the gear: the last button of the column but it, in the foot group.
  const column = await page.locator(".ribbon .ribbon-item").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  expect(column.slice(-2)).toEqual(["files", "settings"]);
  expect(column.indexOf("files"), "not at the top").toBeGreaterThan(0);
  expect(await page.locator(".ribbon-bottom .ribbon-item").first().getAttribute("data-id")).toBe("files");
  const [f, g] = [await files.boundingBox(), await gear.boundingBox()];
  expect(f.y + f.height).toBeLessThanOrEqual(g.y + 1);
  expect(g.y - (f.y + f.height)).toBeLessThan(12);
  // Its name, its keys and its state.
  await expect(files).toHaveAttribute("aria-label", "Arquivos");
  await expect(files).toHaveAttribute("title", /^Arquivos \(.+\)$/);
  await expect(files).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("aside.side")).toBeVisible();
  // Nothing under the traffic lights: the column starts with a real button, below the system's band.
  const top = await page.locator(".ribbon .ribbon-item").first().boundingBox();
  expect(top.y).toBeGreaterThanOrEqual(37);
  try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no place to write */ }
  const rail = async (name) => page.screenshot({ path: `${SHOTS}/${name}-${info.project.name}.png`, clip: { x: 0, y: 0, width: 360, height: 900 } });
  await rail("rail-open");
  await files.click();
  await expect(page.locator("aside.side")).toBeHidden();
  await expect(files).toHaveAttribute("aria-expanded", "false");
  // The way back is still there, in the same place.
  await expect(files).toBeVisible();
  await rail("rail-collapsed");
  await files.click();
  await expect(page.locator("aside.side")).toBeVisible();
  await expect(files).toHaveAttribute("aria-expanded", "true");
  // The keys do the same.
  await app.key("Mod+Alt+ArrowLeft");
  await expect(page.locator("aside.side")).toBeHidden();
  await app.key("Mod+Alt+ArrowLeft");
  await expect(page.locator("aside.side")).toBeVisible();
  // The old foot button, the right panel's, is gone; its toggle, key and palette command are not.
  await expect(page.locator('.ribbon-item[data-id="right"]')).toHaveCount(0);
  await expect(page.locator("#toggle-right")).toBeVisible();
  await app.key("Mod+Alt+ArrowRight");
  await expect(page.locator("#toggle-right")).toHaveAttribute("aria-expanded", "true");
  await app.key("Mod+Alt+ArrowRight");
  await expect(page.locator("#toggle-right")).toHaveAttribute("aria-expanded", "false");
});

test("a ribbon saved before the move had the files button hidden: it comes back at the foot", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a computer's window");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("verso.ribbon", JSON.stringify({ order: ["files", "search", "quick", "right", "settings"], hidden: ["files", "daily"] }));
    }
  });
  await app.open();
  const column = await page.locator(".ribbon .ribbon-item").evaluateAll((bs) => bs.map((b) => b.dataset.id));
  expect(column.slice(-2)).toEqual(["files", "settings"]);
  expect(column).not.toContain("right");
  expect(column).not.toContain("daily");
});
