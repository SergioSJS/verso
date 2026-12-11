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
  // The drag before this one writes the order, and the tree is drawn again
  // when that write is heard: a row read meanwhile may be gone, so both rows
  // are read again until they are there together.
  let a = null;
  let b = null;
  await expect(async () => {
    await from.scrollIntoViewIfNeeded({ timeout: 2000 });
    await to.scrollIntoViewIfNeeded({ timeout: 2000 });
    a = await from.boundingBox();
    b = await to.boundingBox();
    expect(a && b).toBeTruthy();
  }).toPass({ timeout: 10_000 });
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

// In alphabetical order a row has no place among its siblings (2026-11-24:
// the drop did nothing and said nothing): no line is drawn beside a
// sibling, and the drop says why and names the order button. A drop into
// another folder still moves, in either order.
for (const [label, size] of [["desktop", null], ["phone", { width: 390, height: 844 }]]) {
  test(`alphabetical order: a drop beside a sibling draws no line and says how to order by dragging; into a folder still moves (${label})`, async ({ app }, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "the sizes are set here");
    const page = app.page;
    if (size) await page.setViewportSize(size);
    await app.open("?vault=empty");
    const files = ["Alfa.md", "Beta.md", "Gama.md", "Pasta/n.md"];
    for (const f of files) await app.writeOutside(f, "# n\n");
    await app.folderChanged(files, true);
    if (size) await page.locator(".bottom-bar .bar-files").click();
    const toggle = page.getByRole("button", { name: "Ordem personalizada", exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const file = (p) => page.locator(`#notes li[data-path="${p}"]`);
    const names = () => page.locator("#notes > li[data-path]").evaluateAll((els) => els.map((e) => e.dataset.path));
    await expect.poll(names).toEqual(["Alfa.md", "Beta.md", "Gama.md"]);
    const before = await app.files();

    // Gama dragged onto Alfa's top half: no line, and the drop says why.
    const a = await file("Gama.md").boundingBox();
    const b = await file("Alfa.md").boundingBox();
    await page.mouse.move(a.x + 40, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 40, a.y + a.height / 2 + 8, { steps: 4 });
    await page.mouse.move(b.x + 40, b.y + b.height * 0.2, { steps: 12 });
    await expect(page.locator("#notes .drop-before, #notes .drop-after, #notes .drop-end, #notes.drop, #tree-root.drop")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`alpha-drag-${label}.png`) });
    await page.mouse.up();
    const toast = page.getByTestId("move-toast");
    await expect(toast).toContainText("ordem alfabética");
    await expect(toast).toContainText("Ordem personalizada");
    await expect(toast).toBeInViewport();
    // Whole, not cut: the way to change the order is its end.
    expect(await toast.locator(".move-toast-text").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    if (!size) await expect(page.locator("#status")).toContainText("ordem alfabética");
    await toast.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: info.outputPath(`alpha-drop-${label}.png`) });
    await expect.poll(names).toEqual(["Alfa.md", "Beta.md", "Gama.md"]);
    expect(await app.files()).toEqual(before);

    // Into a folder, in alphabetical order too.
    const c = await file("Beta.md").boundingBox();
    const d = await page.locator('#notes summary[data-folder="Pasta"]').boundingBox();
    await page.mouse.move(c.x + 40, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + 40, c.y + c.height / 2 + 8, { steps: 4 });
    await page.mouse.move(d.x + 40, d.y + d.height / 2, { steps: 12 });
    await expect(page.locator('#notes summary[data-folder="Pasta"]')).toHaveClass(/(^|\s)drop(\s|$)/);
    await page.mouse.up();
    await expect.poll(() => app.files()).toContain("Pasta/Beta.md");
  });
}
