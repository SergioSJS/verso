// A browser window on a server folder not kept on the device: the
// connection drops, a request is queued meanwhile, a reconnect attempt
// fails (its close refuses the request as "offline"), the person asks
// again, and the link returns. Before, the refused request stayed in the
// queue and was sent with the retry: a chat line or a roll landed twice,
// a note was made after "failed". Now what is refused leaves the queue; a
// request for a folder kept on the device waits on, for its copy.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/web/refuseUnanswered.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/refuseUnanswered.test-bundle.mjs",
  logLevel: "error",
});
const { refuseUnanswered } = await import("./.bundles/refuseUnanswered.test-bundle.mjs");

function link() {
  const pending = new Map();
  const waiting = [];
  const refused = [];
  let next = 1;
  return {
    pending,
    waiting,
    refused,
    ask(cmd) {
      const id = next++;
      pending.set(id, { reject: () => refused.push(cmd) });
      waiting.push({ id, text: cmd });
      return id;
    },
    // The link returns: what waits is sent.
    back() {
      return waiting.splice(0).map((w) => w.text);
    },
  };
}

describe("A connection's close refuses what was not answered", () => {
  test("a refused request is never sent once the link returns", () => {
    const l = link();
    l.ask("table_say 1");
    // The reconnect attempt fails: its close refuses the queued line.
    refuseUnanswered(l.pending, l.waiting, false, { kind: "unavailable" });
    assert.deepEqual(l.refused, ["table_say 1"]);
    // Told "offline", the person sends again; the link returns.
    l.ask("table_say 2");
    assert.deepEqual(l.back(), ["table_say 2"], "only the retry is sent");
  });
  test("a folder kept on the device keeps what was not sent, for its copy", () => {
    const l = link();
    l.ask("write_note");
    refuseUnanswered(l.pending, l.waiting, true, { kind: "unavailable" });
    assert.deepEqual(l.refused, []);
    assert.equal(l.pending.size, 1);
    assert.deepEqual(l.back(), ["write_note"]);
  });
  test("a request sent and not answered is refused, kept folder or not", () => {
    const l = link();
    l.pending.set(99, { reject: () => l.refused.push("sent") });
    refuseUnanswered(l.pending, l.waiting, true, { kind: "unavailable" });
    assert.deepEqual(l.refused, ["sent"]);
  });
});
