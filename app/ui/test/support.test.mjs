// The page where a person may support Verso: the same address in the app
// (Rust, which takes none from the window) and in a browser's window.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the app and a browser's window open one support page", () => {
  const ui = readFileSync("src/support.ts", "utf8").match(/SUPPORT_PAGE = "([^"]+)"/)?.[1];
  const app = readFileSync("../src-tauri/src/web.rs", "utf8").match(/fn open_support_page\(\)[^}]*open_in_browser\("([^"]+)"\)/)?.[1];
  assert.equal(ui, "https://ko-fi.com/meioorc");
  assert.equal(app, ui);
});
