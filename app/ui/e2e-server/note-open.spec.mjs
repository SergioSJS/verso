// Opening a note on a server's folder is quick: the text shows when the
// file is read, not when the room is joined (perf/note-open, 2026-10-26).
// The budget is generous (CI machines are slow); the maintainer's target on
// a LAN server is 400 ms for a fresh note and 200 ms for one whose tab is
// open. The breakdown of a slow open is in the log (`slow open …`).

import { expect, test } from "@playwright/test";

import { ADMIN, api, invoke, openFolder, openNoteBy, openSheet, setup, signedIn, traces } from "./access-helpers.mjs";

const BUDGET_MS = 1000;

test("a note opens within the budget, fresh and from an open tab, and is not unsaved", async ({ page }, info) => {
  await signedIn(page, ADMIN.email, ADMIN.password);
  const folder = await api(page, "POST", "/api/folders", { name: `Zz abrir ${info.project.name}` });
  await page.goto(`/?folder=${folder.id}`);
  await expect(page.locator("#folder")).toHaveText(`Zz abrir ${info.project.name}`, { timeout: 30_000 });
  for (const n of ["Um", "Dois"]) await invoke(page, "create_note", { name: n, text: `# ${n}\n\ntexto de ${n}\n` });

  const open = async (name) => {
    const box = page.getByRole("combobox", { name: "Abrir…" });
    // The index may not have the new notes yet: asked again until it lists them.
    await expect(async () => {
      await page.keyboard.press("Escape");
      await page.keyboard.press("ControlOrMeta+p");
      await expect(box).toBeFocused({ timeout: 2000 });
      await box.fill(name);
      await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name, { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    const began = Date.now();
    await box.press("Enter");
    await expect(page.locator(".leaf:not([hidden])")).toContainText(`texto de ${name}`, { timeout: 15_000 });
    return Date.now() - began;
  };

  const fresh = await open("Um");
  const second = await open("Dois");
  const again = await open("Um");
  info.annotations.push({ type: "open ms", description: `fresh ${fresh}, second ${second}, open tab ${again}` });
  console.log(`open ms: fresh ${fresh}, second ${second}, open tab ${again}`);
  expect(fresh).toBeLessThan(BUDGET_MS);
  expect(second).toBeLessThan(BUDGET_MS);
  expect(again).toBeLessThan(BUDGET_MS);
  // Nobody typed: no tab is unsaved.
  await expect(page.getByRole("tab", { name: /unsaved|salv/i })).toHaveCount(0);
});

test("a note a player keeps open in reading follows what the game master writes, and never its secret block", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name === "phone", "The same window; the players here are on a computer.");
  test.setTimeout(180_000);
  const files = {
    // With a secret block she follows a document of her own (ADR 0087 item 4), without one the note's.
    "Zq carta.md": "# Zq carta\n\nAchada na capela.\n\n> [!secret]\n> zqsegredo do bispo\n",
    "Zq aberta.md": "# Zq aberta\n\nPregada na porta.\n",
  };
  const { folder, ana, set, contexts } = await setup(browser, gm, info, "leitura", files);
  try {
    for (const path of Object.keys(files)) await set([path], "see");
    await openFolder(ana.page, folder.id);
    for (const [name, first] of [["Zq carta", "Achada na capela."], ["Zq aberta", "Pregada na porta."]]) {
      await openNoteBy(ana.page, name);
      const reading = ana.page.locator(".leaf:not([hidden]) div.preview");
      await expect(reading).toContainText(first, { timeout: 30_000 });
      await openSheet(gm, name);
      const line = gm.locator(".leaf:not([hidden]) .cm-line", { hasText: first });
      await line.click();
      await gm.keyboard.press("End");
      // Twice: the second one over what the first brought.
      for (const said of [" O selo é da casa Valdor.", " Cheira a mofo."]) {
        await gm.keyboard.type(said);
        await expect(reading).toContainText(said.trim(), { timeout: 20_000 });
      }
      expect(await traces(ana.page, ["zqsegredo"])).toEqual([]);
    }
  } finally {
    for (const c of contexts) await c.close();
  }
});
