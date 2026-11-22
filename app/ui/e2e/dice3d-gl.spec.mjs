// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// 3D dice (ADR 0101): a session's many throws on one page. Each throw made
// a WebGL context of its own; WebKit (the engine of the Mac's app) counts a
// context made lost by the page until it is collected, and past sixteen it
// says "There are too many active WebGL contexts on this page, the oldest
// context will be lost" and "loseContext: context already lost", where the
// dice could stop drawing (2026-11-22). Twenty-five throws here, mine and
// another member's in a room, across theme changes: the page makes one
// context for the dice (the dice's canvas, `.dice3d-canvas`), the console
// says nothing of contexts, what the dice put on the graphics card is given
// back after each throw, and the last throw still draws dice.

import { test, expect } from "./fixtures.mjs";

test.describe.configure({ mode: "default" });

const NOTE = "Mesa.md";
const TEXT = ["# Mesa", "", "Ataque: `dice: 1d20+3` e dano `dice: 2d6`.", ""].join("\n");
const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null };
const THROWS = 25;
const GL_TALK = /too many active WebGL contexts|context already lost|context lost/i;

test("twenty-five throws on one page keep one WebGL context; the console stays quiet and the last throw still draws dice", { tag: "@gl" }, async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "the desktop's window is enough: the stage is the same");
  test.setTimeout(240_000);
  // Every canvas given a WebGL context, and what each live context holds on
  // the card (textures, buffers, framebuffers, renderbuffers): weakly, so
  // the counting keeps no context alive.
  await page.addInitScript(() => {
    const canvases = new WeakSet();
    const live = [];
    let made = 0;
    let dice = 0;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const ctx = get.call(this, kind, ...rest);
      if (ctx && /webgl/.test(String(kind)) && !canvases.has(this)) {
        canvases.add(this);
        made++;
        if (this.classList.contains("dice3d-canvas")) dice++;
        ctx.__held = 0;
        live.push(new WeakRef(ctx));
      }
      return ctx;
    };
    for (const proto of [globalThis.WebGLRenderingContext?.prototype, globalThis.WebGL2RenderingContext?.prototype]) {
      if (!proto) continue;
      for (const what of ["Texture", "Buffer", "Framebuffer", "Renderbuffer"]) {
        const create = proto[`create${what}`];
        const del = proto[`delete${what}`];
        proto[`create${what}`] = function (...a) {
          const o = create.apply(this, a);
          if (o) {
            this.__held = (this.__held ?? 0) + 1;
            (this.__kinds ??= {})[what] = (this.__kinds[what] ?? 0) + 1;
          }
          return o;
        };
        proto[`delete${what}`] = function (o) {
          if (o) {
            this.__held = (this.__held ?? 0) - 1;
            (this.__kinds ??= {})[what] = (this.__kinds[what] ?? 0) - 1;
          }
          return del.call(this, o);
        };
      }
    }
    window.__glCount = () => {
      let held = 0;
      const kinds = {};
      for (const r of live) {
        const c = r.deref();
        if (c && !c.isContextLost()) {
          held += c.__held;
          for (const [k, v] of Object.entries(c.__kinds ?? {})) kinds[k] = (kinds[k] ?? 0) + v;
        }
      }
      return { made, dice, held, kinds };
    };
  });
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem("verso.settings") ?? "{}");
    localStorage.setItem("verso.settings", JSON.stringify({ ...s, features: { ...(s.features ?? {}), dice3d: true }, dice3dLook: { ...(s.dice3dLook ?? {}), sound: false, soundChosen: true } }));
  });
  const said = [];
  page.on("console", (m) => {
    if (GL_TALK.test(m.text())) said.push(`${m.type()}: ${m.text()}`);
  });
  await app.open();
  if (!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl")))) test.skip(true, "no WebGL in this browser");
  await page.evaluate(() => (window.__harness.rooms.up = true));
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  await app.writeOutside(NOTE, TEXT);
  await app.folderChanged([NOTE], true);
  await app.quickOpen("Mesa");
  await expect.poll(async () => (await app.calls("collab_join")).length).toBeGreaterThan(0);
  const preview = page.locator(".preview:visible");
  const c = page.locator("canvas.dice3d-canvas");
  const times = [];
  const held = [];
  for (let i = 0; i < THROWS; i++) {
    // The theme changes now and then, as a person's does.
    if (i % 5 === 4) await page.evaluate(() => (document.documentElement.dataset.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
    const t0 = Date.now();
    // Every third throw is another member's, heard from the room.
    if (i % 3 === 2) await page.evaluate(([n, v]) => window.__harness.rooms.roll(n, "Bia", "2d6", null, [v, 7 - v]), [NOTE, 1 + (i % 6)]);
    else await preview.locator('.dice[data-dice="1d20+3"]').getByRole("button", { name: /^Rolar (1d20\+3|de novo)$/ }).first().click();
    await expect(c).toHaveCount(1);
    if (i === THROWS - 1) break;
    await page.keyboard.press("Escape");
    await expect(c).toHaveCount(0);
    times.push(Date.now() - t0);
    held.push((await page.evaluate(() => window.__glCount())).held);
  }
  await expect(c).toHaveAttribute("data-state", "resting", { timeout: 15_000 });
  // The dice alone, on a transparent page: the share of the strip they cover.
  const box = await c.boundingBox();
  const style = await page.addStyleTag({ content: "html,body,body *{background:transparent!important} body *:not(canvas.dice3d-canvas){visibility:hidden!important}" });
  const bare = await page.screenshot({ clip: box, omitBackground: true });
  await style.evaluate((e) => e.remove());
  const drawn = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const k = document.createElement("canvas");
    k.width = img.width;
    k.height = img.height;
    const x = k.getContext("2d");
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, k.width, k.height).data;
    let n = 0;
    for (let j = 3; j < d.length; j += 4) if (d[j] > 200) n++;
    return n / (d.length / 4);
  }, bare.toString("base64"));
  await page.keyboard.press("Escape");
  await expect(c).toHaveCount(0);
  const count = await page.evaluate(() => window.__glCount());
  const sorted = [...times].sort((a, b) => a - b);
  const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
  info.annotations.push(
    { type: "throw ms (median, slowest)", description: `${sorted[Math.floor(sorted.length / 2)]}, ${sorted[sorted.length - 1]}` },
    { type: "WebGL contexts made (all, the dice's)", description: `${count.made}, ${count.dice}` },
    { type: "held on the card after each throw", description: held.join(" ") },
    { type: "dice share of the strip", description: drawn.toFixed(4) },
    { type: "JS heap", description: heap === null ? "not told by this engine" : `${(heap / 1048576).toFixed(1)} MB` },
  );
  expect.soft(said, "no word of WebGL contexts in the console").toEqual([]);
  expect.soft(drawn, "the last throw draws dice").toBeGreaterThan(0.002);
  expect.soft(count.dice, "WebGL contexts made for the dice").toBe(1);
  // What a throw puts on the card is given back when it ends: the same after the last throw as after the second.
  expect.soft(held[held.length - 1], `held on the card after the throws (${held.join(" ")}; ${JSON.stringify(count.kinds)})`).toBe(held[1]);
});
