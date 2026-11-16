// A folder deleted from the server (ADR 0123), the window's part that needs
// no browser: what a browser makes of the server's answer about a deletion,
// and the harness's stand-in for the host and the server — the name typed,
// the fresh proof asked once, the folder trash restored and purged.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

for (const [entry, name] of [
  ["src/web/folderBinCall.ts", "folderBinCall"],
  ["src/harness/folderBin.ts", "harnessFolderBin"],
]) {
  await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile: `test/.bundles/${name}.test-bundle.mjs`, logLevel: "error" });
}
const { deletionOf } = await import("./.bundles/folderBinCall.test-bundle.mjs");
const { FolderBin } = await import("./.bundles/harnessFolderBin.test-bundle.mjs");

const throws = (f, kind) => assert.throws(f, (e) => e.kind === kind);

describe("A folder deleted from the server", () => {
  test("the server's answer is the contract's, its keys renamed", () => {
    const d = deletionOf({ id: "f", name: "Mesa", people: 3, members: 2, sharePeople: 1, tables: 1, readLinks: 4, days: 30 });
    assert.deepEqual(d, { id: "f", name: "Mesa", people: 3, members: 2, share_people: 1, tables: 1, read_links: 4, days: 30 });
  });

  test("a folder on no server is refused; one on a server is deleted only by its name typed", () => {
    const bin = new FolderBin();
    const h = bin.handlers(() => ({ folders: [], may_create: false }));
    throws(() => h.server_folder_deletion({}), "refused");
    bin.deletion = { id: "f", name: "Mesa", people: 1, members: 1, share_people: 0, tables: 0, read_links: 0, days: 30 };
    assert.equal(h.server_folder_deletion({}).name, "Mesa");
    throws(() => h.server_folder_delete({ name: "mesa" }), "failed");
    bin.proveFirst = true;
    throws(() => h.server_folder_delete({ name: "Mesa" }), "prove_first");
    assert.equal(h.server_folder_delete({ name: " Mesa " }), null);
    const listed = h.server_folders({});
    assert.equal(listed.deleted.length, 1);
    assert.equal(listed.deleted[0].owner, true);
    assert.ok(listed.deleted[0].purge > listed.deleted[0].deleted);
  });

  test("its owner restores it, or deletes it for good with its name typed", () => {
    const bin = new FolderBin();
    const h = bin.handlers(() => ({ folders: [], may_create: false }));
    bin.deleted = [
      { id: "a", name: "A", deleted: 1, by: "Ana", purge: null, owner: true },
      { id: "b", name: "B", deleted: 1, by: null, purge: 9, owner: true },
      { id: "c", name: "C", deleted: 1, by: null, purge: 9, owner: false },
    ];
    h.server_folder_restore({ folder: "a" });
    throws(() => h.server_folder_restore({ folder: "c" }), "not_found");
    throws(() => h.server_folder_purge({ folder: "b", name: "x" }), "failed");
    h.server_folder_purge({ folder: "b", name: "B" });
    assert.deepEqual(bin.acts, ["restore:a", "purge:b"]);
    assert.deepEqual(h.server_folders({}).deleted.map((f) => f.id), ["c"]);
  });
});
