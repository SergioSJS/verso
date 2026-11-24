// Folders put in order by dragging them in the file tree (the maintainer,
// 2026-11-24, on the Mac app): a folder dropped on the top or bottom edge
// of a sibling folder's row lands before or after it — first, in the middle
// or last — with a line where it will land; dropped on the row's middle it
// still goes into that folder. A folder's row used to take every drop into
// itself, so only a drop on a file's row, below every folder, reordered.
// Pointer drags, as the app's web view has no HTML5 drag and drop, each let
// go inside the target row's box.

import { test, expect } from "./fixtures.mjs";

/** Drag `from` onto `to` at its top edge, its bottom edge or its middle, and
 *  see the line (or the folder's highlight) before letting go. */
async function dragOnto(page, from, to, where) {
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  const share = { before: 0.12, after: 0.88, into: 0.5 }[where];
  await page.mouse.move(a.x + 40, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + a.height / 2 + 8, { steps: 4 });
  await page.mouse.move(b.x + 40, b.y + b.height * share, { steps: 12 });
  await expect(to).toHaveClass(new RegExp(`(^|\\s)${where === "into" ? "drop" : `drop-${where}`}(\\s|$)`));
  await page.mouse.up();
}

/** The items of a note's `order:` list. */
function orderOf(text) {
  const m = /^order:\n((?:[ \t]+- .*(?:\n|$))*)/m.exec(text ?? "");
  if (!m) return [];
  return m[1].split("\n").filter((l) => l.trim() !== "").map((l) => l.replace(/^\s*-\s+/, "").replace(/^"(.*)"$/, "$1"));
}

test("folders are put before, between and after their siblings by dragging, at every level, and stay so when the tree is read again", async ({ app }) => {
  await app.open("?vault=empty");
  const files = ["Pasta A/Sub 1/n.md", "Pasta A/Sub 2/n.md", "Pasta A/Sub 3/n.md", "Pasta B/n.md", "Pasta C/n.md", "Pasta D/n.md"];
  for (const f of files) await app.writeOutside(f, "# n\n");
  await app.folderChanged(files, true);
  const page = app.page;
  const row = (folder) => page.locator(`#notes summary[data-folder="${folder}"]`);
  const top = () => page.locator("#notes > li > details > summary").evaluateAll((els) => els.map((e) => e.dataset.folder));
  const inA = () => row("Pasta A").locator("xpath=..").locator(":scope > ul > li > details > summary").evaluateAll((els) => els.map((e) => e.dataset.folder));
  await expect.poll(top).toEqual(["Pasta A", "Pasta B", "Pasta C", "Pasta D"]);

  // The top-level folders closed, but Pasta A, whose folders move too.
  for (const f of ["Pasta B", "Pasta C", "Pasta D"]) {
    const d = row(f).locator("xpath=..");
    if (await d.evaluate((el) => el.open)) await row(f).locator(".folder-label").click();
    await expect(d).toHaveJSProperty("open", false);
  }
  await expect(row("Pasta A").locator("xpath=..")).toHaveJSProperty("open", true);
  await expect.poll(inA).toEqual(["Pasta A/Sub 1", "Pasta A/Sub 2", "Pasta A/Sub 3"]);

  const before = await app.files();
  const rootNote = async () => (await app.files()).find((p) => !before.includes(p) && !p.includes("/")) ?? null;
  const rootOrder = async () => {
    const note = await rootNote();
    return note ? orderOf(await app.file(note)) : [];
  };

  // The last to first.
  await dragOnto(page, row("Pasta D"), row("Pasta A"), "before");
  await expect.poll(top).toEqual(["Pasta D", "Pasta A", "Pasta B", "Pasta C"]);
  await expect.poll(rootOrder).toEqual(["Pasta D", "Pasta A", "Pasta B", "Pasta C"]);

  // The first to the middle: after a closed sibling, on its bottom edge.
  await dragOnto(page, row("Pasta D"), row("Pasta B"), "after");
  await expect.poll(top).toEqual(["Pasta A", "Pasta B", "Pasta D", "Pasta C"]);
  await expect.poll(rootOrder).toEqual(["Pasta A", "Pasta B", "Pasta D", "Pasta C"]);

  // A middle one to last.
  await dragOnto(page, row("Pasta B"), row("Pasta C"), "after");
  await expect.poll(top).toEqual(["Pasta A", "Pasta D", "Pasta C", "Pasta B"]);
  await expect.poll(rootOrder).toEqual(["Pasta A", "Pasta D", "Pasta C", "Pasta B"]);

  // The first, an open folder, to last: let go on the tree below its last row.
  {
    const a = await row("Pasta A").boundingBox();
    const tree = await page.locator("#notes").boundingBox();
    const side = await page.locator("#tree-root").boundingBox();
    const y = Math.min(tree.y + tree.height + 24, side.y + side.height - 4);
    expect(y).toBeGreaterThan(tree.y + tree.height);
    await page.mouse.move(a.x + 40, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 40, a.y + a.height / 2 + 8, { steps: 4 });
    await page.mouse.move(a.x + 40, y, { steps: 12 });
    await expect(page.locator("#notes > li").last()).toHaveClass(/(^|\s)drop-end(\s|$)/);
    await page.mouse.up();
  }
  await expect.poll(top).toEqual(["Pasta D", "Pasta C", "Pasta B", "Pasta A"]);
  await expect.poll(rootOrder).toEqual(["Pasta D", "Pasta C", "Pasta B", "Pasta A"]);

  // One level down: the last of Pasta A's folders to first, then the first to the middle.
  await dragOnto(page, row("Pasta A/Sub 3"), row("Pasta A/Sub 1"), "before");
  await expect.poll(inA).toEqual(["Pasta A/Sub 3", "Pasta A/Sub 1", "Pasta A/Sub 2"]);
  await expect.poll(async () => orderOf(await app.file("Pasta A/Pasta A.md"))).toEqual(["Sub 3", "Sub 1", "Sub 2"]);
  await dragOnto(page, row("Pasta A/Sub 3"), row("Pasta A/Sub 1"), "after");
  await expect.poll(inA).toEqual(["Pasta A/Sub 1", "Pasta A/Sub 3", "Pasta A/Sub 2"]);
  await expect.poll(async () => orderOf(await app.file("Pasta A/Pasta A.md"))).toEqual(["Sub 1", "Sub 3", "Sub 2"]);
  // The top level was not touched by the drags inside Pasta A.
  expect(await rootOrder()).toEqual(["Pasta D", "Pasta C", "Pasta B", "Pasta A"]);

  // The tree read again from the folder: alphabetical, then custom again.
  const toggle = page.getByRole("button", { name: "Ordem personalizada", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect.poll(top).toEqual(["Pasta A", "Pasta B", "Pasta C", "Pasta D"]);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect.poll(top).toEqual(["Pasta D", "Pasta C", "Pasta B", "Pasta A"]);
  await app.folderChanged([(await rootNote()) ?? "", "Pasta A/Pasta A.md"], true);
  await expect.poll(top).toEqual(["Pasta D", "Pasta C", "Pasta B", "Pasta A"]);
  await expect.poll(inA).toEqual(["Pasta A/Sub 1", "Pasta A/Sub 3", "Pasta A/Sub 2"]);

  // Dropped on a sibling's middle, a folder still goes into it.
  await dragOnto(page, row("Pasta C"), row("Pasta B"), "into");
  await expect.poll(() => app.files()).toContain("Pasta B/Pasta C/n.md");
  await expect.poll(top).toEqual(["Pasta D", "Pasta B", "Pasta A"]);
});
