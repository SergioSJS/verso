// The server's own pages (`src/web/pages.ts`), driven in node over
// happy-dom with the API answered by the test: what a page shows, and
// what it sends, for the cases a browser run would take minutes to reach.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { Window } from "happy-dom";

const win = new Window({
  url: "https://verso.test/",
  settings: { navigation: { disableMainFrameNavigation: true } },
});
for (const name of ["window", "document", "location", "history", "HTMLElement", "Node", "Element", "localStorage", "addEventListener", "dispatchEvent", "CustomEvent"]) {
  globalThis[name] = name === "window" ? win : win[name];
}
Object.defineProperty(globalThis, "navigator", { value: win.navigator, configurable: true });

/** What the API answers, by "METHOD path"; what was sent, in order. */
let answers = {};
let sent = [];
globalThis.fetch = async (path, init = {}) => {
  const key = `${init.method ?? "GET"} ${path}`;
  sent.push({ key, body: init.body ? JSON.parse(init.body) : undefined });
  const queue = answers[key];
  const a = Array.isArray(queue) ? (queue.length > 1 ? queue.shift() : queue[0]) : queue;
  if (!a) return new Response(JSON.stringify({ error: "not_found", message: key }), { status: 404 });
  return new Response(JSON.stringify(a.body ?? null), { status: a.status ?? 200 });
};

await esbuild.build({
  entryPoints: ["src/web/pages.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/webPages.test-bundle.mjs",
  // yaml (the merge by block, ADR 0122) is CommonJS in node: a require of its own.
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  logLevel: "error",
});
const pages = await import("./.bundles/webPages.test-bundle.mjs");

const account = { id: "a1", email: "bia@casa.example", name: "Bia", lang: "pt", admin: false, mayCreate: false };

/** Let the page's promises and timers run. */
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Wait until `check` holds, or fail saying `what`. */
async function until(check, what, ms = 2000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) assert.fail(`${what}: ${document.body.textContent}`);
    await settle(5);
  }
}

/** The person enters `code` in the device page's field, as typed or
 *  pasted from the app's screen, and sends it. */
async function enter(code) {
  await until(() => document.querySelector("main form input"), "the code's field is shown");
  const input = document.querySelector("main form input");
  input.value = code;
  document.querySelector("main form button[type=submit]").click();
}

beforeEach(() => {
  answers = {};
  sent = [];
  document.body.innerHTML = "";
});

describe("The device page", () => {
  // A link carries no code the page takes (decided 2026-10-14, ADR 0083
  // As built): a link sent by someone else names their device, and a
  // click must not stand for having looked at one's own app.
  test("with a code in its address, shows the field empty and sends nothing until a code is entered", async () => {
    win.happyDOM.setURL("https://verso.test/device?code=TVWX-ZBCD");
    answers["POST /api/device/describe"] = { body: { code: "CDFG-HJKL", device: "Verso · MacBook", address: "127.0.0.1", asked: "2026-10-13T12:00:00Z" } };
    await pages.devicePage(account);
    await until(() => document.querySelector("main form input"), "the code's field is shown");
    await settle(20);
    const input = document.querySelector("main form input");
    assert.equal(input.value, "", "the field is not filled from the address");
    assert.ok(input.labels?.length || document.querySelector(`label[for="${input.id}"]`), "the field has a label");
    assert.ok(!document.querySelector("main").textContent.includes("TVWX-ZBCD"), "the address's code is not shown");
    assert.deepEqual(sent, [], "nothing is sent before a code is entered");
    await enter("cdfg hjkl");
    await until(() => sent.length === 1, "the entered code is sent");
    assert.deepEqual(sent, [{ key: "POST /api/device/describe", body: { code: "CDFG-HJKL" } }], "only the entered code");
  });

  // A name in a right-to-left script, inside a left-to-right sentence:
  // unisolated, its direction would carry into the words around it.
  const name = "Verso · מחשב 2";
  const asked = { code: "BCDF-GHJK", device: name, address: "203.0.113.5", asked: "2026-10-13T12:00:00Z" };

  test("puts the device's name, wherever it says it, in a <bdi> of its own", async () => {
    win.happyDOM.setURL("https://verso.test/device");
    answers["POST /api/device/describe"] = { body: asked };
    await pages.devicePage(account);
    await enter("BCDF-GHJK");
    await until(() => document.querySelector("#device-ask"), "the question is shown");
    const main = document.querySelector("main");
    const isolated = [...main.querySelectorAll("bdi")].filter((b) => b.textContent === name);
    // The lead, the facts, the approve button.
    assert.equal(isolated.length, 3, main.innerHTML);
    const outside = main.cloneNode(true);
    for (const b of outside.querySelectorAll("bdi")) b.remove();
    assert.ok(!outside.textContent.includes("מחשב"), `the name outside a <bdi>: ${outside.innerHTML}`);
    const approve = [...main.querySelectorAll("button")].find((b) => b.type === "submit");
    assert.equal(approve.textContent, `Aprovar este aparelho: ${name}`);
  });
});

