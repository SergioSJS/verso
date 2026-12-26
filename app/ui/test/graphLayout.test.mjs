// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where the graph's notes stand, which names are shown and what its colours
// mean (src/leaves/graphLayout.ts, graphLabels.ts, graphFolders.ts): worked
// out before anything is drawn, the same every time.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const load = async (name) => {
  const outfile = `test/.bundles/${name}.test-bundle.mjs`;
  await esbuild.build({ entryPoints: [`src/leaves/${name}.ts`], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error" });
  return import(`./.bundles/${name}.test-bundle.mjs`);
};
const { arrange, groups } = await load("graphLayout");
const { pickNames, LIFT } = await load("graphLabels");
const { folderKeys, keyOf } = await load("graphFolders");

const run = (o) => {
  const n = o.n;
  const steps = arrange({ size: Array(n).fill(5), links: [], repel: 1, distance: 1, centre: -1, depth: Array(n).fill(1), group: Array(n).fill(0), aspect: 1.4, ...o });
  let r = steps.next();
  let k = 0;
  while (!r.done) { r = steps.next(); k++; }
  return { ...r.value, k };
};
/** Two groups of linked notes and some alone. */
const VAULT = (() => {
  const links = [];
  for (let i = 1; i < 30; i++) links.push([i, Math.floor(i / 3)], [i, (i * 7) % 30 === i ? 0 : (i * 7) % 30]);
  for (let i = 31; i < 40; i++) links.push([i, 30]);
  return { n: 60, links: links.filter(([a, b]) => a !== b) };
})();
const dist = (p, a, b) => Math.hypot(p.x[a] - p.x[b], p.y[a] - p.y[b]);

test("the same notes and links stand in the same places every time", () => {
  const a = run(VAULT), b = run(VAULT);
  assert.deepEqual([...a.x], [...b.x]);
  assert.deepEqual([...a.y], [...b.y]);
  assert.ok([...a.x, ...a.y].every(Number.isFinite));
});

test("no two notes stand on one another, and a link is short beside the whole", () => {
  const p = run(VAULT);
  let least = Infinity;
  for (let i = 0; i < 60; i++) for (let j = 0; j < i; j++) least = Math.min(least, dist(p, i, j));
  assert.ok(least > 12, `the nearest two: ${least}`);
  const mean = VAULT.links.reduce((m, [a, b]) => m + dist(p, a, b), 0) / VAULT.links.length;
  assert.ok(mean < 140, `a link: ${mean}`);
});

test("groups stay apart, and the notes alone are in rows under them", () => {
  const p = run(VAULT);
  const of = groups(60, VAULT.links);
  assert.deepEqual(of.map((g) => g.length).slice(0, 3), [30, 10, 1]);
  const circle = (g) => {
    const x = g.reduce((m, i) => m + p.x[i], 0) / g.length, y = g.reduce((m, i) => m + p.y[i], 0) / g.length;
    return { x, y, r: Math.max(...g.map((i) => Math.hypot(p.x[i] - x, p.y[i] - y))) };
  };
  const [a, b] = [circle(of[0]), circle(of[1])];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r, "the two groups");
  const low = Math.max(...of[0].concat(of[1]).map((i) => p.y[i]));
  for (let i = 40; i < 60; i++) assert.ok(p.y[i] > low, "alone, under the groups");
});

test("the whole is in the middle, and packed to the pane's shape", () => {
  const box = (p) => ({ w: Math.max(...p.x) - Math.min(...p.x), h: Math.max(...p.y) - Math.min(...p.y), x: (Math.max(...p.x) + Math.min(...p.x)) / 2 });
  const wide = box(run({ ...VAULT, aspect: 2.2 })), tall = box(run({ ...VAULT, aspect: 0.5 }));
  assert.ok(Math.abs(wide.x) < 40);
  assert.ok(wide.w / wide.h > tall.w / tall.h, `${wide.w / wide.h} over ${tall.w / tall.h}`);
});

test("around one note: it in the middle, each other on the ring of its distance", () => {
  const n = 25;
  const links = [], depth = [0];
  for (let i = 1; i < n; i++) { const far = i <= 8; links.push([i, far ? 0 : 1 + (i % 8)]); depth.push(far ? 1 : 2); }
  // The second ring's notes all know each other: it stays the second.
  for (let i = 9; i < n; i++) for (let j = 9; j < i; j += 3) links.push([i, j]);
  const p = run({ n, links, centre: 0, depth });
  assert.deepEqual([p.x[0], p.y[0]], [0, 0]);
  const at = (i) => Math.hypot(p.x[i], p.y[i]);
  const first = Math.max(...[...Array(8)].map((_, i) => at(i + 1)));
  const second = Math.min(...[...Array(16)].map((_, i) => at(i + 9)));
  assert.ok(first < second, `${first} < ${second}`);
});

test("a graph with news in it goes on from where it stands", () => {
  const before = run(VAULT);
  const after = run({ ...VAULT, n: 61, links: [...VAULT.links, [60, 12]], was: (i) => (i < 60 ? [before.x[i], before.y[i]] : null) });
  const moved = [...Array(30)].map((_, i) => Math.hypot(before.x[i] - after.x[i] - (before.x[0] - after.x[0]), before.y[i] - after.y[i] - (before.y[0] - after.y[0])));
  assert.ok(moved.reduce((a, b) => a + b) / 30 < 25, `moved ${moved.reduce((a, b) => a + b) / 30}`);
  assert.ok(dist(after, 60, 12) < 120, "the new note beside the one it is linked to");
});

