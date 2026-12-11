// T.11 (decided 2026-10-22): a file dragged in from the file manager is
// caught by the host (Tauri's drag-and-drop events carry the paths), so a
// drop on the tree is an import like "Importar arquivos…" — the host copies
// each file, up to the limit set in Settings — and the window is told only
// where the drop fell and the files' names. Elsewhere (a note, a board) the
// file is taken in as it always was, from its bytes. The harness plays the
// host: `files-over` and `files-dropped` come as events, `take_dropped`
// answers like the picker (`pickNext`). The real drag is checked in the app.

import { test, expect, modeOn } from "./fixtures.mjs";

const FILES = { "Zeta/Alfa.md": "a\n", "Beta.md": "beta original\n" };

async function tree(app) {
  await app.open("?vault=empty");
  for (const [p, text] of Object.entries(FILES)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(FILES), true);
  await expect(app.page.locator('#notes summary[data-folder="Zeta"]')).toBeVisible();
}
const centre = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const choose = (page, files, byToken) => page.evaluate(([f, t]) => window.__harness.pickNext(f, [], t), [files, byToken]);

test("a drag over the tree marks the folder under it, and leaving clears it", async ({ app, page }) => {
  await tree(app);
  const zeta = page.locator('#notes summary[data-folder="Zeta"]');
  const at = await centre(zeta);
  await app.emit("files-over", { over: true, ...at });
  await expect(zeta).toHaveClass(/\bdrop\b/);
  await app.emit("files-over", { over: false, x: 0, y: 0 });
  await expect(zeta).not.toHaveClass(/\bdrop\b/);
});

test("a drop on a folder of the tree is imported by the host, to the limit set, and never leaves a path", async ({ app, page }) => {
  await page.addInitScript(() => localStorage.setItem("verso.settings", JSON.stringify({ importMaxMb: 200 })));
  await tree(app);
  await choose(page, [{ name: "Livro.pdf", text: "livro" }, { name: "Beta.md", text: "outro beta" }], true);
  const at = await centre(page.locator('#notes summary[data-folder="Zeta"]'));
  await app.emit("files-dropped", { ...at, names: ["Livro.pdf", "Beta.md"] });
  await expect(page.locator('#notes li[data-path="Zeta/Livro.pdf"]')).toBeVisible();
  expect(await app.file("Zeta/Livro.pdf")).toBe("livro");
  expect(await app.file("Zeta/Beta.md")).toBe("outro beta");
  expect(await app.file("Beta.md")).toBe("beta original\n");
  await expect(page.locator("#status")).toContainText("2 arquivos importados");
  // The window asked the host for them by the limit set and by token, not bytes.
  const calls = await app.calls("take_dropped");
  expect(calls).toEqual([{ maxMb: 200, asBytes: false }]);
  expect((await app.calls("create_picked")).length).toBe(2);
  expect((await app.calls("create_file")).length).toBe(0);
});

test("a drop on the tree's empty part goes to the root; a file past the limit is named, the rest still come", async ({ app, page }) => {
  await page.addInitScript(() => localStorage.setItem("verso.settings", JSON.stringify({ importMaxMb: 1 })));
  await tree(app);
  await choose(page, [{ name: "Solto.txt", text: "x" }, { name: "Enorme.bin", text: "y".repeat(2 * 1024 * 1024) }], true);
  const at = await centre(page.locator("#tree-root"));
  await app.emit("files-dropped", { ...at, names: ["Solto.txt", "Enorme.bin"] });
  await expect(page.locator('#notes li[data-path="Solto.txt"]')).toBeVisible();
  await expect(page.locator("#status")).toContainText("Enorme.bin (grande demais, o limite é 1 MB)");
  // Seen without looking at the window's foot, and one step from the setting.
  const notice = page.locator(".notify-toast", { hasText: "1 arquivo não foi importado" });
  await expect(notice).toContainText("Enorme.bin: grande demais, o limite é 1 MB.");
  await notice.getByRole("button", { name: "Mudar o limite" }).click();
  await expect(notice).toHaveCount(0);
  const limit = page.getByLabel("Tamanho máximo de um arquivo importado (MB)");
  await expect(limit).toBeFocused();
  await expect(limit).toBeInViewport();
  await expect(limit).toHaveValue("1");
});

