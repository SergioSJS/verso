// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play test of 2026-12-22: on a tablet the arrows' pill hung over the
// pane's header, 44 px of it in a row of 37.

import { expect, test } from "./fixtures.mjs";

test("@layout a finger's arrows are 44 px to touch, and their pill is drawn inside the row", async ({ app, page }, info) => {
  test.skip(!info.project.name.startsWith("tablet"), "a tablet's");
  await app.open("?vault=demo");
  const seen = await page.evaluate(() => {
    const pill = document.querySelector(".top-pill");
    const r = pill.getBoundingClientRect();
    const drawn = getComputedStyle(pill, "::before");
    const nav = pill.querySelector(".top-nav").getBoundingClientRect();
    return { nav: [nav.width, nav.height], top: r.top + parseFloat(drawn.top), bottom: r.bottom - parseFloat(drawn.bottom), row: 2.45 * parseFloat(getComputedStyle(document.documentElement).fontSize) };
  });
  expect(seen.nav).toEqual([44, 44]);
  expect(seen.top).toBeGreaterThan(0);
  expect(seen.bottom).toBeLessThan(seen.row);
});
