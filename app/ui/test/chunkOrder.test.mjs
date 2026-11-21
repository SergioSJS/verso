// The web window's start, as the build splits it (ADR 0076's 2026-11-20
// amendment; Fable 2026-11-21 sound-web I5): twice a static import from
// web.ts blanked `/signin` (59f673ec, 2f5e9fcd) and no test said so. Built
// here with the build's own flags (package.json "build"), two facts:
//
// 1. What web.js runs before the server says who is signed in — its static
//    import closure — holds none of the window's modules: not src/main.ts,
//    not src/settings.ts, not src/notify/ (web.ts reaches them only by a
//    dynamic import, once the sign-in is done).
// 2. In what main.js runs, settings.ts runs before main.ts (main.ts reads
//    the settings as it starts; the other order broke the window on a
//    setting not yet made).
//
// Seen failing on f3d13049's pattern (`import { flash } from "./notify"`
// in web.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ui = fileURLToPath(new URL("..", import.meta.url));
const out = join(ui, "test/.bundles/chunkOrder");
rmSync(out, { recursive: true, force: true });
const r = await esbuild.build({
  absWorkingDir: ui,
  entryPoints: ["src/main.ts", "src/web.ts"],
  bundle: true,
  format: "esm",
  target: "es2022",
  splitting: true,
  outdir: out,
  chunkNames: "chunks/[name]-[hash]",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  metafile: true,
  logLevel: "error",
});
const outputs = r.metafile.outputs;
const key = (name) => Object.keys(outputs).find((k) => k.endsWith(`/chunkOrder/${name}`));

/** The modules an entry runs, in the order they run: its static imports
 *  first (depth first, in their order), then its own modules in the order
 *  the file holds them (esbuild's `// src/…` lines; nothing is wrapped). */
function runs(entry) {
  const seen = new Set();
  const order = [];
  const visit = (k) => {
    if (seen.has(k)) return;
    seen.add(k);
    for (const i of outputs[k].imports) if (i.kind === "import-statement" && !i.external) visit(i.path);
    const text = readFileSync(join(ui, k), "utf8");
    assert.doesNotMatch(text, /= __esm\(/, `${k}: a module wrapped to run later, the order below would not be the one run`);
    for (const m of text.matchAll(/^\/\/ (\S+)$/gm)) order.push(m[1]);
  };
  visit(entry);
  return order;
}

test("web.js runs none of the window's modules before the sign-in", () => {
  const web = key("web.js");
  assert.ok(web, "web.js built");
  const mods = runs(web);
  assert.ok(mods.includes("src/web.ts"), "the order is read from the files");
  const window = mods.filter((m) => m === "src/main.ts" || m === "src/settings.ts" || m.startsWith("src/notify/"));
  assert.deepEqual(window, [], `web.ts reaches the window's modules by a static import: ${window.join(", ")}`);
});

test("main.js runs settings.ts before main.ts", () => {
  const mods = runs(key("main.js"));
  const s = mods.indexOf("src/settings.ts");
  const m = mods.indexOf("src/main.ts");
  assert.ok(s >= 0 && m >= 0, "both are run by main.js");
  assert.ok(s < m, `settings.ts (${s}) runs before main.ts (${m})`);
});