test("a drop on a note is taken in from its bytes, as the browser's drop was", async ({ app, page }) => {
  await app.open();
  await app.quickOpen("04 - Escrevendo");
  await modeOn(page, "Editar");
  const editor = page.locator(".cm-content").first();
  await editor.click();
  await choose(page, [{ name: "capa.png", text: "png-bytes" }], false);
  // A drop falls inside the window: the note is taller than the screen.
  const box = await editor.boundingBox();
  const at = { x: Math.round(box.x + box.width / 2), y: Math.round(Math.min(box.y + box.height / 2, page.viewportSize().height / 2)) };
  await app.emit("files-dropped", { ...at, names: ["capa.png"] });
  await expect.poll(async () => (await app.files()).includes("assets/capa.png")).toBe(true);
  expect(await app.calls("take_dropped")).toEqual([{ maxMb: 32, asBytes: true }]);
  // Past the fixed limit of a note: the notice says where a larger one goes.
  await page.evaluate(() => window.__harness.pickNext([], [{ name: "Livro.pdf", reason: "too_large" }]));
  await app.emit("files-dropped", { ...at, names: ["Livro.pdf"] });
  const notice = page.locator(".notify-toast", { hasText: "1 arquivo não foi importado" });
  await expect(notice).toContainText("Livro.pdf: grande demais, o limite é 32 MB. Solte na lista de arquivos");
  await expect(notice.getByRole("button", { name: "Mudar o limite" })).toHaveCount(0);
});

test("a drop by the browser's own events leaves no mark on the tree", async ({ app, page }) => {
  await page.addInitScript(() => localStorage.setItem("verso.settings", JSON.stringify({ importMaxMb: 1 })));
  await tree(app);
  const root = page.locator("#tree-root");
  const send = (type, bytes) => page.evaluate(([t, n]) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(n)], "Livro.pdf", { type: "application/pdf" }));
    document.querySelector("#tree-root").dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: data }));
  }, [type, bytes]);
  await send("dragover", 10);
  await expect(root).toHaveClass(/\bdrop\b/);
  // Too large: the notice comes, and the mark goes all the same.
  await send("drop", 2 * 1024 * 1024);
  await expect(page.locator(".notify-toast", { hasText: "1 arquivo não foi importado" })).toBeVisible();
  await expect(root).not.toHaveClass(/\bdrop\b/);
});

test("with the window zoomed, the host's point is read in the page's measure", async ({ app, page }) => {
  await page.addInitScript(() => localStorage.setItem("verso.zoom", "1.5"));
  await tree(app);
  const zeta = page.locator('#notes summary[data-folder="Zeta"]');
  const at = await centre(zeta);
  await app.emit("files-over", { over: true, x: Math.round(at.x * 1.5), y: Math.round(at.y * 1.5) });
  await expect(zeta).toHaveClass(/\bdrop\b/);
});

for (const copy of [false, true]) {
  test(`text dragged within a note is ${copy ? "copied with Alt" : "moved"}, the host saying where it was let go`, async ({ app, page }) => {
    await app.open("?vault=empty");
    await app.writeOutside("Frases.md", "um dois\n\nfim\n");
    await app.folderChanged(["Frases.md"], true);
    await app.quickOpen("Frases");
    await modeOn(page, "Editar");
    const editor = page.locator(".cm-content").first();
    await editor.locator(".cm-line").first().click();
    await page.keyboard.press("Home");
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
    await editor.evaluate((el, alt) => {
      const data = new DataTransfer();
      data.setData("text/plain", "um ");
      el.querySelector(".cm-line").dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: data, altKey: alt }));
    }, copy);
    const box = await editor.locator(".cm-line").nth(2).boundingBox();
    // Right of the line's end: its first letters begin under the gutter's edge.
    const at = { x: Math.round(box.x + 200), y: Math.round(box.y + box.height / 2) };
    // Over the text the caret shows where it lands; over the tree, no mark.
    await app.emit("files-over", { over: true, ...at });
    await expect(page.locator(".cm-dropCursor")).toHaveCount(1);
    await app.emit("files-over", { over: true, ...(await centre(page.locator("#tree-root"))) });
    await expect(page.locator(".cm-dropCursor")).toHaveCount(0);
    await expect(page.locator("#tree-root")).not.toHaveClass(/\bdrop\b/);
    // The page may hear that its drag ended before the host says where.
    await editor.evaluate((el) => el.dispatchEvent(new DragEvent("dragend", { bubbles: true })));
    await app.emit("files-dropped", { ...at, names: [] });
    await expect.poll(() => app.file("Frases.md")).toBe(copy ? "um dois\n\nfimum \n" : "dois\n\nfimum \n");
  });
}
