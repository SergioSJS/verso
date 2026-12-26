// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A folder deleted from the server (ADR 0123) in a browser: the contract's
// commands asked of the server's pages with the session, as the desktop app
// asks them with its token. The page's own `api` asks for a fresh proof
// itself; the server's JSON is camel-cased, the contract's is not.

import type { ContractError, FolderDeletion } from "../bindings";
import { api, ApiError, byApp } from "./api";

type Wire = { id: string; name: string; people: number; members: number; sharePeople: number; tables: number; readLinks: number; days: number };

/** What the dialog is told, as the contract says it. Exported for its test. */
export function deletionOf(w: Wire): FolderDeletion {
  return { id: w.id, name: w.name, people: w.people, members: w.members, share_people: w.sharePeople, tables: w.tables, read_links: w.readLinks, days: w.days };
}

/** A command of the folder trash, answered as the contract does; refused
 *  as the contract refuses. `url` is the page's own server, always. */
export async function folderBinCall(cmd: string, a: Record<string, unknown>): Promise<FolderDeletion | null> {
  // A desktop app serving a phone deletes none of its folders (ADR 0117 D2).
  if (byApp()) throw { kind: "refused", message: "this computer's folders are not deleted from here" } satisfies ContractError;
  const at = `/api/folders/${encodeURIComponent(String(a["folder"] ?? ""))}`;
  try {
    switch (cmd) {
      case "server_folder_deletion":
        return deletionOf(await api<Wire>("GET", `${at}/deletion`));
      case "server_folder_delete":
        await api("DELETE", at, { name: a["name"] });
        return null;
      case "server_folder_restore":
        await api("POST", `${at}/restore`, {});
        return null;
      case "server_folder_purge":
        await api("POST", `${at}/purge`, { name: a["name"] });
        return null;
      default:
        await api("POST", "/api/me/prove", { password: a["password"] });
        return null;
    }
  } catch (e) {
    if (e instanceof ApiError) {
      const kind = e.code === "prove_first" ? "prove_first" : e.status === 404 ? "not_found" : e.status === 401 || e.status === 403 ? "refused" : "failed";
      throw { kind, message: e.message } satisfies ContractError;
    }
    throw { kind: "unavailable", message: String(e) } satisfies ContractError;
  }
}
