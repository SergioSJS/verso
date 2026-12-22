// Playing at a table (ADR 0110 phase 2, roadmap V.43), the window's part:
// the table folder's dashboard for the game master (session, the line about
// the next one, hidden notes, *See as player*) and for a player (the line,
// *New*, sheets), a session opened and ended with its recap, a file shown
// to the table as a card the player closes, one notice for many notes
// released at once, and the phone's layout. The server's commands are played
// by the harness (`src/harness/tablePlay.ts`); the server's own rules and its
// canaries are in `crates/verso-server/src/tests_table_play*.rs`.

import { test, expect } from "./fixtures.mjs";

async function furnish(app, query) {
  await app.open(query);
  const files = {
    "Mundo/Abertura.md": "# Abertura\n\nO farol apagou.\n",
    "Mundo/Diário do farol.md": "# Diário do farol\n\nA última entrada.\n",
    "Mundo/Ficha da Bia.md": "# Ficha da Bia\n",
    "Mundo/Do grupo.md": "# Do grupo\n",
    "Mundo/Segredo.md": "# Segredo\n",
  };
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(files), true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Abertura.md", { path: "Mundo/Abertura.md", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Ficha da Bia.md", { path: "Mundo/Ficha da Bia.md", released: true, secret_name: false, grant: { kind: "player", account: "acc-bia" } });
    c.notes.set("Mundo/Do grupo.md", { path: "Mundo/Do grupo.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

const page = (app) => app.page.locator('#notes summary[data-folder="Mundo"] button.folder-page');

test("the game master's dashboard: a session opened and ended, its recap written, the next line kept", async ({ app }) => {
  await furnish(app, "?vault=empty&table=owner");
  await page(app).click();
  const dash = app.page.getByRole("region", { name: "Painel da mesa" });
  await expect(dash).toBeVisible();
  await expect(dash.getByRole("heading", { name: "Painel da mesa" })).toBeVisible();
  await expect(dash).toContainText("Nenhuma sessão ainda.");
  // The hidden notes, with Liberar; the group's and the sheets.
  const hidden = dash.locator(".play-card.hidden");
  await expect(hidden).toContainText("Segredo");
  await expect(hidden).toContainText("Diário do farol");
  await expect(dash.locator(".play-card.group")).toContainText("Do grupo");
  await expect(dash.locator(".play-card.sheets")).toContainText("Ficha da Bia");
  // The line about the next session.
  const line = dash.getByLabel("Próxima sessão");
  await line.fill("próxima: sábado, 20h");
  await dash.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(async () => (await app.calls("table_next_set")).at(-1)).toMatchObject({ table: "Mundo", text: "próxima: sábado, 20h" });
  await expect(dash.getByRole("status").first()).toHaveText("Guardado.");
  // Open a session: its note is made, the server told.
  await dash.getByRole("button", { name: "Abrir sessão" }).click();
  await expect.poll(async () => (await app.calls("table_session_open")).at(-1)?.path ?? "").toMatch(/^Mundo\/Sessões\/Sessão 1 — \d{4}-\d{2}-\d{2}\.md$/);
  await expect(dash).toContainText(/Sessão 1 em andamento/);
  // Something happens at the table, then the session ends: the recap is offered.
  await app.page.evaluate(() => window.__harness.table.say("Bia", "a porta range", "Mundo"));
  await dash.getByRole("button", { name: "Encerrar sessão" }).click();
  const recap = app.page.getByRole("dialog");
  await expect(recap).toContainText("Resumo da Sessão 1");
  await expect(recap.locator("textarea")).toHaveValue(/a porta range/);
  await recap.getByRole("button", { name: "Escrever na nota" }).click();
  await expect(app.page.locator("#status")).toHaveText("Resumo escrito na nota da sessão.");
  await expect(dash).toContainText(/Última sessão: Sessão 1/);
});

test("showing a hidden note asks, releases it, then shows it", async ({ app }) => {
  await furnish(app, "?vault=empty&table=owner");
  await page(app).click();
  const dash = app.page.getByRole("region", { name: "Painel da mesa" });
  await dash.getByRole("button", { name: "Mostrar à mesa: Segredo" }).click();
  await expect(app.page.getByRole("alertdialog")).toContainText("“Segredo” está oculta");
  await app.page.getByRole("button", { name: "Liberar e mostrar" }).click();
  await expect.poll(async () => (await app.calls("campaign_release")).at(-1)).toMatchObject({ paths: ["Mundo/Segredo.md"], released: true });
  await expect.poll(async () => (await app.calls("table_show")).at(-1)).toMatchObject({ table: "Mundo", path: "Mundo/Segredo.md" });
});

test("see as player opens the player's view", async ({ app }) => {
  await furnish(app, "?vault=empty&table=owner");
  await page(app).click();
  const dash = app.page.getByRole("region", { name: "Painel da mesa" });
  await dash.getByRole("button", { name: "Ver como jogador" }).click();
  await app.page.getByRole("menuitem", { name: "Bia" }).click();
  await expect.poll(async () => (await app.calls("table_lens")).at(-1)).toMatchObject({ table: "Mundo", account: "acc-bia" });
});

test("a player's dashboard, a card shown, and one notice for many notes", async ({ app }) => {
  await furnish(app, "?vault=empty&table=player&side=server&role=reader");
  await app.page.evaluate(() => {
    window.__harness.play.reveal(["Mundo/Abertura.md"]);
  });
  await page(app).click();
  const dash = app.page.getByRole("region", { name: "Painel da mesa" });
  await expect(dash).toBeVisible();
  // No game master's controls.
  for (const name of ["Abrir sessão", "Ver como jogador", "Liberar tudo"]) await expect(dash.getByRole("button", { name })).toHaveCount(0);
  await expect(dash.locator(".play-card.hidden")).toHaveCount(0);
  await expect(dash.locator(".play-card.news")).toContainText("Abertura");
  await expect(dash).not.toContainText("Segredo");
  // The game master shows a note: a card the player closes with Escape.
  await app.page.evaluate(() => window.__harness.play.show("Mundo/Abertura.md"));
  const card = app.page.getByRole("region", { name: "Mostrar à mesa" }).locator(".play-shown");
  await expect(card).toContainText("Abertura");
  await expect(card).toContainText("Mestre Ravena mostrou à mesa");
  await card.getByRole("button", { name: "Fechar" }).first().focus();
  await app.page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  // Five notes at once are one notice.
  await app.page.evaluate(() => window.__harness.play.reveal(["Mundo/A.md", "Mundo/B.md", "Mundo/C.md", "Mundo/D.md", "Mundo/E.md"]));
  await expect(app.page.locator(".notify-toast").filter({ hasText: "5 notas reveladas" })).toHaveCount(1);
  // Creatures revealed one by one a moment later join it: one line, not a
  // stack over the board (2026-12-22).
  for (const f of ["F", "G"]) await app.page.evaluate((p) => window.__harness.play.reveal([p]), `Mundo/${f}.md`);
  await expect(app.page.locator(".notify-toast").filter({ hasText: "7 notas reveladas" })).toHaveCount(1);
  await expect(app.page.locator(".notify-toast").filter({ hasText: /revelad/ })).toHaveCount(1);
});

test("on a phone the dashboard is one column and every control is reachable", async ({ app }) => {
  await app.page.setViewportSize({ width: 390, height: 844 });
  await furnish(app, "?vault=empty&table=owner");
  await app.page.evaluate(() => document.body.classList.add("side-open"));
  await page(app).click();
  const dash = app.page.getByRole("region", { name: "Painel da mesa" });
  await expect(dash).toBeVisible();
  const open = dash.getByRole("button", { name: "Abrir sessão" });
  await open.scrollIntoViewIfNeeded();
  const box = await open.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  // No sideways scroll.
  const wide = await app.page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(390);
  // Landscape too.
  await app.page.setViewportSize({ width: 844, height: 390 });
  await expect(dash.getByRole("button", { name: "Abrir sessão" })).toBeVisible();
});
