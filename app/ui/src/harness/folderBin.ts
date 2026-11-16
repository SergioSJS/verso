// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A server's folder deleted from the server (ADR 0123), as the harness
// stands in for the host (src-tauri src/folder_bin.rs) and the server: the
// folders' list carries the server's folder trash, which a test fills with
// `deleted`; the dialog is told `deletion` when a test sets one (else the
// folder is on no server, as the harness's is); deleting it — its name
// typed — puts it in the trash, restoring takes it out, purging forgets it.
// Each act is kept in `acts`, for a test to read.

import type { DeletedServerFolder, ErrorKind, FolderDeletion } from "../bindings";

type Handler = (a: Record<string, unknown>) => unknown;

function refuse(kind: ErrorKind, message: string): never {
  throw { kind, message };
}

const NOT_ON_A_SERVER = "this folder is not on a server: sync it with one first";

export class FolderBin {
  /** The server's folder trash, as its list says it. */
  deleted: DeletedServerFolder[] = [];
  /** What the dialog is told; none: the folder is on no server. */
  deletion: FolderDeletion | null = null;
  /** The acts asked, in order: `delete:<id>`, `restore:<id>`, `purge:<id>`. */
  readonly acts: string[] = [];
  /** The next act wants a fresh proof first (ADR 0083 item 6). */
  proveFirst = false;

  private proved(): void {
    if (!this.proveFirst) return;
    this.proveFirst = false;
    refuse("prove_first", "prove it is you first");
  }

  private typed(typed: unknown, name: string): void {
    if (String(typed ?? "").trim() !== name) refuse("failed", "type the folder's name, exactly, to delete it");
  }

  /** The commands, `folders` being the list's own handler, wrapped. */
  handlers(folders: Handler): Record<string, Handler> {
    return {
      server_folders: (a) => ({ ...(folders(a) as object), deleted: this.deleted.map((f) => ({ ...f })) }),
      server_folder_deletion: () => (this.deletion ? { ...this.deletion } : refuse("refused", NOT_ON_A_SERVER)),
      server_folder_delete: (a) => {
        const d = this.deletion ?? refuse("refused", NOT_ON_A_SERVER);
        this.proved();
        this.typed(a["name"], d.name);
        this.acts.push(`delete:${d.id}`);
        const now = Date.now() / 1000;
        this.deleted.unshift({ id: d.id, name: d.name, deleted: now, by: "Ana", purge: d.days > 0 ? now + d.days * 86400 : null, owner: true });
        this.deletion = null;
        return null;
      },
      server_folder_restore: (a) => {
        const id = String(a["folder"] ?? "");
        const f = this.deleted.find((x) => x.id === id && x.owner) ?? refuse("not_found", "not in the folder trash");
        this.acts.push(`restore:${f.id}`);
        this.deleted = this.deleted.filter((x) => x !== f);
        return null;
      },
      server_folder_purge: (a) => {
        const id = String(a["folder"] ?? "");
        const f = this.deleted.find((x) => x.id === id && x.owner) ?? refuse("not_found", "not in the folder trash");
        this.proved();
        this.typed(a["name"], f.name);
        this.acts.push(`purge:${f.id}`);
        this.deleted = this.deleted.filter((x) => x !== f);
        return null;
      },
      server_prove_at: () => null,
    };
  }
}
