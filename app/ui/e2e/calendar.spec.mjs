// The calendar (ADR 0127; walkthrough item 38): every note with a date among
// its properties, in the side panel, in a tab of its own by month, week or
// agenda, and in a base; an event made, dragged, repeated, called off for a
// day; and the sums between two dates.

import { test, expect } from "./fixtures.mjs";

const note = (props, title) => `---\n${Object.entries(props).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n# ${title}\n`;
const NOTES = {
  "Vida/Dentista.md": { date: "2026-12-22T09:30:00" },
  "Vida/Viagem.md": { date: "2026-12-28", end: "2027-01-03" },
  "Mesa/Sessão.md": { date: "2026-10-03T19:30:00", end: "2026-10-03T23:00:00", repeat: "semanal", status: "ativa" },
  "Trabalho/Relatório.md": { prazo: "2026-12-23", criado: "2026-12-01" },
};
const ONE = 'date: 2026-12-22T09:30:00';

/** The window on Tuesday, 22 December 2026, with a few dated notes. */
async function start(app, query = "") {
  await app.page.clock.setFixedTime(new Date("2026-12-22T10:20:00"));
  await app.open(query);
  for (const [p, v] of Object.entries(NOTES)) await app.writeOutside(p, note(v, p.split("/").pop().replace(".md", "")));
  await app.folderChanged(Object.keys(NOTES), true);
}
/** The calendar's tab, its things drawn. */
async function openTab(app) {
  await app.command("Abrir o calendário");
  const tab = app.page.locator(".calendar-leaf");
  await expect(tab.getByText("Dentista").first()).toBeVisible();
  // Where it will stay: a tab that is the first of its pane brings the bar.
  const at = () => tab.locator(".cal-main").evaluate((e) => new Promise((go) => { const a = JSON.stringify(e.getBoundingClientRect()); setTimeout(() => go(a === JSON.stringify(e.getBoundingClientRect())), 120); }));
  await expect.poll(at).toBe(true);
  return tab;
}
const day = (iso) => Date.UTC(...iso.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0))) / 86_400_000;
const cell = (tab, iso) => tab.locator(`.cal-day[data-day="${day(iso)}"]`);
/** Asked again when it was being drawn anew. */
const middle = async (loc) => {
  let b = null;
  await expect.poll(async () => (b = await loc.boundingBox())).not.toBeNull();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
}

test("the side panel: what the picked day has, what comes up, and the calendar opened on that day", async ({ app, page }) => {
  await start(app);
  await app.key("Mod+Alt+ArrowRight");
  await page.locator('#right-tabs button[data-tab="calendar"]').click();
  const panel = page.locator(".cal-panel");
  await expect(panel.locator(".cal-picked .cal-row", { hasText: "Dentista" })).toContainText("09:30");
  // What the picked day has is not said twice.
  await expect(panel.locator(".cal-next .cal-row-title")).toHaveText(["Relatório", "Sessão", "Viagem"]);
  await expect(panel.locator(".cal-next .cal-row", { hasText: "Sessão" })).toContainText("em 4 dias · 19:30–23:00 · toda semana");
  // A deadline is said to be one; a start is not.
  await expect(panel.locator(".cal-next .cal-row", { hasText: "Relatório" })).toContainText("prazo");
  // The dates a tool keeps are off until asked for.
  await panel.locator(".cal-shown summary").click();
  await expect(panel.getByRole("checkbox", { name: /criado/ })).not.toBeChecked();
  await expect(panel.locator('.daily-day[data-day="2026-12-01"] .daily-dots')).toHaveCount(0);
  await panel.getByRole("checkbox", { name: /criado/ }).check();
  await expect(panel.locator('.daily-day[data-day="2026-12-01"] .daily-dots')).toHaveCount(1);
  await panel.locator('.daily-day[data-day="2026-12-30"]').click();
  await expect(panel.locator(".cal-picked")).toContainText("Viagem");
  await expect(panel.locator(".cal-picked")).toContainText("em 8 dias");
  await panel.getByRole("button", { name: "Abrir o calendário numa aba" }).click();
  await expect(cell(page.locator(".calendar-leaf"), "2026-12-30")).toHaveClass(/\bpicked\b/);
});

