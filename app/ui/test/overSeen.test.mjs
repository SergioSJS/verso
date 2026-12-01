// A write refused as "changed" over a file that holds exactly the text the
// tab last read or wrote goes over it once more (the same file, put back
// by git or saved unchanged by another program); a file whose text changed
// stays refused (invariant 11), and so does any other refusal.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/leaves/overSeen.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/overSeen.test-bundle.mjs",
  logLevel: "error",
});
const { writeOverSeen } = await import("./.bundles/overSeen.test-bundle.mjs");

/** A file on a disk: its text and revision, and the writes asked of it. */
function disk(text, revision) {
  const file = { text, revision, writes: [] };
  return {
    file,
    write: (mine) => async (over) => {
      file.writes.push(over);
      if (over !== file.revision) return { status: "error", error: { kind: "changed", message: "changed on disk" } };
      file.text = mine;
      file.revision = `${file.revision}+`;
      return { status: "ok", data: file.revision };
    },
    read: async () => ({ status: "ok", data: { text: file.text, revision: file.revision } }),
  };
}

test("over the revision read, one write", async () => {
  const d = disk("um", "r1");
  const tab = { revision: "r1", seen: { revision: "r1", text: "um" } };
  const r = await writeOverSeen(tab, d.write("um dois"), d.read);
  assert.deepEqual(r, { status: "ok", data: "r1+" });
  assert.deepEqual(d.file.writes, ["r1"]);
});

test("the same text written again from outside: the write goes over its new revision", async () => {
  const d = disk("um", "r2");
  const tab = { revision: "r1", seen: { revision: "r1", text: "um" } };
  const r = await writeOverSeen(tab, d.write("um dois"), d.read);
  assert.deepEqual(r, { status: "ok", data: "r2+" });
  assert.deepEqual(d.file.writes, ["r1", "r2"]);
  assert.equal(d.file.text, "um dois");
  assert.deepEqual(tab, { revision: "r2", seen: { revision: "r2", text: "um" } });
});

test("another text on disk: refused, nothing written, the tab's revision kept", async () => {
  const d = disk("um, de fora", "r2");
  const tab = { revision: "r1", seen: { revision: "r1", text: "um" } };
  const r = await writeOverSeen(tab, d.write("um dois"), d.read);
  assert.equal(r.status, "error");
  assert.equal(r.error.kind, "changed");
  assert.deepEqual(d.file.writes, ["r1"]);
  assert.equal(d.file.text, "um, de fora");
  assert.equal(tab.revision, "r1");
});

test("nothing known of the text, or another refusal: refused as it was", async () => {
  const d = disk("um", "r2");
  const unknown = await writeOverSeen({ revision: "r1", seen: null }, d.write("x"), d.read);
  assert.equal(unknown.status, "error");
  const gone = await writeOverSeen(
    { revision: "r1", seen: { revision: "r1", text: "um" } },
    async () => ({ status: "error", error: { kind: "not_found", message: "gone" } }),
    d.read,
  );
  assert.equal(gone.error.kind, "not_found");
  assert.deepEqual(d.file.writes, ["r1"]);
});
