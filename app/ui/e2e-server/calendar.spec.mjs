// The calendar on a server (ADR 0127): what the game master dates is on a
// player's calendar when she may read the note, and nowhere on her page when
// she may not; a change made on one calendar reaches the other's, open.

import { expect, test } from "@playwright/test";

import { invoke, openFolder, setup, traces } from "./access-helpers.mjs";

const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
/** A day of this month, whatever today is. */
const on = (d) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(d)}`;
const cell = (page, d) => page.locator(`.calendar-leaf .cal-day[data-day="${Date.UTC(now.getFullYear(), now.getMonth(), d) / 86_400_000}"]`);
const middle = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

async function calendar(page) {
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.getByRole("combobox").first().fill("Abrir o calendário");
  await page.keyboard.press("Enter");
  const tab = page.locator(".calendar-leaf");
  await expect(tab.locator(".cal-month")).toBeVisible({ timeout: 30_000 });
  return tab;
}

test("a player's calendar has what she may read, follows the game master's, and never says the rest", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name === "phone", "The same rows as on a computer; the phone's shape is the harness's test.");
  test.setTimeout(180_000);
  const files = {
    "Zc sessão.md": `---\ndate: ${on(10)}\n---\n# Zc sessão\n`,
    "Zc emboscada.md": `---\ndate: ${on(10)}\nzcprazo: ${on(12)}\n---\n# Zc emboscada\n`,
  };
  const { folder, ana, set, contexts } = await setup(browser, gm, info, "calendario", files);
  try {
    await set(["Zc sessão.md"], "see");
    await openFolder(ana.page, folder.id);
    const hers = await calendar(ana.page), his = await calendar(gm);
    await expect(his.locator(".cal-item")).toHaveCount(3, { timeout: 20_000 });
    await expect(hers.locator(".cal-item")).toHaveText(["Zc sessão"], { timeout: 20_000 });
    // She reads: nothing is offered to make or move.
    await expect(hers.locator(".cal-add, .cal-new, .cal-new-here")).toHaveCount(0);

    // Dragged on his, it moves on hers.
    const from = await middle(his.locator(".cal-item", { hasText: "Zc sessão" })), to = await middle(cell(gm, 18));
    await gm.mouse.move(...from);
    await gm.mouse.down();
    await gm.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await gm.mouse.move(...to, { steps: 4 });
    await gm.mouse.up();
    await expect.poll(async () => (await invoke(gm, "read_note", { path: "Zc sessão.md" })).text).toContain(`date: ${on(18)}`);
    await expect(cell(ana.page, 18)).toHaveAttribute("aria-label", /1 evento/, { timeout: 20_000 });

    // An event made on his: hers has it once she may read it, and not before.
    await his.getByRole("button", { name: "Novo evento", exact: true }).click();
    const form = gm.getByRole("dialog", { name: "Novo evento" });
    await form.getByLabel("Nome").fill("Zc baile");
    await form.getByLabel("Dia em que começa").fill(on(20));
    await form.getByLabel("Hora em que começa").fill("20:00");
    await form.getByRole("button", { name: "Criar", exact: true }).click();
    await expect(his.locator(".cal-item", { hasText: "Zc baile" })).toBeVisible({ timeout: 20_000 });
    await ana.page.waitForTimeout(2000);
    expect(await traces(ana.page, ["Zc baile", "Zc emboscada", "zcprazo"])).toEqual([]);
    const made = (await invoke(gm, "list_entries", {})).map((e) => e.path).find((p) => p.endsWith("Zc baile.md"));
    await set([made], "see");
    await expect(hers.locator(".cal-item", { hasText: "Zc baile" })).toBeVisible({ timeout: 20_000 });
    // Taken back, it goes from hers.
    await set(["Zc sessão.md"], "none");
    await expect(hers.locator(".cal-item", { hasText: "Zc sessão" })).toHaveCount(0, { timeout: 20_000 });
    expect(await traces(ana.page, ["Zc emboscada", "zcprazo"])).toEqual([]);
  } finally {
    for (const c of contexts) await c.close();
  }
});