test("the month: a thing dragged to another day has its date written, and can be taken back", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await drag(page, await middle(tab.locator(".cal-item", { hasText: "Dentista" })), await middle(cell(tab, "2026-12-17")));
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("date: 2026-12-17T09:30:00");
  await expect(page.getByTestId("move-toast")).toContainText("“Dentista” agora em 17 de dezembro de 2026, 09:30.");
  await page.getByTestId("move-toast-undo").click();
  await expect.poll(() => app.file("Vida/Dentista.md")).toBe(note({ date: "2026-12-22T09:30:00" }, "Dentista"));
  await expect(cell(tab, "2026-12-22")).toHaveAttribute("aria-label", /, 1 evento/);
  // What takes several days goes with its end.
  await drag(page, await middle(cell(tab, "2026-12-28")).then(async ([x]) => [x, (await middle(tab.locator(".cal-item", { hasText: "Viagem" }).first()))[1]]), await middle(cell(tab, "2026-12-15")));
  await expect.poll(() => app.file("Vida/Viagem.md")).toContain("date: 2026-12-15\nend: 2026-12-21");
});

test("a note that changes while a thing is dragged does not take it from the pointer", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  const from = await middle(tab.locator(".cal-item", { hasText: "Dentista" })), to = await middle(cell(tab, "2026-12-17"));
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  // Somebody else's note is written meanwhile, and shows once this is let go.
  await app.writeOutside("Vida/Mercado.md", note({ date: "2026-12-18" }, "Mercado"));
  await app.folderChanged(["Vida/Mercado.md"], true);
  await page.waitForTimeout(700);
  await expect(tab.locator(".cal-item", { hasText: "Mercado" })).toHaveCount(0);
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("date: 2026-12-17T09:30:00");
  await expect(tab.locator(".cal-item", { hasText: "Mercado" })).toBeVisible();
});

test("with the server out of reach what was known stays, and is said to be old", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await page.evaluate(() => {
    const internals = window.__TAURI_INTERNALS__, invoke = internals.invoke;
    window.__back = () => void (internals.invoke = invoke);
    internals.invoke = (cmd, args) => (cmd === "query_base" ? Promise.reject({ kind: "failed", message: "no connection" }) : invoke(cmd, args));
  });
  await app.writeOutside("Vida/Mercado.md", note({ date: "2026-12-18" }, "Mercado"));
  await app.folderChanged(["Vida/Mercado.md"], true);
  await expect(tab.getByRole("status").filter({ hasText: "pode estar desatualizado" })).toBeVisible();
  await expect(tab.locator(".cal-item", { hasText: "Dentista" })).toBeVisible();
  await page.evaluate(() => window.__back());
  await app.folderChanged(["Vida/Mercado.md"], true);
  await expect(tab.locator(".cal-item", { hasText: "Mercado" })).toBeVisible();
  await expect(tab.getByText("pode estar desatualizado")).toBeHidden();
});

test("a reader sees what is there, and is offered nothing to change", async ({ app, page }) => {
  await start(app, "?side=server&role=reader");
  const tab = await openTab(app);
  await expect(tab.getByRole("button", { name: "Novo evento", exact: true })).toHaveCount(0);
  await expect(tab.locator(".cal-add, .cal-new-here")).toHaveCount(0);
  await drag(page, await middle(tab.locator(".cal-item", { hasText: "Dentista" })), await middle(cell(tab, "2026-12-17")));
  expect(await app.file("Vida/Dentista.md")).toBe(note({ date: "2026-12-22T09:30:00" }, "Dentista"));
  await tab.locator(".cal-item", { hasText: "Dentista" }).click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveText(["Abrir a nota", "Abrir ao lado"]);
});

