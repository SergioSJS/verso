// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The Universal VTT import's commands, as the window has them (the import
// itself takes them as an argument so that its order is tested).

import { commands } from "../bindings";
import { textBase64 } from "../files";
import { hashOfBase64 } from "../watabou/importMap";
import type { Ops } from "./importUvtt";

export const realOps: Ops = {
  createFolder: (p) => commands.createFolder(p),
  // The whole table does not see the folder: the access model's own words (ADR 0113).
  hide: (folder) => commands.accessSet([folder], { kind: "set", set: { whole: "none", rows: [] }, secret_name: null }),
  createFile: (p, b64) => commands.createFile(p, b64),
  boardText: (j) => commands.boardText(j),
  hash: (b64) => hashOfBase64(b64),
  encode: textBase64,
};
