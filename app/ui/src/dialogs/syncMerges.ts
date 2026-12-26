// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The notes sync merged by block (ADR 0122 item 9, decided 2026-11-15), in
// the Sync section: each merge of the last 30 days with what came from each
// side — "See what was merged", the result with each changed piece marked
// by its side — and "Undo the merge", which puts the server's version back
// under the note's name and this device's in a conflict's copy beside it,
// refused once the note changed since. A merge that left a `> [!conflict]`
// box in the note says so: the person keeps what they want and deletes the
// box. The same on the desktop, the phone and a browser's offline copy.

import { commands, type SyncLogEntry, type SyncMerge, type SyncMergeView } from "../bindings";
import { ask } from "../dialog";
import { h } from "../dom";
import { fail } from "../errors";
import { openNote } from "../layout/spaces";

const pt = {
  title: "Juntadas por bloco",
  intro: "Notas e boards mudados aqui e em outro lugar ao mesmo tempo foram juntados sozinhos: cada trecho ou cartão mudado de um lado só ficou, e o que os dois mudaram ficou num quadro “conflito” na nota. Veja o que veio de cada lado, ou desfaça.",
  counts: (here: number, there: number) => {
    const a = here === 1 ? "1 trecho daqui" : `${here} trechos daqui`;
    const b = there === 1 ? "1 do servidor" : `${there} do servidor`;
    return `${a}, ${b}.`;
  },
  conflicts: (n: number) =>
    n === 1
      ? "Os dois lados mudaram 1 trecho: ele está na nota num quadro “conflito”, com as duas versões. Fique com o que quiser e apague o quadro."
      : `Os dois lados mudaram ${n} trechos: estão na nota em quadros “conflito”, com as duas versões. Fique com o que quiser e apague os quadros.`,
  when: (at: string, by: string | null) => (by ? `${at}, com a versão de ${by}` : at),
  see: "Ver o que foi juntado",
  open: "Abrir a nota",
  undo: "Desfazer a junção",
  undoAsk: (note: string) => `Desfazer a junção de ${note}? A versão do servidor volta para a nota e a deste aparelho fica ao lado, numa cópia de conflito.`,
  undone: (at: string) => `Desfeita em ${at}: a sua versão está numa cópia de conflito.`,
  changedSince: "A nota mudou depois da junção: desfazer não está mais disponível. O histórico da nota tem as versões de antes.",
  origin: { here: "Daqui", there: "Do servidor", both: "Igual nos dois", conflict: "Os dois mudaram: quadro de conflito" } as Record<string, string>,
  unchanged: (n: number) => (n === 1 ? "1 linha sem mudança" : `${n} linhas sem mudança`),
  no: "Cancelar",
  // The recent activity's line.
  merged: (m: { here: number; there: number; conflicts: number }) =>
    `por bloco: ${m.here} daqui, ${m.there} do servidor${m.conflicts ? `, ${m.conflicts} em conflito` : ""}`,
  why: {
    no_base: "sem a versão de antes guardada neste aparelho",
    too_large: "nota grande demais para juntar (mais de 4 MiB)",
    too_many_blocks: "nota com trechos demais para juntar",
    too_many_edits: "mudanças demais para juntar",
    not_text: "não é texto",
    line_ends: "fins de linha diferentes nos dois lados",
    frontmatter: "as propriedades mudaram dos dois lados de um jeito que não se junta",
    same_key: "a mesma chave mudou dos dois lados",
    unsplit: "o resultado não ficaria certo",
    same_element: "o mesmo elemento do board mudou dos dois lados",
    board: "o board não está no formato do Obsidian, ou tem um elemento sem id",
  } as Record<string, string>,
};

const en: typeof pt = {
  title: "Merged by block",
  intro: "Notes and boards changed here and elsewhere at the same time were merged on their own: each part or card changed on one side only was kept, and what both changed went into a “conflict” box in the note. See what came from each side, or undo.",
  counts: (here, there) => `${here === 1 ? "1 part from here" : `${here} parts from here`}, ${there} from the server.`,
  conflicts: (n) =>
    n === 1
      ? "Both sides changed 1 part: it is in the note in a “conflict” box, with both versions. Keep what you want and delete the box."
      : `Both sides changed ${n} parts: they are in the note in “conflict” boxes, with both versions. Keep what you want and delete the boxes.`,
  when: (at, by) => (by ? `${at}, with ${by}'s version` : at),
  see: "See what was merged",
  open: "Open the note",
  undo: "Undo the merge",
  undoAsk: (note) => `Undo the merge of ${note}? The server's version goes back into the note and this device's stays beside it, in a conflict copy.`,
  undone: (at) => `Undone on ${at}: your version is in a conflict copy.`,
  changedSince: "The note changed after the merge: undo is no longer offered. The note's history has the versions from before.",
  origin: { here: "From here", there: "From the server", both: "The same on both", conflict: "Both changed it: conflict box" },
  unchanged: (n) => (n === 1 ? "1 line unchanged" : `${n} lines unchanged`),
  no: "Cancel",
  merged: (m) => `by block: ${m.here} from here, ${m.there} from the server${m.conflicts ? `, ${m.conflicts} in conflict` : ""}`,
  why: {
    no_base: "no earlier version kept on this device",
    too_large: "note too large to merge (over 4 MiB)",
    too_many_blocks: "note with too many parts to merge",
    too_many_edits: "too many changes to merge",
    not_text: "not text",
    line_ends: "different line ends on the two sides",
    frontmatter: "the properties changed on both sides in a way that does not merge",
    same_key: "the same key changed on both sides",
    unsplit: "the result would not come out right",
    same_element: "the same element of the board changed on both sides",
    board: "the board is not in Obsidian's layout, or has an element without an id",
  },
};