test("the month from the keyboard: the arrows walk the days, Shift picks several, their sum is said, Alt moves a thing", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await cell(tab, "2026-12-22").click({ position: { x: 60, y: 90 } });
  await expect(cell(tab, "2026-12-22")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cell(tab, "2026-12-23")).toBeFocused();
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect(tab.locator(".cal-day.picked")).toHaveCount(8);
  await expect(tab.locator(".cal-picked .cal-answer")).toContainText("7 dias");
  await expect(tab.locator(".cal-picked .cal-answer")).toContainText("8 contando os dois");
  await page.keyboard.press("PageDown");
  await expect(tab.locator(".cal-title")).toHaveText(/janeiro de 2027/i);
  await tab.getByRole("button", { name: "Hoje", exact: true }).click();
  const thing = tab.locator(".cal-picked .cal-row-main", { hasText: "Dentista" });
  await thing.focus();
  // Each press moves it on, whatever was read back meanwhile, and the list
  // goes with it: the keys never pass to what took its place.
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("date: 2026-12-28T09:30:00");
  await expect(tab.locator(".cal-picked .cal-head")).toContainText("28 de dez");
  await expect(thing).toBeFocused();
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("date: 2026-12-29T09:30:00");
  await expect(thing).toBeFocused();
  expect(await app.file("Vida/Viagem.md")).toBe(note({ date: "2026-12-28", end: "2027-01-03" }, "Viagem"));
});

test("a day called off, a deadline moved and the form saved can each be taken back to the letter", async ({ app, page }) => {
  await start(app);
  const text = "---\ndate: 2026-10-03 19:30\nend: 2026-10-03 23:59:59\nprazo: 2026-12-24\nrepeat: semanal\nexcept: [2026-12-05, natal]\n---\n# Sessão\n";
  await app.writeOutside("Mesa/Sessão.md", text);
  await app.folderChanged(["Mesa/Sessão.md"], true);
  const tab = await openTab(app);
  const undo = async () => { await page.getByTestId("move-toast-undo").click(); await expect.poll(() => app.file("Mesa/Sessão.md")).toBe(text); };
  await cell(tab, "2026-12-26").click({ position: { x: 60, y: 6 } });
  const row = tab.locator(".cal-picked .cal-row", { hasText: "Sessão" });
  await row.getByRole("button", { name: "Opções de Sessão" }).click();
  await page.getByRole("menuitem", { name: "Não acontece em 26 de dez." }).click();
  await expect.poll(() => app.file("Mesa/Sessão.md")).toContain("except: [2026-12-05, natal, 2026-12-26]");
  await undo();
  await cell(tab, "2026-12-24").click({ position: { x: 60, y: 6 } });
  await row.locator(".cal-row-main").focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => app.file("Mesa/Sessão.md")).toBe(text.replace("prazo: 2026-12-24", "prazo: 2026-12-23"));
  await undo();
  // The form saved as it opened writes nothing; one field, that field.
  const writes = async () => (await app.calls("write_note")).length;
  await cell(tab, "2026-12-26").click({ position: { x: 60, y: 6 } });
  const form = page.getByRole("dialog", { name: "Editar evento" });
  const ask = async () => { await row.getByRole("button", { name: "Opções de Sessão" }).click(); await page.getByRole("menuitem", { name: "Editar evento…" }).click(); };
  const had = await writes();
  await ask();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form).toHaveCount(0);
  expect(await writes()).toBe(had);
  await ask();
  await form.getByLabel("Hora em que começa").fill("20:00");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect.poll(() => app.file("Mesa/Sessão.md")).toBe(text.replace("date: 2026-10-03 19:30", "date: 2026-10-03 20:00"));
  await undo();
  await expect(row).toContainText("19:30–23:59");
  // Written by somebody else since: not undone over.
  await ask();
  await form.getByLabel("Hora em que começa").fill("20:00");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByTestId("move-toast-undo")).toBeVisible();
  const theirs = text.replace("date: 2026-10-03 19:30", "date: 2026-10-10 18:00");
  await app.writeOutside("Mesa/Sessão.md", theirs);
  await page.getByTestId("move-toast-undo").click();
  await expect(page.locator("#status")).toContainText("Nada foi desfeito");
  expect(await app.file("Mesa/Sessão.md")).toBe(theirs);
});

