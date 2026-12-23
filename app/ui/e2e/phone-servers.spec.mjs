// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's first minutes on a phone, played on a real one on 2026-12-23:
// connect to a server, bring its folder and open it. A session the server
// ended is said as that, with the way to connect again; the server connected
// to is what the page shows; the folder opened is what is seen, not the
// settings nor the last folder's "no connection"; and what a finger presses
// is a finger's size, its words and its icon in the middle.

import { deviceWord, expect, test } from "./fixtures.mjs";

const URL = "http://192.168.1.9:7340";

/** Signed in to a server with the folder "Campanha", of 3 files. */
const signedIn = (page) =>
  page.evaluate((url) => {
    const h = window.__harness.core.handlers;
    h.server_accounts = () => [{ url, email: "ana@casa.lan", name: "Ana" }];
    h.server_folders = () => ({ folders: [{ id: "f1", name: "Campanha", role: "editor", owner: null, share: false, missing: false }], may_create: false });
    h.server_sign_in = () => ({ code: "ABCD-1234", page: `${url}/device` });
    h.server_sign_in_page = () => null;
    window.__harness.serverCopy.sizes.set("f1", { name: "Campanha", files: 3, bytes: 2516582 });
  }, URL);

async function servers(app, page) {
  await app.key("Mod+,");
  await page.locator(".settings-nav-item", { hasText: "Servidores" }).first().click();
}

/** The server has ended this device's session. */
const ended = (page) =>
  page.evaluate(() => {
    const h = window.__harness.core.handlers;
    window.__folders = h.server_folders;
    h.server_folders = () => {
      throw { kind: "refused", message: "sign in first" };
    };
  });

test("@layout a session the server ended is said as that, and connecting again is one press", async ({ app, page }) => {
  await app.open("?host=mobile");
  await signedIn(page);
  await ended(page);
  await servers(app, page);
  const list = page.getByRole("list", { name: /192\.168\.1\.9:7340/ });
  await expect(list.getByRole("alert")).toContainText(`O servidor encerrou a sessão deste ${deviceWord(page)}: conecte de novo.`);
  await expect(list.getByRole("alert")).not.toContainText("sign in first");
  await expect(list.getByRole("button", { name: "Tentar de novo" })).toHaveCount(0);
  await list.getByRole("button", { name: "Conectar de novo" }).click();
  await expect.poll(async () => (await app.calls("server_sign_in")).at(-1)).toMatchObject({ url: URL });
  // The code the server's page asks for, in sight.
  await expect(page.locator(".srv-connect .srv-code")).toHaveText("ABCD-1234");
  await expect(page.locator(".srv-connect .srv-code")).toBeInViewport();
  // Approved on the page: its folders are what comes into view.
  // They come a moment after its name, as over a network.
  await page.evaluate(() => {
    window.__harness.core.handlers.server_folders = () => new Promise((r) => setTimeout(() => r(window.__folders()), 400));
  });
  await app.emit("server-signed-in", { url: URL, email: "ana@casa.lan", name: "Ana" });
  await expect(page.locator(".srv-host")).toBeFocused();
  await expect(page.locator(".srv-host")).toBeInViewport();
  // On a real phone (2026-12-23) the server's name stood at the very foot
  // and its folder, listed a moment later, under it, out of sight.
  await expect(list.getByText("Campanha")).toBeInViewport({ ratio: 1 });
});

test("the folder switcher says a session that ended too, never as a path that names no file", async ({ app, page }) => {
  await app.open();
  await signedIn(page);
  await ended(page);
  await page.locator("#open").click();
  const alert = page.locator(".folder-switcher").getByRole("alert");
  await expect(alert).toContainText("A sessão deste aparelho neste servidor acabou. Conecte de novo em Ajustes › Servidores.");
  await expect(alert).not.toContainText("nomear um arquivo");
});

test("@layout the folder brought is what is seen: the settings give way, and the last folder's sync says no more", async ({ app, page }) => {
  await app.open("?host=mobile");
  await signedIn(page);
  const away = { key: "harness", on: true, server: "http://casa.lan", folder: "f9", folder_name: "Outra", role: "editor", state: "offline", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: null, message: "casa.lan", problem: "unreachable", versions: null, revoked: null, cloud: null };
  await app.emit("sync-status", away);
  const toast = page.locator(".notify-toast", { hasText: "Sincronização sem conexão" });
  await expect(toast).toHaveCount(1);
  // Its × is a finger's size where the finger is the pointer.
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
    const x = await toast.locator(".notify-toast-close").boundingBox();
    expect(Math.round(Math.min(x.width, x.height))).toBeGreaterThanOrEqual(44);
  }
  await servers(app, page);
  await page.getByRole("button", { name: /^Abrir Campanha nesta janela/ }).click();
  const q = page.getByRole("dialog", { name: "Abrir “Campanha”" });
  await q.getByRole("button", { name: "Baixar e abrir" }).click();
  await expect(q.locator(".copy-said")).toHaveText(/^Pronto: 3 arquivos/);
  await expect(page.locator(".settings-box")).toBeHidden();
  await q.getByRole("button", { name: "OK" }).click();
  await expect(q).toBeHidden();
  await expect(page.locator(".settings-box")).toBeHidden();
  await expect(page.locator("#folder")).toHaveText("Campanha");
  await expect(toast).toHaveCount(0);
  // A copy already here: the pick opens it and the settings give way as well.
  await servers(app, page);
  await page.getByRole("button", { name: /^Abrir Campanha nesta janela/ }).click();
  await expect(page.locator(".settings-box")).toBeHidden();
});

