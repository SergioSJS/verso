// The window's settings on a server follow the account (ADR 0073 item 5),
// and only the account: in a browser two people share, what one approved
// — the embed origins above all, a page let into the notes — never
// reaches the other. The settings this browser keeps say whose they are,
// and are dropped when another account signs in, or on sign-out.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { Window } from "happy-dom";

const win = new Window({ url: "https://verso.test/" });
for (const name of ["window", "document", "location", "localStorage", "addEventListener", "dispatchEvent", "Event"]) {
  const v = name === "window" ? win : win[name];
  globalThis[name] = typeof v === "function" && name !== "Event" ? v.bind(win) : v;
}

/** What `GET /api/me/settings` answers, and its revision: a write over
 *  another revision, or naming none, is refused (409), as the server does. */
let kept = null;
let revision = 0;
/** The settings each accepted write sent. */
const writes = [];
/** How many writes still to come another window wins (its own write lands
 *  first: this one is refused). */
let raced = 0;
/** The notices the page gave. */
const notices = [];
globalThis.fetch = async (path, init = {}) => {
  const key = `${init.method ?? "GET"} ${path}`;
  if (key === "GET /api/me/settings") return new Response(JSON.stringify({ settings: kept, revision: `r${revision}` }), { status: 200 });
  if (key === "PUT /api/me/settings") {
    const body = JSON.parse(init.body);
    if (raced > 0) {
      raced -= 1;
      revision += 1;
    }
    if (body.base !== `r${revision}`) {
      return new Response(JSON.stringify({ error: "stale", message: "stale" }), { status: 409 });
    }
    kept = body.settings;
    revision += 1;
    writes.push(body.settings);
    return new Response(JSON.stringify({ revision: `r${revision}` }), { status: 200 });
  }
  return new Response("null", { status: 200 });
};

await esbuild.build({
  entryPoints: ["src/web/settingsSync.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/settingsSync.test-bundle.mjs",
  logLevel: "error",
});
const { pullSettings, forgetSettings, pushSettings } = await import("./.bundles/settingsSync.test-bundle.mjs");

const ana = { id: "ana" };
const bia = { id: "bia" };
const anas = JSON.stringify({ theme: "dark", embedOrigins: ["http://192.168.1.20:8123"] });
const bias = JSON.stringify({ theme: "light", embedOrigins: [] });
const stored = () => localStorage.getItem("verso.settings");

beforeEach(() => {
  localStorage.clear();
  kept = null;
  revision = 0;
  writes.length = 0;
});

describe("The settings this browser keeps", () => {
  test("are not another account's, even when the new one has none on the server", async () => {
    kept = anas;
    await pullSettings(ana);
    assert.equal(stored(), anas);
    kept = null;
    await pullSettings(bia);
    assert.equal(stored(), null, "Ana's approved embed origins reached Bia");
  });

  test("are the new account's own when it has some", async () => {
    kept = anas;
    await pullSettings(ana);
    kept = bias;
    await pullSettings(bia);
    assert.equal(stored(), bias);
  });

  test("stay the same account's between its visits", async () => {
    kept = anas;
    await pullSettings(ana);
    kept = null;
    await pullSettings(ana);
    assert.equal(stored(), anas);
  });

  test("of no known account — from before this was kept — are dropped", async () => {
    localStorage.setItem("verso.settings", anas);
    await pullSettings(bia);
    assert.equal(stored(), null);
  });

  test("are forgotten on sign-out", async () => {
    kept = anas;
    await pullSettings(ana);
    forgetSettings();
    assert.equal(stored(), null);
    kept = null;
    await pullSettings(ana);
    assert.equal(stored(), null, "nothing of before comes back");
  });
});

pushSettings((title, sentence) => notices.push({ title, sentence }));

/** The window saves `text` as its settings and asks for them to be written
 *  back at once; resolves when they were. */
function save(text) {
  localStorage.setItem("verso.settings", text);
  dispatchEvent(new Event("verso:settings-saved"));
  return new Promise((done) => {
    addEventListener("verso:settings-pushed", () => done(), { once: true });
    dispatchEvent(new Event("verso:settings-flush"));
  });
}

describe("A change written back to the account (Atlas bug hunt 2026-12-03)", () => {
  test("never undoes what another browser changed since this one read them", async () => {
    kept = JSON.stringify({ theme: "dark", embedOrigins: ["http://192.168.1.20:8123"], lang: "pt" });
    await pullSettings(ana);
    // The phone revokes the origin meanwhile.
    kept = JSON.stringify({ theme: "dark", embedOrigins: [], lang: "pt" });
    revision += 1;
    // This browser, on its start-up copy, changes the language.
    await save(JSON.stringify({ theme: "dark", embedOrigins: ["http://192.168.1.20:8123"], lang: "en" }));
    assert.deepEqual(JSON.parse(kept), { theme: "dark", embedOrigins: [], lang: "en" }, "the revoked origin came back");
  });

  test("whose start-up read failed, writes only what it changed", async () => {
    localStorage.setItem("verso.settings.account", "https://verso.test ana");
    localStorage.setItem("verso.settings", JSON.stringify({ theme: "light", lang: "pt" }));
    const fetched = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new TypeError("no network");
    };
    await pullSettings(ana);
    globalThis.fetch = fetched;
    kept = JSON.stringify({ theme: "dark", lang: "pt" });
    await save(JSON.stringify({ theme: "light", lang: "en" }));
    assert.deepEqual(JSON.parse(kept), { theme: "dark", lang: "en" });
  });

  test("of an account with none kept writes them all", async () => {
    localStorage.setItem("verso.settings.account", "https://verso.test ana");
    localStorage.setItem("verso.settings", JSON.stringify({ theme: "light" }));
    await pullSettings(ana);
    await save(JSON.stringify({ theme: "light", lang: "en" }));
    assert.deepEqual(JSON.parse(kept), { theme: "light", lang: "en" });
  });

  test("with nothing changed writes nothing", async () => {
    kept = JSON.stringify({ theme: "dark" });
    await pullSettings(ana);
    await save(JSON.stringify({ theme: "dark" }));
    assert.equal(writes.length, 0);
  });
});

