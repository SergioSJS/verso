// A folder deleted from the server (ADR 0123), against a real `verso serve`:
// the owner, through the real window — the tree root's menu, the dialog that
// says who loses access, the folder's name typed — deletes it; an editor's
// open window is told it was deleted; the folder trash in the list of
// folders restores it as it was, and *Delete now* purges it. An editor is
// never offered the item. Named to run after server.spec, which reads the
// admin console's first page.

import { expect, test } from "@playwright/test";

import { ADMIN, account, api, invoke, openFolder, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

test("the owner deletes a folder from the server, an editor's window is told, and the folder trash restores and purges it", async ({ browser, page: owner }, info) => {
  test.skip(info.project.name === "phone", "the tree's menu and the folder list side by side");
  test.setTimeout(240_000);
  const tag = info.project.name;
  const name = `Zz pasta apagada ${tag}`;
  await owner.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  await signedIn(owner, ADMIN.email, ADMIN.password);
  const folder = await api(owner, "POST", "/api/folders", { name });
  await owner.goto(`/?folder=${folder.id}`);
  await expect(owner.locator("#folder")).toHaveText(name, { timeout: 30_000 });
  await invoke(owner, "create_note", { name: "Mantida", text: "# Mantida\n" });
  const ed = await account(browser, owner, { email: `ed-del-${tag}@verso.test`, name: "Edu", password: "a senha do edu", folder: folder.id, role: "editor" });
  try {
    // The editor's window: no such item in the root's menu.
    await openFolder(ed.page, folder.id);
    await ed.page.waitForLoadState("networkidle", { timeout: 30_000 });
    await ed.page.locator("#tree-root").dispatchEvent("contextmenu", { bubbles: true, cancelable: true });
    await expect(ed.page.getByRole("menu")).toBeVisible();
    await expect(ed.page.getByRole("menuitem", { name: "Apagar esta pasta do servidor…", exact: true })).toHaveCount(0);
    await ed.page.keyboard.press("Escape");

    // The owner's: the dialog says who loses access and what devices keep.
    // The owner's: the item appears once the window knows the person's role.
    await expect(async () => {
      await owner.keyboard.press("Escape");
      await owner.locator("#tree-root").dispatchEvent("contextmenu", { bubbles: true, cancelable: true });
      await owner.getByRole("menuitem", { name: "Apagar esta pasta do servidor…", exact: true }).click({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    const dialog = owner.getByRole("dialog", { name: `Apagar “${name}” do servidor?` });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    // Asked again with the question there (a click repeated while it was being
    // drawn): one question, not one over the other.
    await owner.locator("#tree-root").dispatchEvent("contextmenu", { bubbles: true, cancelable: true });
    await owner.getByRole("menuitem", { name: "Apagar esta pasta do servidor…", exact: true }).dispatchEvent("click");
    await owner.waitForTimeout(1000);
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toContainText("1 pessoa perde o acesso");
    await expect(dialog).toContainText("fica com os arquivos no próprio aparelho");
    const go = dialog.getByRole("button", { name: "Apagar do servidor", exact: true });
    await expect(go).toBeDisabled();
    await dialog.getByRole("textbox").fill(name.toLowerCase());
    await expect(go).toBeDisabled();
    await dialog.getByRole("textbox").fill(name);
    await go.click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    // The editor's open window is told and lets the folder go.
    await expect(ed.page.locator("#folder")).not.toHaveText(name, { timeout: 30_000 });
    const listed = await api(ed.page, "GET", "/api/folders");
    expect(listed.folders.map((f) => f.id)).not.toContain(folder.id);
    expect(listed.deleted.map((f) => f.id)).toContain(folder.id);

    // The owner's list of folders holds it in the folder trash: restored.
    const mine = await api(owner, "GET", "/api/folders");
    const row = mine.deleted.find((f) => f.id === folder.id);
    expect(row?.owner).toBe(true);
    await api(owner, "POST", `/api/folders/${folder.id}/restore`, {});
    const back = await api(ed.page, "GET", "/api/folders");
    expect(back.folders.find((f) => f.id === folder.id)?.role).toBe("editor");

    // Deleted again and purged now, its name typed: gone for good.
    await api(owner, "DELETE", `/api/folders/${folder.id}`, { name });
    await api(owner, "POST", `/api/folders/${folder.id}/purge`, { name });
    const after = await api(owner, "GET", "/api/folders");
    expect(after.deleted.map((f) => f.id)).not.toContain(folder.id);
    expect(after.folders.map((f) => f.id)).not.toContain(folder.id);
  } finally {
    await ed.context.close().catch(() => {});
  }
});
