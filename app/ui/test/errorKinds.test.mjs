// An error of the core is told by its kind, never by its English text: a
// new name beside its case twin (spec Q8, decided 2026-10-12) has a kind
// of its own, said as an answer — a name to choose again.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/errorKinds.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/errorKinds.test-bundle.mjs",
  logLevel: "error",
});
const { REFUSALS: R, KEPT_AT_TABLE, TABLE_LEFT, signedOutOf, terminalNotAllowed, PHONE, isTableClosed, caseTwin, isTransport, consoleLine, errorParts, levelOf, redact } = await import("./.bundles/errorKinds.test-bundle.mjs");

describe("The case refusal is told by its kind", () => {
  test("the contract's case_twin is a case twin, whatever its text", () => {
    assert.equal(caseTwin({ kind: "case_twin", message: "" }), true);
    assert.equal(caseTwin({ kind: "case_twin", message: "nome recusado" }), true);
  });
  test("a refusal of another kind is not, even with the old text", () => {
    assert.equal(caseTwin({ kind: "refused", message: "a name that differs only in case from another entry" }), false);
    assert.equal(caseTwin({ kind: "exists", message: "" }), false);
    assert.equal(caseTwin("differs only in case"), false);
  });
  test("it is an answer, kept in the log as INFO, as a name taken is", () => {
    assert.equal(levelOf("case_twin"), "INFO");
    assert.equal(levelOf("exists"), "INFO");
    assert.equal(levelOf("refused"), "ERROR");
    // A phone told a command is not for it is told an answer, not a fault.
    assert.equal(levelOf("not_on_phone"), "INFO");
    assert.equal(levelOf("phone_reads"), "INFO");
    assert.deepEqual([...PHONE].sort(), ["not_on_phone", "phone_reads"]);
    assert.equal(levelOf(""), "ERROR");
  });
  test("a message of the window's own has no kind", () => {
    assert.deepEqual(errorParts("plain"), { kind: "", message: "plain" });
    assert.deepEqual(errorParts({ kind: "case_twin", message: "m" }), { kind: "case_twin", message: "m" });
  });
});

// A command the person triggered that failed writes one line to DevTools'
// console (the maintainer, 2026-10-14: "are you logging this?"): never
// `console.error`, which the e2e suite fails a test on and the window takes
// for an accident of its own; and never a secret.
describe("The console's line for a failure", () => {
  test("a fault is a warning, with its kind and the core's text", () => {
    assert.deepEqual(consoleLine({ kind: "failed", message: "error sending request" }), { level: "warn", text: "Verso: failed: error sending request" });
    assert.deepEqual(consoleLine("plain"), { level: "warn", text: "Verso: plain" });
  });
  test("an answer is information", () => {
    assert.deepEqual(consoleLine({ kind: "exists", message: "a.md" }), { level: "info", text: "Verso: exists: a.md" });
    assert.deepEqual(consoleLine({ kind: "not_found", message: "a.md" }), { level: "info", text: "Verso: not_found: a.md" });
  });
  test("nothing secret reaches it", () => {
    assert.equal(redact("Authorization: Bearer abc.def"), "Authorization: Bearer …");
    assert.equal(redact('{"token":"s3cr3t","name":"Ana"}'), '{"token":"…","name":"Ana"}');
    assert.equal(redact("POST /api/device/poll?code=WXYZ-1234&poll=p1"), "POST /api/device/poll?code=…&poll=…");
    assert.equal(consoleLine({ kind: "refused", message: "password=hunter2 refused" }).text, "Verso: refused: password=… refused");
  });
});

describe("A lost connection is not a file in the cloud", () => {
  test("the bridge's transport failure is told by its flag, not its text", () => {
    assert.equal(isTransport({ kind: "unavailable", message: "Sem conexão", transport: true }), true);
    // The core's own `unavailable` (ADR 0043's placeholder) is not.
    assert.equal(isTransport({ kind: "unavailable", message: "placeholder" }), false);
    assert.equal(isTransport("x"), false);
    assert.equal(isTransport(null), false);
  });
});