describe("The device page told to wait", () => {
  const asked = { code: "BCDF-GHJK", device: "Verso · MacBook", address: "127.0.0.1", asked: "2026-10-13T12:00:00Z" };
  const wait = { status: 429, body: { error: "too_many", message: "wait", retry: 1 } };
  const status = () => [...document.querySelectorAll("[role=status]")].map((n) => n.textContent).join(" ");

  test("says it is waiting, and asks again by itself", async () => {
    win.happyDOM.setURL("https://verso.test/device");
    answers["POST /api/device/describe"] = [wait, { body: asked }];
    answers["POST /api/device/approve"] = [wait, { body: null }];
    await pages.devicePage(account);
    await enter("BCDF-GHJK");
    await until(() => status().includes("1 s"), "the wait is said");
    assert.ok(!document.body.textContent.includes("Tente de novo"), "not a dead end");
    await until(() => document.querySelector("#device-ask"), "the question, once the wait is past", 3000);
    document.querySelector("button[type=submit]").click();
    await until(() => status().includes("1 s"), "the approval's wait is said");
    await until(() => document.body.textContent.includes("Pronto."), "approved after the wait", 3000);
    assert.deepEqual(
      sent.map((x) => x.key),
      ["POST /api/device/describe", "POST /api/device/describe", "POST /api/device/approve", "POST /api/device/approve"],
    );
  });
});

describe("The sign-in link page", () => {
  const token = "um-token-de-teste";
  const path = `/api/signin/link/${token}`;

  test("names the account and waits for a click before it signs in", async () => {
    win.happyDOM.setURL(`https://verso.test/signin-link/${token}`);
    answers[`GET ${path}`] = { body: { email: "bia@casa.example" } };
    answers[`POST ${path}`] = { body: { csrf: "c" } };
    await pages.signInLinkPage(token);
    await until(() => document.querySelector("main button"), "the question is shown");
    await settle(20);
    assert.deepEqual(
      sent.map((s) => s.key),
      [`GET ${path}`],
      "nothing is used before the click",
    );
    const main = document.querySelector("main");
    assert.ok(main.textContent.includes("Entrar como bia@casa.example?"), main.innerHTML);
    const go = main.querySelector("button");
    assert.equal(document.activeElement, go, "the button has the focus");
    assert.equal(go.textContent, "Entrar");
    // The button is named by its words, and described by the question.
    const described = go
      .getAttribute("aria-describedby")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    assert.ok(described.includes("Entrar como bia@casa.example?"), main.innerHTML);
    go.click();
    await until(() => sent.length === 2, "the click uses the link");
    assert.equal(sent[1].key, `POST ${path}`);
  });

  test("says a used or expired link in the person's words, and sends nothing more", async () => {
    win.happyDOM.setURL(`https://verso.test/signin-link/${token}`);
    answers[`GET ${path}`] = { status: 404, body: { error: "link_gone", message: "gone" } };
    await pages.signInLinkPage(token);
    await until(() => document.querySelector("main")?.textContent.includes("link"), "the link is said gone");
    assert.equal(document.querySelector("main button"), null);
    assert.deepEqual(sent.map((s) => s.key), [`GET ${path}`]);
  });
});

