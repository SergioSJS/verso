// Playing at a table (ADR 0110 phase 2, roadmap V.43): what a *new* notice
// says (one note by name, several as one notice, A1 = b), the dashboard's
// session line, the session's note and where its template is looked for,
// a pin revealed to one player as the board reads it (and never with a note
// the server did not name), and the lens page's verdict. The commands are
// the server's (`crates/verso-server/src/tests_table_play*.rs`); the window
// is tried in e2e/table-play.spec.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: `export * from "./src/play/words"; export { revealedEl } from "./src/board/revealed";`, resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/tablePlay.test-bundle.mjs",
  logLevel: "error",
  external: ["react"],
});
const m = await import("./.bundles/tablePlay.test-bundle.mjs");

test("one note released is one notice by its name; several are one notice that opens the dashboard", () => {
  assert.equal(m.newsNotice([], ""), null);
  const one = m.newsNotice(["Mesa/Diário do farol.md"], "Mesa");
  assert.equal(one.act, "note");
  assert.equal(one.arg, "Mesa/Diário do farol.md");
  assert.match(one.sentence, /Diário do farol/);
  assert.doesNotMatch(one.sentence, /\.md/);
  const many = m.newsNotice(["A.md", "B.md", "C.md", "D.md", "E.md"], "Mesa");
  assert.equal(many.act, "dashboard");
  assert.equal(many.arg, "Mesa");
  assert.match(many.sentence, /5/);
  // The grouped notice names none of the notes.
  assert.doesNotMatch(many.sentence, /A|B\.md/);
});

test("releases one after another are one notice of them all; another table's, or a late one, is its own", () => {
  const last = { table: "Mesa", at: 1000, key: "k", paths: ["Goblin 1.md"] };
  assert.deepEqual(m.newsJoined(null, "Mesa", ["Goblin 1.md"], 1000), ["Goblin 1.md"]);
  assert.deepEqual(m.newsJoined(last, "Mesa", ["Goblin 2.md"], 2000), ["Goblin 1.md", "Goblin 2.md"]);
  assert.deepEqual(m.newsJoined(last, "Mesa", ["Goblin 1.md"], 2000), ["Goblin 1.md"], "the same note twice is one");
  assert.deepEqual(m.newsJoined(last, "Outra", ["X.md"], 2000), ["X.md"]);
  assert.deepEqual(m.newsJoined(last, "Mesa", ["X.md"], 1000 + m.NEWS_JOIN), ["X.md"]);
});

test("the session line: none yet, under way, the last one", () => {
  assert.match(m.sessionLine({ last: null, in_session: false }), /Nenhuma|No session/);
  const now = { last: { n: 3, path: null, opened: "2026-11-15T20:00:00Z", closed: null }, in_session: true };
  assert.match(m.sessionLine(now), /3/);
  const done = { last: { n: 3, path: null, opened: "2026-11-15T20:00:00Z", closed: "2026-11-15T23:00:00Z" }, in_session: false };
  assert.match(m.sessionLine(done), /3/);
  assert.notEqual(m.sessionLine(now), m.sessionLine(done));
});

test("a session's note is in the table's Sessions folder, named by its number and day", () => {
  assert.equal(m.today(new Date(2026, 10, 5, 23, 59)), "2026-11-05");
  const inside = m.sessionName("Campanha", 2, "2026-11-15");
  assert.match(inside, /^Campanha\/(Sessões|Sessions)\/(Sessão|Session) 2 — 2026-11-15$/);
  assert.match(m.sessionName("", 1, "2026-11-15"), /^(Sessões|Sessions)\/(Sessão|Session) 1 — 2026-11-15$/);
  // The bundle's template, at the table's folder first.
  const places = m.templatePlaces("Campanha");
  assert.equal(places[0], "Campanha/Modelos/Registro de Sessão.md");
  assert.ok(places.includes("Templates/Session Log.md"));
  assert.deepEqual(m.templatePlaces(""), ["Modelos/Registro de Sessão.md", "Templates/Session Log.md"]);
});

test("a revealed pin is a pin of the board, with the note only when the server named it", () => {
  const seen = m.nodeOfPin({ id: "p1", x: 120, y: 80, width: 32, height: 32, file: "Cripta.md", key: "7", color: "#cc3333" });
  assert.deepEqual(seen, { id: "p1", type: "file", file: "Cripta.md", x: 120, y: 80, width: 32, height: 32, verso: { pin: true, key: "7" }, color: "#cc3333" });
  const unseen = m.nodeOfPin({ id: "p2", x: null, y: 5, width: null, height: 30, file: null, key: null, color: null });
  assert.equal(unseen.type, "text");
  assert.equal(unseen.file, undefined);
  assert.equal(unseen.x, 0);
  assert.equal(unseen.width, 32);
  // Never marked secret: the server revealed it to this player.
  assert.equal(unseen.verso.secret, undefined);
  const el = m.revealedEl(seen);
  assert.equal(el.id, "p1");
  assert.equal(el.type, "embeddable");
  assert.equal(el.customData.canvas, seen);
  assert.equal(el.isDeleted, false);
});

test("the lens page opens only with a name, and every refusal is alike", () => {
  assert.deepEqual(m.lensVerdict(200, { name: "Ana" }), { name: "Ana" });
  assert.equal(m.lensVerdict(404, { name: "Ana" }), null);
  assert.equal(m.lensVerdict(200, null), null);
  assert.equal(m.lensVerdict(200, { name: 3 }), null);
  assert.equal(m.lensVerdict(0, null), null);
});

test("the player window's address names a board and maybe a scene, in a fragment that never reaches the server", () => {
  const hash = m.playWindowHash("Mesa/Cena 1.canvas", "cena&1");
  assert.ok(hash.startsWith("#play="));
  assert.deepEqual(m.playWindowOf(hash), { board: "Mesa/Cena 1.canvas", scene: "cena&1" });
  assert.deepEqual(m.playWindowOf(m.playWindowHash("Mesa.canvas", null)), { board: "Mesa.canvas", scene: null });
  // A plain lens, a note, an absolute path or one that climbs out are not a player window.
  for (const bad of ["", "#", "#play=", "#play=Nota.md", "#play=/etc/x.canvas", "#play=../x.canvas", "#play=a/../../x.canvas", "#other=Mesa.canvas"]) assert.equal(m.playWindowOf(bad), null, bad);
});

test("whose the tokens are in See as player: her own sheets and the group's notes, never another player's", () => {
  const d = { sheets: [{ path: "Mesa/Ana.md", account: "acc-ana" }, { path: "Mesa/Bia.md", account: "acc-bia" }], group: ["Mesa/Grupo.md"] };
  assert.deepEqual(m.sheetsOf(d, "acc-ana"), ["Mesa/Ana.md", "Mesa/Grupo.md"]);
  assert.deepEqual(m.sheetsOf(d, "acc-nobody"), ["Mesa/Grupo.md"]);
});
