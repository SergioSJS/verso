// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What is typed stays as typed in a browser (`src/editor/asTyped.ts`, the
// maintainer, 2026-12-22): Safari asks the page before it puts a curly quote
// or a dash in the place of what was typed. The question is made here by
// hand, as no engine of these tests has the Mac's substitutions; the real
// one was tried in the Mac's own WebKit, and is in the manual checks.

import { test, expect } from "./fixtures.mjs";

test("the system's curly quote or dash does not take the place of what was typed; a word picked from the spelling menu does", async ({ app, page }) => {
  await app.open("?vault=empty");
  await app.writeOutside("Nota.md", "# Nota\n\nabrir a porta\n");
  await app.folderChanged(["Nota.md"], true);
  await app.quickOpen("Nota");
  await app.mode("Fonte");
  const text = page.locator(".cm-content").last();
  await expect(text).toBeVisible();
  const refused = (put) =>
    text.evaluate((el, data) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", data);
      const e = new InputEvent("beforeinput", { inputType: "insertReplacementText", bubbles: true, cancelable: true });
      // (WebKit's constructor takes no `dataTransfer`; its own events carry one.)
      Object.defineProperty(e, "dataTransfer", { value: dataTransfer });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    }, put);
  for (const sign of ["“", "”", "‘", "’", "—", "–"]) expect(await refused(sign), sign).toBe(true);
  expect(await refused("portão")).toBe(false);
});

test("a selection between straight quotes, and three hyphens, as typed", async ({ app, page }) => {
  await app.open("?vault=empty");
  await app.writeOutside("Nota.md", "porta\n");
  await app.folderChanged(["Nota.md"], true);
  await app.quickOpen("Nota");
  await app.mode("Fonte");
  const text = page.locator(".cm-content").last();
  await text.locator(".cm-line").first().dblclick();
  await page.keyboard.type('"');
  await expect(text.locator(".cm-line").first()).toHaveText('"porta"');
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("---");
  await expect(text).toContainText("---");
});
