// Focus mode (src/focusMode.ts, css/chrome.css): the status bar leaves with
// the ribbon and the bars, so a failure is said where a phone says it —
// the line at the top of the work (screen/frame.ts), shown in focus mode
// too — and an old failure, never seen on a desktop, is not raised when
// focus mode begins (Fable 2026-11-21 sound-web I3: "every action gives
// visible feedback" had no carrier there).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("focus mode hides the status bar and shows the failure line", () => {
  const css = read("css/chrome.css");
  assert.match(css, /html\.focus-mode :is\([^)]*\.status-bar[^)]*\)[^{]*\{ display: none !important; \}/, "the bar leaves");
  assert.match(css, /html\.focus-mode \.failed-line:not\(\[hidden\]\) \{ display: flex; \}/, "the failure line stays");
});

test("a failure from before focus mode is not raised when it begins", () => {
  assert.match(read("src/focusMode.ts"), /dispatchEvent\(new CustomEvent\("verso:focus-mode", \{ detail: on \}\)\)/);
  assert.match(read("src/screen/frame.ts"), /addEventListener\("verso:focus-mode", \(e\) => \{\n\s+if \(\(e as CustomEvent<boolean>\)\.detail && !narrow\.matches\) failedLine\.hidden = true;/);
  // The failures that reach the line: the core's and the window's own (errors.ts).
  assert.match(read("src/errors.ts"), /dispatchEvent\(new CustomEvent\("verso:failed"/);
});