describe("A closed table is a state to wait out", () => {
  test("the server's refusal is told by its text, and only a refusal", () => {
    assert.equal(isTableClosed({ kind: "refused", message: "a mesa está fechada" }), true);
    assert.equal(isTableClosed({ kind: "unavailable", message: "a mesa está fechada" }), false);
    assert.equal(isTableClosed({ kind: "refused", message: "not a table" }), false);
    assert.equal(isTableClosed(null), false);
  });
});

// A refusal tells what is refused, in the window's language, not the
// generic "that path cannot name a file" nor "only read" for a create.
describe("The refusals worded by the right a person lacks", () => {
  test("each of the server's sentences has a string", () => {
    assert.deepEqual(Object.keys(R).filter((k) => !k.includes("terminal") && k !== "sign in first").sort(), [
      "hidden from someone of its table, and outside it they would read it: show it to them first, or open the table if it is closed",
      "only the folder's owner deletes here",
      "only the folder's owner moves files out of a shared folder",
      "you may not create files here",
      "you may not delete this",
      "you may not move this",
      "you may not rename this",
      "you may only read this folder",
    ]);
  });
  test("what a table keeps is said with the server's own words (ADR 0113 K.2)", async () => {
    const { readFile } = await import("node:fs/promises");
    const contract = await readFile(new URL("../../../crates/verso-contract/src/lib.rs", import.meta.url), "utf8");
    for (const [name, words] of Object.entries({ KEPT_AT_TABLE, TABLE_LEFT })) {
      const said = contract.match(new RegExp(`${name}: &str =\\s*"([^"]+)"`))?.[1];
      assert.equal(said, words, name);
    }
  });
  test("outside a table the owner's rule says why, not 'you may not' (ADR 0113 B, amended 2026-10-31)", () => {
    assert.equal(R["only the folder's owner deletes here"], "errOwnerDeletes");
    assert.equal(R["only the folder's owner moves files out of a shared folder"], "errOwnerMovesOut");
  });
});

// The terminal's refusals (ADR 0115; the Windows report of 2026-11-19):
// Cancelar on the host's dialog read "Esse caminho não pode nomear um
// arquivo da pasta. (the terminal was not allowed)" — the path sentence,
// with the core's English after it.
describe("The terminal's refusals", () => {
  test("every refusal the host words for the terminal has a string of its own", async () => {
    const { readFile } = await import("node:fs/promises");
    const host = await readFile(new URL("../../src-tauri/src/terminal.rs", import.meta.url), "utf8");
    const said = [...host.matchAll(/refused\(\s*"([^"]+)"/g)].map((m) => m[1]);
    assert.ok(said.length >= 4, said.join(" | "));
    for (const message of said) assert.ok(R[message]?.startsWith("errTerminal"), message);
  });
  test("the person's no is told apart: the tab asks again", () => {
    assert.equal(terminalNotAllowed({ kind: "refused", message: "the terminal was not allowed" }), true);
    assert.equal(terminalNotAllowed({ kind: "refused", message: "the terminal is off: Settings › Features turns it on" }), false);
    assert.equal(terminalNotAllowed({ kind: "failed", message: "the terminal was not allowed" }), false);
    assert.equal(terminalNotAllowed({ kind: "refused", message: "not a path of the folder: a" }), false);
  });
});

// A server that ended this device's session (verso-server src/http.rs) read
// "that path cannot name a file of the folder (sign in first)" on a phone,
// 2026-12-23.
test("a session a server ended has words of its own", () => {
  assert.equal(R["sign in first"], "errSignedOut");
  assert.equal(signedOutOf({ kind: "refused", message: "sign in first" }), true);
  assert.equal(signedOutOf({ kind: "refused", message: "you may only read this folder" }), false);
  assert.equal(signedOutOf({ kind: "failed", message: "sign in first" }), false);
  // The server's to end: no fault of the app's in its log.
  assert.equal(levelOf("refused", "sign in first"), "WARN");
  assert.equal(levelOf("refused", "you may only read this folder"), "ERROR");
});