test("a button pressed while the calendar reads the notes again still hears its click", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await cell(tab, "2026-12-22").click({ position: { x: 60, y: 6 } });
  const more = tab.locator(".cal-picked").getByRole("button", { name: "Opções de Dentista" });
  await more.hover();
  await page.mouse.down();
  // Another's change arrives between the press and the release.
  await app.writeOutside("Vida/Exame.md", note({ date: "2026-12-22" }, "Exame"));
  await app.folderChanged(["Vida/Exame.md"], true);
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole("menuitem", { name: "Editar evento…" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tab.locator(".cal-picked .cal-row", { hasText: "Exame" })).toHaveCount(1);
});

test("a stretch of centuries is drawn in parts, and the day turning is seen", async ({ app, page }) => {
  await start(app);
  await app.writeOutside("Vida/Remédio.md", note({ date: "1900-01-01", repeat: "daily" }, "Remédio"));
  await app.folderChanged(["Vida/Remédio.md"], true);
  const tab = await openTab(app);
  const field = tab.getByLabel("Ir para uma data ou calcular").first();
  await field.fill("01/01/1900 a 01/01/2900");
  await field.press("Enter");
  await expect(tab.locator(".cal-picked .cal-row")).toHaveCount(60);
  await tab.getByRole("button", { name: "Mostrar mais", exact: true }).click();
  await expect(tab.locator(".cal-picked .cal-row")).toHaveCount(120);
  await tab.getByRole("button", { name: "Hoje", exact: true }).click();
  await expect(cell(tab, "2026-12-22")).toHaveClass(/\btoday\b/);
  await page.clock.setFixedTime(new Date("2026-12-23T12:00:00"));
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(cell(tab, "2026-12-23")).toHaveClass(/\btoday\b/);
});

test("the week: hours drawn make an event with them; a thing goes to another hour and ends later", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await tab.locator('.cal-modes [data-mode="week"]').click();
  await expect(tab.locator(".cal-title")).toContainText("semana 52");
  const dentist = tab.locator(".cal-item.block", { hasText: "Dentista" });
  const box = await dentist.boundingBox();
  const hour = 46;
  // An hour and a half later, on Thursday.
  const col = await tab.locator(`.cal-col[data-day="${day("2026-12-24")}"]`).boundingBox();
  await drag(page, [box.x + box.width / 2, box.y + 12], [col.x + col.width / 2, box.y + 12 + hour * 1.5]);
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("date: 2026-12-24T11:00:00");
  await expect(tab.locator(`.cal-col[data-day="${day("2026-12-24")}"] .block`, { hasText: "Dentista" })).toBeVisible();
  // By its lower edge: an end, which it had not.
  const now = await dentist.boundingBox();
  await drag(page, [now.x + now.width / 2, now.y + now.height - 3], [now.x + now.width / 2, now.y + now.height - 3 + hour]);
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("end: 2026-12-24T13:00:00");
  // At a quarter past and a bit it stays there when only the day changes.
  await app.writeOutside("Vida/Ônibus.md", note({ date: "2026-12-21T14:20:00" }, "Ônibus"));
  await app.folderChanged(["Vida/Ônibus.md"], true);
  const bus = await tab.locator(".cal-item.block", { hasText: "Ônibus" }).boundingBox();
  await drag(page, [bus.x + bus.width / 2, bus.y + 12], [col.x + col.width / 2, bus.y + 14]);
  await expect.poll(() => app.file("Vida/Ônibus.md")).toContain("date: 2026-12-24T14:20:00");
  // Two hours drawn on Monday, from nine.
  const monday = await tab.locator(`.cal-col[data-day="${day("2026-12-21")}"]`).boundingBox();
  await drag(page, [monday.x + 30, monday.y + hour * 9 + 2], [monday.x + 30, monday.y + hour * 11 + 2]);
  const form = page.getByRole("dialog", { name: "Novo evento" });
  await expect(form.getByLabel("Hora em que começa")).toHaveValue("09:00");
  await expect(form.getByLabel("Hora em que termina")).toHaveValue("11:00");
  await form.getByLabel("Nome").fill("Mercado");
  await form.getByLabel("Pasta").fill("Vida");
  await form.getByRole("button", { name: "Criar" }).click();
  await expect.poll(() => app.file("Vida/Mercado.md")).toBe("---\ndate: 2026-12-21T09:00:00\nend: 2026-12-21T11:00:00\n---\n# Mercado\n\n");
  await expect(tab.locator(`.cal-col[data-day="${day("2026-12-21")}"] .block`)).toContainText("Mercado");
});

