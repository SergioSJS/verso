// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The names a date, its end and its rule are read by are written twice: in
// the calendar (src/calendar/model.ts) and in what an agent is answered
// (crates/verso-core/src/dated.rs). Here they are held to one list.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const window = readFileSync(new URL("../src/calendar/model.ts", import.meta.url), "utf8");
const core = readFileSync(new URL("../../../crates/verso-core/src/dated.rs", import.meta.url), "utf8");
const words = (text) => [...text.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
const inWindow = (name) => words(new RegExp(`const ${name} = (?:new Set\\()?\\[([^\\]]*)\\]`).exec(window)[1]);
const inCore = (name) => words(new RegExp(`const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(core)[1]);

for (const [ours, theirs] of [["STARTS", "STARTS"], ["END", "ENDS"], ["REPEAT", "REPEATS"], ["UNTIL", "UNTILS"], ["EXCEPT", "EXCEPTS"], ["KEPT", "KEPT"]]) {
  test(`${ours}: the calendar and the agents' answer read the same names`, () => {
    assert.ok(inWindow(ours).length > 1);
    assert.deepEqual(inCore(theirs), inWindow(ours));
  });
}