describe("The pairing page", () => {
  // The owner's phone pairs through the internet link too (ADR 0117 D5,
  // R3): there the page says it is the link, and nothing of the network's
  // own certificate, whose warning a link never shows.
  const tofu = /certificado que o próprio app fez|certificate the app itself made/;

  test("through the link: the link's words, no certificate warning, and the typed code sent", async () => {
    win.happyDOM.setURL("https://mesa.trycloudflare.com/pair");
    answers["POST /api/pair"] = { status: 404, body: { error: "not_found", message: "closed" } };
    pages.pairPage(true);
    const main = document.querySelector("main");
    assert.match(main.textContent, /link na internet|internet link/);
    assert.doesNotMatch(main.textContent, tofu);
    await enter("bcdf ghjk");
    await until(() => sent.length === 1, "the typed code is sent");
    assert.deepEqual(sent, [{ key: "POST /api/pair", body: { token: "bcdf ghjk" } }]);
    // No window open in the app: said in words, not as a code.
    await until(() => document.querySelector("[role=alert]"), "the refusal is said");
    assert.match(document.querySelector("[role=alert]").textContent, /Parear um celular|Pair a phone/);
  });

  test("on the network: the certificate warning, as before", () => {
    win.happyDOM.setURL("https://192.168.1.20:51234/pair");
    pages.pairPage(false);
    assert.match(document.querySelector("main").textContent, tofu);
  });
});

describe("The invitation page, a name someone at the table has", () => {
  // Every way into a table asks the name (decided 2026-12-06): on a clash
  // the server answers `name_taken` and the page asks another right there,
  // then goes on with the join; nobody is turned away for good.
  const token = "um-convite";
  const offer = { email: null, folder: "Campanha", role: "reader" };
  const taken = { status: 409, body: { error: "name_taken", message: "taken" } };
  const alert = () => [...document.querySelectorAll("[role=alert]")].map((n) => n.textContent).join(" ");

  test("a new account: says the name is taken here, puts the focus back on the name, and joins with another", async () => {
    win.happyDOM.setURL(`https://verso.test/invite/${token}`);
    answers[`GET /api/invite/${token}`] = { body: offer };
    answers[`POST /api/invite/${token}`] = [taken, { body: { done: { open: "f1" } } }];
    await pages.invitePage(token);
    await until(() => document.querySelector("main form"), "the form is shown");
    const made = document.querySelector("main form");
    const [email, name, password] = made.querySelectorAll("input");
    email.value = "ana@casa.example";
    name.value = "Admin";
    password.value = "uma senha longa da mesa";
    made.querySelector("button[type=submit]").click();
    await until(() => /mesa já usa esse nome|table already goes by that name/.test(alert()), "the clash is said");
    assert.match(alert(), /Escolha outro para entrar|Pick another to join/);
    assert.equal(document.activeElement, name, "the name's field has the focus");
    name.value = "Ana";
    made.querySelector("button[type=submit]").click();
    await until(() => sent.filter((s) => s.key === `POST /api/invite/${token}`).length === 2, "sent again");
    assert.equal(sent.at(-1).body.name, "Ana");
  });

  test("an account signed in: asks a new name, says why, and joins with it", async () => {
    win.happyDOM.setURL(`https://verso.test/invite/${token}`);
    const join = `POST /api/invite/${token}/join`;
    answers[`GET /api/invite/${token}`] = { body: offer };
    answers[join] = [taken, { body: { open: "f1" } }];
    await pages.invitePage(token, account);
    await until(() => document.querySelector("main form button[type=submit]"), "the join button is shown");
    document.querySelector("main form button[type=submit]").click();
    await until(() => document.querySelector("main form input"), "a field for another name is shown");
    const main = document.querySelector("main");
    // Why: her name, taken here, is the same at every table.
    assert.match(main.textContent, /já usa o nome Bia|already goes by Bia/);
    assert.match(main.textContent, /mesmo em todas as mesas|same at every table/);
    const input = main.querySelector("form input");
    assert.ok(document.querySelector(`label[for="${input.id}"]`), "the field has a label");
    assert.equal(document.activeElement, input, "the field has the focus");
    input.value = "Bia Souza";
    main.querySelector("form button[type=submit]").click();
    await until(() => sent.filter((s) => s.key === join).length === 2, "joined again");
    assert.deepEqual(sent.filter((s) => s.key === join).map((s) => s.body), [{}, { name: "Bia Souza" }]);
  });
});