test("an event of the form: what is wrong is said in it; it repeats, is called off for a day, edited and seen in the agenda", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await tab.getByRole("button", { name: "Novo evento", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Novo evento" });
  await form.getByRole("button", { name: "Criar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Dê um nome ao evento.");
  await form.getByLabel("Nome").fill("Dentista");
  await form.getByLabel("Pasta").fill("Vida");
  await form.getByRole("button", { name: "Criar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Já existe uma nota “Dentista” em Vida.");
  await form.getByLabel("Nome").fill("Academia");
  await form.getByLabel("Hora em que termina").fill("08:00");
  await form.getByRole("button", { name: "Criar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Diga também a hora em que começa.");
  await form.getByLabel("Hora em que começa").fill("07:00");
  await form.getByLabel("Repete").selectOption("weekly");
  await form.getByLabel("Até").fill("2027-01-31");
  await form.getByRole("button", { name: "Criar" }).click();
  await expect.poll(() => app.file("Vida/Academia.md")).toBe("---\ndate: 2026-12-22T07:00:00\nend: 2026-12-22T08:00:00\nrepeat: weekly\nuntil: 2027-01-31\n---\n# Academia\n\n");
  await expect(tab.locator(".cal-item", { hasText: "Academia" })).toHaveCount(2);

  await tab.locator('.cal-modes [data-mode="agenda"]').click();
  const rows = tab.locator(".cal-agenda .cal-row", { hasText: "Academia" });
  await expect(rows).toHaveCount(6);
  await rows.nth(1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Não acontece em 29 de dez." }).click();
  await expect.poll(() => app.file("Vida/Academia.md")).toContain("except:\n  - 2026-12-29\n");
  await expect(rows).toHaveCount(5);
  await rows.first().getByRole("button", { name: "Opções de Academia" }).click();
  await page.getByRole("menuitem", { name: "Editar evento…" }).click();
  const edit = page.getByRole("dialog", { name: "Editar evento" });
  await expect(edit.getByLabel("Repete")).toHaveValue("weekly");
  await edit.getByLabel("Repete").selectOption("");
  await edit.getByRole("button", { name: "Salvar" }).click();
  await expect.poll(() => app.file("Vida/Academia.md")).toBe("---\ndate: 2026-12-22T07:00:00\nend: 2026-12-22T08:00:00\n---\n# Academia\n\n");
  await expect(rows).toHaveCount(1);
  await rows.first().locator(".cal-row-main").click();
  await expect(page.locator(".pane.focused .note-title:visible")).toHaveText("Academia");
});

test("the field goes to a date and works one out; what it cannot read it says", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  const field = tab.getByLabel("Ir para uma data ou calcular").first();
  const answer = tab.locator(".cal-side > .cal-answer");
  await field.fill("hoje + 45");
  await expect(answer).toContainText(/sexta-feira, 5 de fevereiro de 2027/i);
  await expect(answer).toContainText("em 45 dias");
  await field.press("Enter");
  await expect(tab.locator(".cal-title")).toHaveText(/fevereiro de 2027/i);
  await expect(cell(tab, "2027-02-05")).toHaveClass(/\bpicked\b/);
  await field.fill("10/01 a 25/01");
  await expect(answer).toContainText("15 dias");
  await expect(answer).toContainText("11 dias úteis");
  await field.press("Enter");
  await expect(tab.locator(".cal-day.picked")).toHaveCount(16);
  // Said once, by the field.
  await expect(tab.locator(".cal-picked .cal-answer")).toHaveCount(0);
  await field.fill("batata");
  await field.press("Enter");
  await expect(answer).toContainText("Não entendi.");
});

test("the tab comes back with the window, as it was seen; nothing of the calendar was written to be seen", async ({ app, page }) => {
  await start(app);
  const tab = await openTab(app);
  await tab.locator('.cal-modes [data-mode="week"]').click();
  await expect(tab.locator(".cal-week")).toBeVisible();
  expect(await app.file("Vida/Dentista.md")).toContain(ONE);
  expect(await app.calls("write_note")).toEqual([]);
  // Two of them, side by side or not: the tab's menu makes a second one.
  await app.tabMenu("Calendário");
  await page.getByRole("menuitem", { name: "Duplicar aba" }).click();
  await expect(page.locator(".pane .tab", { hasText: "Calendário" })).toHaveCount(2);
  await expect(page.locator(".calendar-leaf:not([hidden]) .cal-week")).toBeVisible();
});

test("a base's calendar is the same one, over its rows and its two dates", async ({ app, page }) => {
  await start(app);
  await app.writeOutside("Cal.base", "views:\n  - type: calendar\n    name: Tudo\n    startDate: date\n    endDate: end\n    order: [file.name]\n");
  await app.folderChanged(["Cal.base"], true);
  await app.quickOpen("Cal.base");
  const base = page.locator(".base .cal");
  await expect(base.locator(".cal-item", { hasText: "Dentista" })).toBeVisible();
  await expect(base.locator(".cal-item", { hasText: "Relatório" })).toHaveCount(0);
  await drag(page, await middle(base.locator(".cal-item", { hasText: "Dentista" })), await middle(cell(base, "2026-12-18")));
  await expect.poll(() => app.file("Vida/Dentista.md")).toContain("date: 2026-12-18T09:30:00");
  await expect(cell(base, "2026-12-18")).toHaveAttribute("aria-label", /1 evento/);
  await page.getByTestId("move-toast-undo").click();
  await expect.poll(() => app.file("Vida/Dentista.md")).toBe(note({ date: "2026-12-22T09:30:00" }, "Dentista"));
  await base.locator('.cal-modes [data-mode="agenda"]').click();
  await expect(base.locator(".cal-agenda")).toContainText("Viagem");
});

test("on a small screen the month is small and the day's list under it; nothing is wider than the screen @layout", async ({ app, page }, info) => {
  await start(app);
  const tab = await openTab(app);
  const wide = () => page.evaluate(() => {
    const c = document.querySelector(".calendar-leaf .cal");
    return c.scrollWidth - c.clientWidth;
  });
  for (const mode of ["month", "week", "agenda"]) {
    await tab.locator(`.cal-modes [data-mode="${mode}"]`).click();
    expect(await wide(), mode).toBeLessThanOrEqual(0);
  }
  if (!/phone/.test(info.project.name)) return;
  await tab.locator('.cal-modes [data-mode="month"]').click();
  await tab.locator('.daily-day[data-day="2026-12-23"]').tap();
  await expect(tab.locator(".cal-picked")).toContainText("Relatório");
  for (const b of [tab.locator(".cal-row-menu").first(), tab.locator(".cal-new-here"), tab.locator(".cal-new"), tab.locator(".cal-calc button")]) {
    const r = await b.boundingBox();
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(43.5);
  }
  await tab.locator(".cal-new").tap();
  const form = page.getByRole("dialog", { name: "Novo evento" });
  await form.getByLabel("Nome").fill("Festa");
  await form.getByRole("button", { name: "Criar" }).tap();
  await expect(tab.locator(".cal-picked")).toContainText("Festa");
});
