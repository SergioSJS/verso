// The table joined again (ADR 0107): a setting changed, the folder shown
// again, the role told — each makes the window leave its table and join it
// anew. Two of them close together must still end at the table: the leave
// of the first must not land after the join of the second. Found with a
// player turning "Dados 3D" on in a browser: the next roll was refused
// with "join the table first", and stayed so.

import { test, expect } from "./fixtures.mjs";

async function serve(app, page, role) {
  await app.open();
  await app.writeOutside("Diario.md", "# Diário\n");
  await app.folderChanged(["Diario.md"], true);
  await page.evaluate((r) => {
    const t = window.__harness.table;
    t.role = r;
    t.up = true;
  }, role);
}

async function openTable(page) {
  if ((page.viewportSize()?.width ?? 1500) <= 760) await page.locator(".bar-right").click();
  else await page.evaluate(() => document.body.classList.remove("no-right"));
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  const view = page.locator(".table-view");
  await expect(view.locator(".table-compose")).toBeVisible();
  return view;
}

for (const role of ["owner", "editor", "reader"]) {
  test(`two rejoins close together leave the window at the table (${role})`, async ({ app, page }) => {
    await serve(app, page, role);
    const view = await openTable(page);
    const entries = view.locator(".table-log .table-entry");
    const before = await entries.count();
    // A setting changed twice in a row: each change rejoins.
    await page.evaluate(() => {
      dispatchEvent(new Event("verso:features-changed"));
      dispatchEvent(new Event("verso:features-changed"));
    });
    await expect(view.locator(".table-compose")).toBeVisible();
    const field = view.getByRole("textbox", { name: "Mensagem para a mesa" });
    await field.fill("/r 1d6");
    await field.press("Enter");
    await expect(entries).toHaveCount(before + 1);
    await expect(view).not.toContainText("join the table first");
  });
}

// The iPad at a table (2026-12-23): the server went away for some seconds and
// came back, and the log stood at its first messages with "18 novas
// mensagens", all read before. Its scroll event comes a frame after it was put
// at its end; the initiative drawn above it meanwhile had taken its height.
test("a log that lost height is still at its end, and what comes next is seen", async ({ app, page }) => {
  await serve(app, page, "editor");
  await page.evaluate(() => {
    const t = window.__harness.table;
    for (let i = 0; i < 40; i++) t.say("Bia", `mensagem ${i}`);
  });
  const view = await openTable(page);
  const list = view.locator(".table-log");
  const left = () => list.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
  await expect.poll(left).toBeLessThan(24);
  const newest = view.locator(".table-to-end");
  await expect(newest).toBeHidden();
  // In one task: the log put at its end again, and 90 px taken from it.
  await list.evaluate(async (e) => {
    e.scrollTop -= 1;
    e.scrollTop = e.scrollHeight;
    const above = document.createElement("div");
    above.style.cssText = "height: 90px; flex: none";
    e.before(above);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await expect(newest).toBeHidden();
  await expect.poll(left).toBeLessThan(24);
  await page.evaluate(() => window.__harness.table.say("Bia", "a última"));
  await expect(list.getByText("a última")).toBeInViewport();
  // Who goes up to read stays there, and is told of what is new.
  await list.evaluate((e) => (e.scrollTop = 40));
  await expect(newest).toBeVisible();
  await page.evaluate(() => window.__harness.table.say("Bia", "outra"));
  await expect(newest).toHaveAccessibleName("Nova mensagem ↓");
  expect(await list.evaluate((e) => e.scrollTop)).toBeLessThan(60);
});

// The review of 2026-12-23: each small step up was undone, so a slow drag of
// a trackpad or a finger never left the end.
test("the log lets go of its end by small steps up", async ({ app, page }) => {
  await serve(app, page, "editor");
  await page.evaluate(() => {
    const t = window.__harness.table;
    for (let i = 0; i < 40; i++) t.say("Bia", `mensagem ${i}`);
  });
  const view = await openTable(page);
  const list = view.locator(".table-log");
  const left = () => list.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
  await expect.poll(left).toBeLessThan(24);
  await list.evaluate(async (e) => {
    for (let i = 0; i < 12; i++) {
      e.scrollTop -= 8;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
  });
  expect(await left()).toBeGreaterThan(80);
  await expect(view.locator(".table-to-end")).toBeVisible();
});