describe("The invitation page, one way in at a time", () => {
  // A new player typed the password she wanted in the form for those who
  // have an account, which came first (the VTT review of 2026-12-22).
  const token = "convite-da-mesa";
  const offer = { email: null, folder: "Valdor", role: "reader", table: true };
  const main = () => document.querySelector("main");
  const open = async (body = offer) => {
    win.happyDOM.setURL(`https://verso.test/invite/${token}`);
    answers[`GET /api/invite/${token}`] = { body };
    await pages.invitePage(token);
    await until(() => document.querySelector("main form"), "a form is shown");
  };
  const newPassword = () => document.querySelector('main input[autocomplete="new-password"]');
  const other = () => document.querySelector("main .web-way");

  test("a browser no one used: the new account's form, the other way a plain link", async () => {
    win.localStorage.removeItem("verso.lastFolder");
    await open();
    assert.equal(document.querySelectorAll("main form").length, 1);
    assert.ok(newPassword(), "it asks for a new password");
    assert.match(main().querySelector("h1").textContent, /Entrar na mesa Valdor|Join the table Valdor/);
    // Under the server's own mark, no word of servers and roles.
    const said = main().textContent.replace(document.querySelector(".web-brand").textContent, "");
    assert.doesNotMatch(said, /leitura|leitor|reader|servidor|server/i);
    assert.equal(document.querySelectorAll("main .web-primary").length, 1);
    // What was typed stays when she looks at the other way and comes back.
    document.querySelector('main input[type="email"]').value = "ana@casa.example";
    other().click();
    assert.equal(newPassword(), null);
    assert.ok(document.querySelector('main input[autocomplete="current-password"]'));
    other().click();
    assert.equal(document.querySelector('main input[type="email"]').value, "ana@casa.example");
  });

  test("a browser that knew an account: signing in first, the new account a link", async () => {
    win.localStorage.setItem("verso.lastFolder", "abc");
    await open();
    assert.equal(newPassword(), null);
    other().click();
    assert.ok(newPassword());
    win.localStorage.removeItem("verso.lastFolder");
  });

  test("an e-mail that has an account goes to signing in, the e-mail there and why said", async () => {
    await open();
    answers[`POST /api/invite/${token}`] = { status: 409, body: { error: "exists", message: "exists" } };
    const [email, name, password] = document.querySelectorAll("main form input");
    email.value = "ana@casa.example";
    name.value = "Ana";
    password.value = "uma senha longa da mesa";
    document.querySelector("main form button[type=submit]").click();
    await until(() => document.querySelector('main input[autocomplete="current-password"]'), "the other form is shown");
    assert.equal(document.querySelector('main input[type="email"]').value, "ana@casa.example");
    assert.match(document.querySelector("main [role=alert]").textContent, /Já existe uma conta|has this e-mail already/);
  });

  test("a folder that is no table keeps its words; a used link signed in shows the way back in", async () => {
    await open({ ...offer, table: false });
    assert.match(main().textContent, /pasta “Valdor”|folder “Valdor”/);
    answers[`GET /api/invite/${token}`] = { status: 404, body: { error: "link_gone", message: "gone" } };
    await pages.invitePage(token, account);
    await until(() => document.querySelector('main a[href="/"]'), "the way back in is shown");
  });
});
