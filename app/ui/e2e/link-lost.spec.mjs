// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a window on a server says while the link is gone, and after (the
// review of 2026-12-22): the board's line says there is no connection, not
// "ao vivo", and nobody is said to have left; the band says a thing once; a
// message that did not go says so, and the line goes when the link is back.
// And the keyboard is on the board in front when its folder opens.

import { test, expect } from "./fixtures.mjs";

const BOARD = "Mesa.canvas";
const TWO = '{\n\t"nodes":[\n\t\t{"id":"a","x":0,"y":0,"width":250,"height":60,"type":"text","text":"Alfa"},\n\t\t{"id":"b","x":400,"y":0,"width":250,"height":60,"type":"text","text":"Beta"}\n\t],\n\t"edges":[]\n}';
const SHOTS = process.env.SHOTS;
const shot = async (page, info, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${info.project.name}.png` });
};
const desktop = (info) => !/phone|tablet/.test(info.project.name);

/** A board in a server's room, Bia in it too. */
async function onServer(app, page) {
  await app.open("?vault=empty");
  await page.evaluate(() => {
    const r = window.__harness.rooms;
    r.up = true;
    r.asServer = true;
  });
  await app.writeOutside(BOARD, TWO);
  await app.writeOutside("Aaa.md", "# Aaa\n");
  await app.folderChanged([BOARD, "Aaa.md"], true);
  await app.quickOpen("Mesa");
  await app.boardReady();
  await page.evaluate((n) => window.__harness.rooms.present(n, "Bia"), BOARD);
}

const link = async (app, page, up) => {
  await page.evaluate((on) => (window.__harness.rooms.up = on), up);
  if (up) await app.emit("server-back", { url: "http://casa" });
  else await app.emit("server-gone", { url: "http://casa", what: "connection", address: null, reason: null });
};

test("the link gone: the board's line says so and names nobody as gone; an edit tried is said once; back, live again @layout", async ({ app, page }, info) => {
  await onServer(app, page);
  const line = page.locator("#live-state");
  const mark = page.locator(".live-mark:visible");
  if (desktop(info)) await expect(line).toHaveText("ao vivo, com Bia");
  else await expect(mark).toHaveText("ao vivo, com Bia");
  const said = await page.evaluate(() => {
    window.__heard = [];
    new MutationObserver(() => window.__heard.push(document.getElementById("status").textContent)).observe(document.getElementById("status"), { childList: true, characterData: true, subtree: true });
    return true;
  });
  expect(said).toBe(true);
  await link(app, page, false);
  if (desktop(info)) await expect(line).toHaveText("sem conexão");
  else await expect(mark).toHaveText("sem conexão");
  const band = page.locator(".board-down");
  await expect(band).toContainText("A conexão com o servidor caiu");
  await shot(page, info, "link-lost");
  // The phone's header says it whole, the folder's path giving way.
  if (!desktop(info)) expect(await mark.evaluate((m) => [m.textContent, m.scrollWidth <= m.clientWidth + 1])).toEqual(["sem conexão", true]);
  if (desktop(info)) {
    // An edit tried: the band says that, and that alone.
    const at = await app.centerOf("a");
    await page.mouse.click(at.x, at.y);
    await page.keyboard.press("Delete");
    await expect(band).toHaveText("Nada foi alterado: sem conexão com o servidor, o quadro só pode ser lido. Volta sozinho quando ela voltar.");
    // A save asked for is no edit refused.
    await page.evaluate(() => (window.__heard.length = 0));
    await app.key("Mod+s");
    await page.waitForTimeout(300);
    expect((await page.evaluate(() => window.__heard)).filter((s) => s.includes("Nada foi alterado"))).toEqual([]);
    await shot(page, info, "link-lost-tried");
  }
  await link(app, page, true);
  await expect(band).toBeHidden();
  if (desktop(info)) await expect(line).toHaveText("ao vivo, com Bia");
  else await expect(mark).toHaveText("ao vivo, com Bia");
  expect((await page.evaluate(() => window.__heard)).filter((s) => /saiu do quadro/.test(s))).toEqual([]);
});

test("a message with no connection: said that it did not go, and how to send it; the link back, the line goes and the text stays; one that went after all leaves the box", async ({ app, page }, info) => {
  test.skip(!desktop(info), "the panel beside the board");
  app.expected.push(/unavailable/);
  await app.open();
  await page.evaluate(() => {
    const t = window.__harness.table;
    t.role = "editor";
    t.up = true;
    t.join("Bia", "#1565c0", "editor");
    const h = window.__harness.core.handlers;
    window.__say = h["table_say"];
    window.__lost = (went) => {
      h["table_say"] = (a) => {
        if (went) window.__say(a);
        throw { kind: "unavailable", message: "Sem conexão com o servidor. Tentando de novo…", transport: true };
      };
    };
    window.__lost(false);
    document.body.classList.remove("no-right");
  });
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  const view = page.locator(".table-view");
  const field = view.getByRole("textbox", { name: "Mensagem para a mesa" });
  const alert = view.locator(".table-compose-error");
  await field.fill("oi, caiu?");
  await field.press("Enter");
  await expect(alert).toHaveText("Não foi enviada: sem conexão. Enter envia de novo.");
  await expect(field).toHaveValue("oi, caiu?");
  await shot(page, info, "message-not-sent");
  await page.evaluate(() => dispatchEvent(new Event("verso:reconnected")));
  await expect(alert).toBeHidden();
  await expect(field).toHaveValue("oi, caiu?");
  // The answer lost, the message in the table: Enter must not say it twice.
  await page.evaluate(() => window.__lost(true));
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(view.locator(".table-log .table-entry").filter({ hasText: "oi, caiu?" })).toHaveCount(1);
});

test("the folder opened with a board in front: the keyboard is the board's, not the search's; with a note, the search's", async ({ app, page }, info) => {
  test.skip(!desktop(info), "a keyboard");
  await onServer(app, page);
  await page.waitForTimeout(600);
  await app.key("Mod+o");
  await expect.poll(async () => (await app.calls("pick_folder")).length).toBe(1);
  await app.boardReady();
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest(".board-mount") !== null && document.activeElement?.closest(".board-mount") !== undefined)).toBe(true);
  await page.keyboard.press("h");
  await expect(page.locator("#search")).toHaveValue("");
  await app.quickOpen("Aaa");
  await page.waitForTimeout(600);
  await app.key("Mod+o");
  await expect(page.locator("#search")).toBeFocused();
});
