// The question of a fresh proof (ADR 0083 item 6) as the desktop app asks
// it: the web's dialog, the password only — no passkey offered, and the
// line says so — sent by the way it is given (the host's `server_prove`),
// a wrong password said in place, true once taken, false on Cancel.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { Window } from "happy-dom";

const win = new Window({ url: "tauri://localhost/" });
for (const name of ["window", "document", "location", "HTMLElement", "Node", "Element", "localStorage", "addEventListener", "dispatchEvent"]) {
  globalThis[name] = name === "window" ? win : win[name];
}
Object.defineProperty(globalThis, "navigator", { value: win.navigator, configurable: true });

// One bundle, so that the dialog and the test share one ApiError.
await esbuild.build({
  stdin: { contents: 'export { proofDialog } from "./src/web/proveDialog"; export { ApiError } from "./src/web/api";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/proveDialog.test-bundle.mjs",
  logLevel: "error",
});
const { proofDialog, ApiError } = await import("./.bundles/proveDialog.test-bundle.mjs");

const settle = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("The proof dialog with the password only", () => {
  test("offers no passkey, sends the typed password, and is answered true", async () => {
    const sent = [];
    const answered = proofDialog({ password: async (typed) => void sent.push(typed), passkey: null });
    const dialog = document.querySelector("dialog");
    assert.ok(dialog, "the dialog is shown");
    const passkey = [...dialog.querySelectorAll("button")].find((b) => /passkey/i.test(b.textContent));
    assert.equal(passkey.hidden, true, "no passkey in a window that cannot offer one");
    assert.ok(!/passkey/i.test(dialog.querySelector("#web-prove-lead").textContent), "the line asks for the password alone");
    const field = dialog.querySelector("input[type=password]");
    assert.equal(document.activeElement, field, "the focus is in the password");
    field.value = "a senha da conta";
    dialog.querySelector("form").dispatchEvent(new win.Event("submit", { cancelable: true }));
    assert.equal(await answered, true);
    assert.deepEqual(sent, ["a senha da conta"]);
    assert.equal(document.querySelector("dialog"), null, "closed once taken");
  });

  test("says a wrong password in place and stays open; Cancel answers false", async () => {
    const answered = proofDialog({
      password: async () => {
        throw new ApiError(403, "signin_failed", "wrong", null);
      },
      passkey: null,
    });
    const dialog = document.querySelector("dialog");
    dialog.querySelector("input[type=password]").value = "errada";
    dialog.querySelector("form").dispatchEvent(new win.Event("submit", { cancelable: true }));
    await settle();
    await settle();
    assert.match(dialog.querySelector("[role=alert]").textContent, /Senha errada|Wrong password/);
    const cancel = [...dialog.querySelectorAll("button")].find((b) => /Cancelar|Cancel/.test(b.textContent));
    cancel.click();
    assert.equal(await answered, false);
  });
});

// ADR 0112: a computer linked by the device code confirms with the
// system's own check and its own key; the password stays the way back.
describe("The proof dialog with this computer's own check", () => {
  const device = (run) => ({ label: "Confirm with Touch ID or the Mac's password", lead: "Confirm with Touch ID, or with your account's password.", run });
  const button = (dialog) => dialog.querySelector(".web-prove-device");

  test("offers the system's check first, focused, and is answered true by it", async () => {
    let asked = 0;
    const answered = proofDialog({ password: async () => assert.fail("no password"), passkey: null, device: device(async () => void asked++) });
    const dialog = document.querySelector("dialog");
    const check = button(dialog);
    assert.equal(check.hidden, false);
    assert.match(check.textContent, /Touch ID/);
    assert.equal(document.activeElement, check, "the focus is on the system's check");
    assert.match(dialog.querySelector("#web-prove-lead").textContent, /Touch ID/);
    assert.ok(dialog.querySelector("input[type=password]"), "the password stays in sight");
    check.click();
    assert.equal(await answered, true);
    assert.equal(asked, 1);
  });

  test("a cancelled check is said in words, the focus goes to the password, which still proves", async () => {
    const sent = [];
    const answered = proofDialog({
      password: async (typed) => void sent.push(typed),
      passkey: null,
      device: device(async () => {
        throw new ApiError(0, "device_cancelled", "The system's check was cancelled.", null);
      }),
    });
    const dialog = document.querySelector("dialog");
    button(dialog).click();
    await settle();
    await settle();
    assert.match(dialog.querySelector("[role=alert]").textContent, /cancelled/);
    const field = dialog.querySelector("input[type=password]");
    assert.equal(document.activeElement, field, "the way back has the focus");
    assert.equal(button(dialog).hidden, false, "the check may be tried again");
    field.value = "a senha da conta";
    dialog.querySelector("form").dispatchEvent(new win.Event("submit", { cancelable: true }));
    assert.equal(await answered, true);
    assert.deepEqual(sent, ["a senha da conta"]);
  });

  test("a server with no key for this computer hides the check and leaves the password", async () => {
    proofDialog({
      password: async () => {},
      passkey: null,
      device: device(async () => {
        throw new ApiError(404, "device_gone", "The server has no key for this computer.", null);
      }),
    });
    const dialog = document.querySelector("dialog");
    button(dialog).click();
    await settle();
    await settle();
    assert.equal(button(dialog).hidden, true);
    assert.match(dialog.querySelector("[role=alert]").textContent, /no key/);
  });

  test("without a check the dialog is the password's alone", () => {
    proofDialog({ password: async () => {}, passkey: null, device: null });
    const dialog = document.querySelector("dialog");
    assert.equal(button(dialog).hidden, true);
    assert.equal(document.activeElement, dialog.querySelector("input[type=password]"));
  });
});