const words = (): typeof pt => (document.documentElement.lang.startsWith("pt") ? pt : en);
const locale = (): string => (document.documentElement.lang.startsWith("pt") ? "pt-BR" : "en");
const when = (stamp: string): string => new Date(stamp).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** What the recent activity adds to a line: a merge's counts, or why a
 *  copy was made of a note that merges by block. */
export function ledgerDetail(e: SyncLogEntry): string | null {
  const s = words();
  if (e.what === "merged" && e.merge) return s.merged(e.merge);
  if (e.what === "conflict" && e.why) return s.why[e.why] ?? e.why;
  return null;
}

/** The merges whose comparison the person has open, kept across redraws. */
const seeing = new Set<number>();

function button(label: string, kind: string, run: () => void): HTMLButtonElement {
  const b = h("button", `btn ${kind}`.trim(), label);
  b.type = "button";
  b.addEventListener("click", run);
  return b;
}

/** The section of merges, filled when the list arrives: empty and hidden
 *  when there is none. */
export function mergesSection(refresh: () => Promise<void>): HTMLElement {
  const s = words();
  const box = h("section", "sync-merges");
  box.hidden = true;
  box.setAttribute("aria-labelledby", "sync-merges-title");
  void commands.folderSyncMerges().then((r) => {
    // A host or mock that answers nothing has no merge to list.
    if (r.status !== "ok" || !Array.isArray(r.data) || r.data.length === 0) return;
    const title = h("h3", "sync-h", s.title);
    title.id = "sync-merges-title";
    box.append(title, h("p", "sync-item-why", s.intro));
    for (const m of r.data.slice(0, 12)) box.append(item(m, refresh));
    box.hidden = false;
  });
  return box;
}

function item(m: SyncMerge, refresh: () => Promise<void>): HTMLElement {
  const s = words();
  const el = h("article", "sync-item sync-merge");
  el.dataset["merge"] = String(m.id);
  if (m.conflicts > 0 && !m.undone) el.classList.add("has-conflict");
  el.append(h("h4", "sync-item-title", m.path), h("p", "sync-item-why", `${s.when(when(m.at), m.by)} · ${s.counts(m.here, m.there)}`));
  if (m.conflicts > 0 && !m.undone) el.append(h("p", "sync-item-why sync-merge-conflict", s.conflicts(m.conflicts)));
  const panel = h("div", "sync-merge-view");
  panel.hidden = !seeing.has(m.id);
  const actions = h("div", "sync-row");
  // A disclosure: its name stays, its state is aria-expanded.
  const see = button(s.see, "", () => {
    if (seeing.has(m.id)) {
      seeing.delete(m.id);
      panel.hidden = true;
      see.setAttribute("aria-expanded", "false");
      return;
    }
    seeing.add(m.id);
    panel.hidden = false;
    see.setAttribute("aria-expanded", "true");
    void show(panel, m.id, undo);
  });
  see.setAttribute("aria-expanded", String(seeing.has(m.id)));
  see.setAttribute("aria-controls", `sync-merge-view-${m.id}`);
  panel.id = `sync-merge-view-${m.id}`;
  const open = button(s.open, "quiet", () => openNote(m.path, false));
  const undo = button(s.undo, "quiet", () => {
    void ask(s.undoAsk(m.path), { yes: s.undo, no: s.no }).then((yes) => {
      if (!yes) return;
      void commands.folderSyncMergeUndo(m.id).then((r) => {
        if (r.status !== "ok") return fail(r.error);
        void refresh();
      });
    });
  });
  actions.append(see, open);
  if (m.undone) el.append(h("p", "sync-item-why", s.undone(when(m.undone))));
  else actions.append(undo);
  el.append(actions, panel);
  if (seeing.has(m.id)) void show(panel, m.id, undo);
  return el;
}

/** The result, each changed piece under where it came from; the base's
 *  own text folded. A note changed since: undo goes, said why. */
async function show(panel: HTMLElement, id: number, undo: HTMLButtonElement): Promise<void> {
  const s = words();
  const r = await commands.folderSyncMergeView(id);
  if (r.status !== "ok") return fail(r.error);
  panel.replaceChildren(...pieces(r.data));
  if (!r.data.current && !r.data.merge.undone) {
    undo.remove();
    panel.prepend(h("p", "sync-item-why", s.changedSince));
  }
}

function pieces(v: SyncMergeView): HTMLElement[] {
  const s = words();
  const out: HTMLElement[] = [];
  for (const p of v.pieces) {
    if (p.origin === null) {
      const n = p.text.split("\n").filter((l, i, all) => l !== "" || i < all.length - 1).length;
      const fold = h("details", "sync-merge-same");
      fold.append(h("summary", "", s.unchanged(n)), h("pre", "", p.text));
      out.push(fold);
      continue;
    }
    const piece = h("div", "sync-merge-piece");
    piece.dataset["origin"] = p.origin;
    piece.append(h("span", "sync-merge-from", s.origin[p.origin] ?? p.origin), h("pre", "", p.text));
    out.push(piece);
  }
  return out;
}