describe("A change to a list of settings (review 2026-12-06)", () => {
  const A = "http://192.168.1.20:8123";
  const B = "http://192.168.1.21:8123";
  const C = "http://192.168.1.22:8123";

  test("never brings back an embed origin another browser revoked", async () => {
    kept = JSON.stringify({ lang: "pt", embedOrigins: [A, B] });
    await pullSettings(ana);
    // The phone revokes A meanwhile.
    kept = JSON.stringify({ lang: "pt", embedOrigins: [B] });
    revision += 1;
    // This browser, on its start-up copy, approves C.
    await save(JSON.stringify({ lang: "pt", embedOrigins: [A, B, C] }));
    assert.deepEqual(JSON.parse(kept), { lang: "pt", embedOrigins: [B, C] }, "the revoked origin came back");
  });

  test("keeps what another browser approved, and takes away what this one revoked", async () => {
    kept = JSON.stringify({ embedOrigins: [A, B], mapTileOrigins: [] });
    await pullSettings(ana);
    kept = JSON.stringify({ embedOrigins: [A, B, C], mapTileOrigins: ["https://tiles.example"] });
    revision += 1;
    await save(JSON.stringify({ embedOrigins: [B], mapTileOrigins: [] }));
    assert.deepEqual(JSON.parse(kept), { embedOrigins: [B, C], mapTileOrigins: ["https://tiles.example"] });
  });

  test("inside a map of settings, changes only the entries this browser changed", async () => {
    kept = JSON.stringify({ hiddenFromTree: { f1: ["a", "b"] }, hotkeys: { save: "Mod-s" } });
    await pullSettings(ana);
    kept = JSON.stringify({ hiddenFromTree: { f1: ["b"], f2: ["x"] }, hotkeys: { save: "Mod-s", find: "Mod-f" } });
    revision += 1;
    await save(JSON.stringify({ hiddenFromTree: { f1: ["a", "b", "c"] }, hotkeys: { save: "Mod-Shift-s" } }));
    assert.deepEqual(JSON.parse(kept), {
      hiddenFromTree: { f1: ["b", "c"], f2: ["x"] },
      hotkeys: { save: "Mod-Shift-s", find: "Mod-f" },
    });
  });

  test("with nothing changed elsewhere, is this window's list as it is, its order too", async () => {
    kept = JSON.stringify({ lookRecent: ["a.verso-theme", "b.verso-theme"] });
    await pullSettings(ana);
    await save(JSON.stringify({ lookRecent: ["b.verso-theme", "a.verso-theme"] }));
    assert.deepEqual(JSON.parse(kept), { lookRecent: ["b.verso-theme", "a.verso-theme"] });
  });
});

describe("A write the account keeps refusing (review 2026-12-06)", () => {
  test("is read again and made anew over the account's, once refused", async () => {
    kept = JSON.stringify({ lang: "pt", embedOrigins: ["http://192.168.1.20:8123"] });
    await pullSettings(ana);
    raced = 1;
    await save(JSON.stringify({ lang: "en", embedOrigins: ["http://192.168.1.20:8123"] }));
    assert.deepEqual(JSON.parse(kept), { lang: "en", embedOrigins: ["http://192.168.1.20:8123"] });
    assert.equal(notices.length, 0);
  });

  test("is said to the person, never lost in silence", async () => {
    kept = JSON.stringify({ lang: "pt" });
    await pullSettings(ana);
    raced = 99;
    await save(JSON.stringify({ lang: "en" }));
    assert.deepEqual(JSON.parse(kept), { lang: "pt" }, "nothing written");
    assert.equal(notices.length, 1, "the page said nothing");
    assert.ok(notices[0].title && notices[0].sentence);
    // Its next change carries this one along.
    raced = 0;
    await save(JSON.stringify({ lang: "en", theme: "dark" }));
    assert.deepEqual(JSON.parse(kept), { lang: "en", theme: "dark" });
  });
});
