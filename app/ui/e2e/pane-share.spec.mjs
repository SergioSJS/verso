// A pane's share of the window, as the dividers leave it (the maintainer,
// 2026-12-10): the narrow pane of two, left alone, kept its narrow width with
// the rest of the window empty and no divider left to pull.

import { test, expect } from "./fixtures.mjs";

const width = (loc) => loc.evaluate((e) => e.getBoundingClientRect().width);
const height = (loc) => loc.evaluate((e) => e.getBoundingClientRect().height);

/** Two panes side by side, the first dragged down to a narrow one. */
const narrowFirst = async (app, page) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
  await app.quickOpen("01 - Guia");
  await app.key("Mod+\\");
  await expect(page.locator(".pane")).toHaveCount(2);
  const room = await width(page.locator(".panes"));
  const d = await page.locator(".panes .divider.row").boundingBox();
  await page.mouse.move(d.x + d.width / 2, d.y + 300);
  await page.mouse.down();
  await page.mouse.move(d.x - room * 0.3, d.y + 300, { steps: 6 });
  await page.mouse.up();
  expect(await width(page.locator(".pane").first())).toBeLessThan(room * 0.3);
  return room;
};

const closePane = async (page, pane) => {
  await pane.locator(".pane-fold").filter({ visible: true }).click();
  await page.locator(".menu:not([hidden])").getByRole("menuitem", { name: "Fechar painel" }).click();
};

test("the narrow pane of two takes the whole room when the wide one closes", async ({ app, page }) => {
  const room = await narrowFirst(app, page);
  await closePane(page, page.locator(".pane").last());
  const panes = page.locator(".pane");
  await expect(panes).toHaveCount(1);
  await expect.poll(() => width(panes)).toBeGreaterThan(room - 2);
  // Split again, the two start even and the divider moves them.
  await app.key("Mod+\\");
  await expect(panes).toHaveCount(2);
  const before = await width(panes.first());
  expect(Math.abs(before - room / 2)).toBeLessThan(8);
  await page.locator(".panes .divider.row").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => width(panes.first())).toBeGreaterThan(before + 15);
});

test("a narrow pane fills the window maximized, and is narrow again restored", async ({ app, page }) => {
  const room = await narrowFirst(app, page);
  const first = page.locator(".pane").first();
  const narrow = await width(first);
  await first.locator(".pane-fold").filter({ visible: true }).click();
  await page.locator(".menu:not([hidden])").getByRole("menuitem", { name: "Maximizar painel" }).click();
  await expect(page.locator(".panes")).toHaveClass(/maximized/);
  await expect.poll(() => width(first)).toBeGreaterThan(room - 2);
  await first.locator(".pane-restore").filter({ visible: true }).click();
  await expect.poll(async () => Math.abs((await width(first)) - narrow)).toBeLessThan(2);
});

test("on a window as narrow as a phone's, the pane in sight fills it", async ({ app, page }) => {
  await narrowFirst(app, page);
  await page.locator(".pane").first().locator(".tab").first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  const seen = page.locator(".pane").filter({ visible: true });
  await expect(seen).toHaveCount(1);
  const room = await width(page.locator(".panes"));
  await expect.poll(() => width(seen)).toBeGreaterThan(room - 2);
});

test("what is left of a split keeps the split's place and share", async ({ app, page }) => {
  const room = await narrowFirst(app, page);
  const panes = page.locator(".pane");
  const narrow = await width(panes.first());
  // The wide pane is divided in two rows, and its upper one closed.
  await app.command("Dividir abaixo");
  await expect(panes).toHaveCount(3);
  expect(Math.abs((await width(panes.first())) - narrow)).toBeLessThan(2);
  await closePane(page, panes.nth(1));
  await expect(panes).toHaveCount(2);
  expect(Math.abs((await width(panes.first())) - narrow)).toBeLessThan(2);
  expect(await width(panes.last())).toBeGreaterThan(room - narrow - 12);
  const tall = await height(page.locator(".panes"));
  expect(await height(panes.last())).toBeGreaterThan(tall - 2);
});
