// A connection that died without closing (web/linkWatch.ts, the review of
// 2026-12-22): found from the silence after a request, never by a beat of
// its own, and never taken for a link that is only slow.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AGAIN, LinkWatch, QUIET, SILENT } from "../src/web/linkWatch.ts";

/** A watch over a clock moved by hand. `server`: whether it answers. */
function world({ server = true } = {}) {
  let now = 0;
  let timers = [];
  let n = 1;
  const w = { server, waiting: 0, unsent: 0, asks: 0, reaches: 0, dead: 0 };
  const watch = new LinkWatch({
    now: () => now,
    later: (f, ms) => (timers.push({ id: n, at: now + ms, f }), n++),
    cancel: (id) => void (timers = timers.filter((t) => t.id !== id)),
    waiting: () => w.waiting > 0,
    unsent: () => w.unsent,
    reach: async () => (w.reaches++, w.server),
    ask: () => void w.asks++,
    dead: () => (w.dead++, watch.stop()),
  });
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  w.pass = async (ms) => {
    const until = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > until) break;
      timers.shift();
      now = t.at;
      t.f();
      await settle();
    }
    now = until;
    await settle();
  };
  w.timers = () => timers.length;
  return { w, watch };
}

test("a window that asks nothing keeps no clock and sends nothing", async () => {
  const { w, watch } = world({ server: false });
  await w.pass(600_000);
  assert.deepEqual([w.asks, w.reaches, w.timers(), w.dead], [0, 0, 0, 0]);
  // Answered: quiet again.
  w.waiting = 1;
  watch.asked();
  w.waiting = 0;
  watch.heard();
  await w.pass(600_000);
  assert.deepEqual([w.asks, w.reaches, w.timers(), w.dead], [0, 0, 0, 0]);
});

test("a request met with silence, the server out of reach: dead within seconds", async () => {
  const { w, watch } = world({ server: false });
  w.waiting = 1;
  watch.asked();
  await w.pass(QUIET - 1);
  assert.equal(w.dead, 0);
  await w.pass(1);
  assert.equal(w.dead, 1);
});

test("a slow answer of a server in reach is no dead link, and is not asked for over and over", async () => {
  const { w, watch } = world();
  w.waiting = 1;
  watch.asked();
  await w.pass(SILENT - 1000);
  assert.equal(w.dead, 0);
  assert.ok(w.reaches <= 1 + Math.ceil(SILENT / AGAIN), `${w.reaches}`);
  w.waiting = 0;
  watch.heard();
  await w.pass(SILENT * 3);
  assert.equal(w.dead, 0);
});

test("silent though the server is in reach: asked on itself, and dead only when that is not answered", async () => {
  const { w, watch } = world();
  w.waiting = 1;
  watch.asked();
  await w.pass(SILENT + QUIET);
  assert.deepEqual([w.asks, w.dead], [1, 0]);
  // Answered: a long command goes on, never cut.
  watch.heard();
  await w.pass(SILENT / 2);
  assert.equal(w.dead, 0);
  await w.pass(SILENT * 2);
  assert.equal(w.dead, 1);
});

test("a picture still leaving is a link that works", async () => {
  const { w, watch } = world({ server: false });
  w.waiting = 1;
  w.unsent = 1_000_000;
  watch.asked();
  for (let i = 0; i < 20; i++) {
    w.unsent -= 40_000;
    await w.pass(QUIET);
  }
  assert.equal(w.dead, 0);
  // It stops leaving: dead.
  await w.pass(QUIET * 2);
  assert.equal(w.dead, 1);
});

test("the network said gone, or the page back after a while: looked at once", async () => {
  const gone = world({ server: false });
  gone.watch.look();
  await gone.w.pass(0);
  assert.equal(gone.w.dead, 1);
  const fine = world();
  fine.watch.look();
  fine.watch.heard();
  await fine.w.pass(600_000);
  assert.deepEqual([fine.w.asks, fine.w.dead], [1, 0]);
});
