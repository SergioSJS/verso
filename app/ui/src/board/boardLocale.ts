// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Excalidraw's words completed in Portuguese, apart from the board's own
// module: the window asks for both at once (`loadBoardModule`), so the two
// locale files are downloaded while the board's large module is, not after
// it has run (measured 2026-11-18: 0.3 s of a board's first open).

import { PT_BR } from "./ptBR";

/** With the window in Portuguese, Verso's words for Excalidraw's labels
 *  (`ptBR.ts`): the ones its pt-BR leaves out, in place of the English it
 *  falls back to, and the ones Verso says otherwise — the tutorial names
 *  them as Verso does. Excalidraw is pinned at an exact build in
 *  package.json: its English and its pt-BR are these modules, hashed files
 *  of its build. */
export async function completeLocale(lang: string): Promise<void> {
  if (!lang.toLowerCase().startsWith("pt")) return;
  const modules = (await Promise.all([
    // @ts-expect-error — a module of the package's build, without types.
    import("../../node_modules/@excalidraw/excalidraw/dist/prod/locales/en-APPZPZFQ.js"),
    // @ts-expect-error — a module of the package's build, without types.
    import("../../node_modules/@excalidraw/excalidraw/dist/prod/locales/pt-BR-CZDV62R3.js"),
  ])) as Record<string, unknown>[];
  for (const [path, text] of Object.entries(PT_BR)) {
    const parts = path.split(".");
    const last = parts[parts.length - 1];
    for (const m of modules) {
      let at: Record<string, unknown> | undefined = ((m["default"] ?? m) as Record<string, unknown>)[parts[0] ?? ""] as Record<string, unknown> | undefined;
      for (const part of parts.slice(1, -1)) at = at?.[part] as Record<string, unknown> | undefined;
      if (at && typeof at === "object" && last) at[last] = text;
    }
  }
}