test("edges of it: no note, one note, notes on one point, only notes alone", () => {
  assert.equal(run({ n: 0 }).x.length, 0);
  assert.deepEqual([...run({ n: 1 }).x], [0]);
  const alone = run({ n: 7 });
  assert.equal(new Set([...alone.x].map((x, i) => `${x} ${alone.y[i]}`)).size, 7);
  const one = run({ n: 4, links: [[0, 1], [1, 2], [2, 3]], was: () => [5, 5] });
  assert.ok([...one.x, ...one.y].every(Number.isFinite));
  assert.ok(dist(one, 0, 1) > 5, "parted, with no chance in it");
});

test("a vault of five thousand notes is worked out in a few hundred steps, in slices", () => {
  const n = 5000, links = [];
  for (let i = 1; i < n; i++) links.push([i, Math.floor(i / 4)]);
  const p = run({ n, links });
  assert.ok(p.k >= 100 && p.k <= 320, `${p.k} steps`);
  assert.ok([...p.x].every(Number.isFinite));
});

test("many small groups: none over another", () => {
  const links = [];
  for (let i = 0; i < 180; i += 2) links.push([i, i + 1]);
  const p = run({ n: 180, links });
  let least = Infinity;
  for (let i = 0; i < 180; i++) for (let j = 0; j < i; j++) least = Math.min(least, dist(p, i, j));
  assert.ok(least > 12, String(least));
});

const boxes = (nodes, named) => [...named].map(([i, side]) => {
  const n = nodes[i], y = n.y + (side === "over" ? -1 : 1) * (n.r + LIFT);
  return { i, x0: n.x - n.w / 2, x1: n.x + n.w / 2, y0: y - 6, y1: y + 6 };
});

test("names: none over another nor over a note, the first in the order served first", () => {
  const nodes = [...Array(200)].map((_, i) => ({ x: (i * 37) % 500, y: (i * 61) % 400, r: 4, w: 40 + ((i * 13) % 80) }));
  const named = pickNames(nodes, nodes.map((_, i) => i));
  assert.ok(named.size > 10 && named.size < 200);
  const all = boxes(nodes, named);
  for (const a of all) {
    for (const b of all) if (a.i < b.i) assert.ok(a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0, `${a.i} and ${b.i}`);
    nodes.forEach((n, i) => assert.ok(!(n.x > a.x0 && n.x < a.x1 && n.y > a.y0 && n.y < a.y1), `${a.i} over the note ${i}`));
  }
  assert.ok(named.has(0));
});

test("names: under its note when there is no room over it; the note asked for is named all the same", () => {
  const nodes = [{ x: 0, y: 0, r: 4, w: 60 }, { x: 0, y: -14, r: 4, w: 60 }];
  assert.equal(pickNames(nodes, [0]).get(0), "under");
  const tight = [...nodes, { x: 0, y: 14, r: 4, w: 60 }];
  assert.equal(pickNames(tight, [0]).size, 0);
  assert.equal(pickNames(tight, [0], 1).get(0), "over");
});

test("colours: a folder that holds most of the vault is opened into its own, each with a colour of its own", () => {
  const paths = [];
  for (let i = 0; i < 40; i++) paths.push(`Campanhas/${["Norte", "Sul", "Leste"][i % 3]}/Notas/n${i}.md`);
  for (let i = 0; i < 5; i++) paths.push(`Campanhas/solta${i}.md`, `Sistemas/s${i}.md`);
  paths.push("raiz.md");
  const keys = folderKeys(paths);
  assert.deepEqual(keys.map((k) => k.folder), ["Campanhas", "Campanhas/Leste/Notas", "Campanhas/Norte/Notas", "Campanhas/Sul/Notas", "Sistemas"].filter((f) => keys.some((k) => k.folder === f)));
  assert.ok(keys.length >= 5, JSON.stringify(keys.map((k) => k.folder)));
  assert.equal(new Set(keys.map((k) => k.hue)).size, keys.length);
  assert.equal(keyOf(keys, "Campanhas/solta1.md").folder, "Campanhas");
  assert.notEqual(keyOf(keys, "Campanhas/Norte/Notas/n0.md").folder, "Campanhas");
  assert.equal(keyOf(keys, "raiz.md"), null);
  // Two of one name are told apart.
  assert.equal(new Set(keys.map((k) => k.label)).size, keys.length);
});

test("colours: never more than there are, and none for a vault with no folder", () => {
  const paths = [...Array(60)].map((_, i) => `Pasta ${i % 25}/n${i}.md`);
  const keys = folderKeys(paths);
  assert.equal(keys.length, 10);
  assert.equal(new Set(keys.map((k) => k.hue)).size, 10);
  assert.deepEqual(folderKeys(["a.md", "b.md"]), []);
});

test("the only group lies along the pane: a chain goes down a tall one and across a wide one", () => {
  for (const [aspect, centre] of [[0.5, -1], [0.5, 0], [2, -1], [2, 0]]) {
    const p = run({ n: 5, links: [[0, 1], [1, 2], [2, 3], [3, 4]], aspect, centre, depth: [0, 1, 2, 3, 4] });
    const wide = Math.max(...p.x) - Math.min(...p.x), tall = Math.max(...p.y) - Math.min(...p.y);
    assert.ok(aspect < 1 ? tall > wide * 1.5 : wide > tall * 1.5, `${aspect} ${centre}: ${wide} × ${tall}`);
  }
});