test("@layout the forms' buttons have their words in the middle, and a label stands clear of the text above it", async ({ app, page }) => {
  await app.open("?host=mobile");
  await signedIn(page);
  await servers(app, page);
  // The words' own box against the button's: as much room at each side.
  const off = await page.locator(".srv-connect .btn").evaluateAll((l) =>
    l.map((b) => {
      const r = document.createRange();
      r.selectNodeContents(b);
      const [a, c] = [b.getBoundingClientRect(), r.getBoundingClientRect()];
      return Math.abs(a.left + a.width / 2 - c.left - c.width / 2);
    }),
  );
  expect(off.length).toBeGreaterThanOrEqual(3);
  for (const d of off) expect(d).toBeLessThan(1.5);
  const gap = await page.locator(".srv-pair-home").evaluate((f) => {
    const [help, label] = [f.querySelector(".srv-help"), f.querySelector("label")];
    return label.getBoundingClientRect().top - help.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(10);
});

test("@layout the panel's fold has its icon in the middle of the finger's target", async ({ app, page }) => {
  await app.open("?host=mobile");
  const off = await page.locator("#collapse").evaluate((b) => {
    const [a, c] = [b.getBoundingClientRect(), b.querySelector("svg, .icon").getBoundingClientRect()];
    return [Math.abs(a.left + a.width / 2 - c.left - c.width / 2), Math.abs(a.top + a.height / 2 - c.top - c.height / 2)];
  });
  expect(Math.max(...off)).toBeLessThan(1.5);
});

test("signing out is asked first: one press never loses a server, least of all a computer at home, which has to be paired again", async ({ app, page }) => {
  // On a real phone (2026-12-23) a press on the wrong Sair lost the pairing.
  const HOME = "https://verso-0123456789abcdef0123.home.arpa:7340";
  await app.open("?host=mobile");
  await signedIn(page);
  await page.evaluate(
    ([url, home]) => {
      const h = window.__harness.core.handlers;
      window.__left = [];
      h.server_accounts = () =>
        [
          { url: home, email: "sergio@casa.lan", name: "Sérgio", paired: true },
          { url, email: "ana@casa.lan", name: "Ana" },
        ].filter((a) => !window.__left.includes(a.url));
      h.server_sign_out = ({ url: u }) => (window.__left.push(u), null);
    },
    [URL, HOME],
  );
  await servers(app, page);
  const home = page.locator(`section.srv[data-url="${HOME}"]`);
  const q = page.getByRole("alertdialog");
  await home.getByRole("button", { name: /^Sair: / }).click();
  await expect(q).toContainText(`os arquivos continuam neste ${deviceWord(page)}`);
  await expect(q).toContainText("será preciso parear de novo");
  await q.getByRole("button", { name: "Continuar conectado" }).click();
  await expect(home).toBeVisible();
  expect(await app.calls("server_sign_out")).toEqual([]);
  // A server signed in to with a code or a password: nothing about pairing.
  const other = page.locator(`section.srv[data-url="${URL}"]`);
  await other.getByRole("button", { name: "Sair: 192.168.1.9:7340" }).click();
  await expect(q).not.toContainText("parear");
  await q.getByRole("button", { name: "Sair" }).click();
  await expect(other).toHaveCount(0);
  await expect(home).toBeVisible();
  expect((await app.calls("server_sign_out")).map((c) => c.url)).toEqual([URL]);
});

test("the address typed as the app shows it: filled in whole; words that are no address are said so", async ({ app, page }) => {
  await app.open("?host=mobile");
  await signedIn(page);
  await servers(app, page);
  const form = page.locator(".srv-connect").first();
  const address = form.getByLabel("Endereço do servidor");
  await address.fill("o servidor de casa");
  await address.press("Enter");
  await expect(form.getByRole("status")).toContainText("Isto não é um endereço de servidor.");
  expect(await app.calls("server_sign_in")).toEqual([]);
  await address.fill("192.168.3.148:7401");
  await address.press("Enter");
  await expect.poll(async () => (await app.calls("server_sign_in")).at(-1)).toMatchObject({ url: "http://192.168.3.148:7401" });
  await expect(address).toHaveValue("http://192.168.3.148:7401");
  await expect(form.locator(".srv-code")).toHaveText("ABCD-1234");
});
