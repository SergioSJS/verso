// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { onPhone } from "./screen/phoneWords";

// What a person is told of a synced folder's live note (ADR 0082 item 14),
// in words — never a colour alone — in pt-BR and English: the state in the
// tab and the status bar, and the sentences a screen reader hears.

/** Why a synced folder's note is local now; `old`: a scene its server is
 *  too old to have. */
export type Why = "offline" | "paused" | "off" | "setting" | "old";

/** What a live file is, as the sentences name it: a note, a board, any
 *  other file (ADR 0082 item 12). */
export type What = "note" | "board" | "file";

/** A note's state, as the tab and the status bar say it. */
export type LiveState = { kind: "live"; others: string[]; reader: boolean; /** Open in another window of the person's own too. */ mine?: boolean } | { kind: "local"; why: Why } | { kind: "catching" } | { kind: "down" };

const pt = {
  and: "e",
  alone: "ao vivo, só você",
  aloneTwice: "ao vivo, só você (também em outra janela)",
  with: (names: string) => `ao vivo, com ${names}`,
  reading: "só lendo",
  local: {
    offline: "local — sem conexão",
    paused: "local — sincronização pausada",
    off: "local — sincronização desligada",
    setting: "local — edição junto desligada",
    old: "local — servidor antigo",
  } as Record<Why, string>,
  catching: "pondo em dia…",
  // A server's window whose link dropped: nothing of it is local.
  down: "sem conexão",
  joined: (name: string) => `${name} entrou na nota.`,
  left: (name: string) => `${name} saiu da nota.`,
  returned: (name: string) => `${name} voltou à nota.`,
  because: {
    offline: "a conexão caiu",
    paused: "a sincronização foi pausada",
    off: "a sincronização foi desligada",
    setting: "editar junto foi desligado para esta pasta",
    old: "o servidor precisa ser atualizado para receber a cena",
  } as Record<Why, string>,
  wentLocal: (because: string) => `A nota agora é local: ${because}; seu texto está salvo neste computador.`,
  back: "A nota está ao vivo de novo.",
  anew: "De volta: a nota foi comparada com a do servidor; onde os dois mudaram, sua versão ficou numa cópia ao lado.",
  setting: "Editar notas junto enquanto online",
  settingDesc:
    "Uma nota aberta aqui entra na sala do servidor: quem estiver nela — no navegador ou em outro aparelho — edita junto, ao vivo. Desligado, as notas são editadas neste computador e cruzam ao salvar.",
  // The tab's notice when the setting is off (liveOff.ts).
  off: { text: "Edição ao vivo desligada nesta pasta", open: "Abrir a configuração de editar notas junto" },
  // A board, any other file (ADR 0082 item 12).
  other: {
    board: {
      joined: (name: string) => `${name} entrou no board.`,
      left: (name: string) => `${name} saiu do board.`,
      returned: (name: string) => `${name} voltou ao board.`,
      wentLocal: (because: string) => `O board agora é local: ${because}; ele está salvo neste computador.`,
      back: "O board está ao vivo de novo.",
      anew: "De volta: o board foi comparado com o do servidor; onde os dois mudaram, sua versão ficou numa cópia ao lado.",
    },
    file: {
      joined: (name: string) => `${name} entrou no arquivo.`,
      left: (name: string) => `${name} saiu do arquivo.`,
      returned: (name: string) => `${name} voltou ao arquivo.`,
      wentLocal: (because: string) => `O arquivo agora é local: ${because}; seu texto está salvo neste computador.`,
      back: "O arquivo está ao vivo de novo.",
      anew: "De volta: o arquivo foi comparado com o do servidor; onde os dois mudaram, sua versão ficou numa cópia ao lado.",
    },
  },
};

const en: typeof pt = {
  and: "and",
  alone: "live, alone",
  aloneTwice: "live, alone (in another window too)",
  with: (names) => `live, with ${names}`,
  reading: "reading only",
  local: {
    offline: "local — offline",
    paused: "local — sync paused",
    off: "local — sync off",
    setting: "local — editing together off",
    old: "local — old server",
  },
  catching: "catching up…",
  down: "offline",
  joined: (name) => `${name} joined the note.`,
  left: (name) => `${name} left the note.`,
  returned: (name) => `${name} is back in the note.`,
  because: {
    offline: "the connection dropped",
    paused: "sync was paused",
    off: "sync was turned off",
    setting: "editing together was turned off for this folder",
    old: "the server has to be updated to take the scene",
  },
  wentLocal: (because) => `The note is now local: ${because}; your text is saved on this computer.`,
  back: "The note is live again.",
  anew: "Back online: the note was compared with the server's; where both changed, your version is kept in a copy beside it.",
  setting: "Edit notes together while online",
  settingDesc:
    "A note opened here joins the server's room: whoever is in it — in the browser or on another device — edits together, live. Off, notes are edited on this computer and cross on save.",
  off: { text: "Live editing is off for this folder", open: "Open the setting for editing notes together" },
  other: {
    board: {
      joined: (name) => `${name} joined the board.`,
      left: (name) => `${name} left the board.`,
      returned: (name) => `${name} is back on the board.`,
      wentLocal: (because) => `The board is now local: ${because}; it is saved on this computer.`,
      back: "The board is live again.",
      anew: "Back online: the board was compared with the server's; where both changed, your version is kept in a copy beside it.",
    },
    file: {
      joined: (name) => `${name} joined the file.`,
      left: (name) => `${name} left the file.`,
      returned: (name) => `${name} is back in the file.`,
      wentLocal: (because) => `The file is now local: ${because}; your text is saved on this computer.`,
      back: "The file is live again.",
      anew: "Back online: the file was compared with the server's; where both changed, your version is kept in a copy beside it.",
    },
  },
};

/** The words in the language `lang` names ("pt…" or anything else). */
export function liveWords(lang: string): typeof pt {
  return onPhone(lang.startsWith("pt") ? pt : en);
}

/** The notice of a folder whose live editing is off, and its control's label. */
export function liveOffWords(lang: string): { text: string; open: string } {
  return liveWords(lang).off;
}

/** Names as a sentence lists them: "Ana", "Ana e Bia", "Ana, Bia e Caio". */
export function names(list: readonly string[], lang: string): string {
  const w = liveWords(lang);
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} ${w.and} ${list[list.length - 1]}`;
}

/** The state in a few words: "ao vivo, com Ana e Bia", "local — sem conexão". */
export function liveLine(state: LiveState, lang: string): string {
  const w = liveWords(lang);
  if (state.kind === "catching") return w.catching;
  if (state.kind === "down") return w.down;
  if (state.kind === "local") return w.local[state.why];
  const line = state.others.length ? w.with(names(state.others, lang)) : state.mine ? w.aloneTwice : w.alone;
  return state.reader ? `${line} (${w.reading})` : line;
}

/** The sentences for `what`: a note's, a board's, a file's. */
function said(what: What, lang: string): { joined: (n: string) => string; left: (n: string) => string; returned: (n: string) => string; wentLocal: (b: string) => string; back: string; anew: string } {
  const w = liveWords(lang);
  return what === "note" ? w : w.other[what];
}

/** What a screen reader hears of the people of one live file as they come
 *  and go. `fresh` are the newcomers that are news; one said to have left is
 *  said to be back, news or not. */
export class PeopleTold {
  private readonly away = new Set<string>();

  /** The sentences of a change from `before` to `now`; none while the file is
   *  not `shown`, and who left then is not said to be back after. */
  lines(before: readonly string[], now: readonly string[], fresh: readonly string[], lang: string, what: What = "note", shown = true): string[] {
    const w = said(what, lang);
    const back = now.filter((n) => !before.includes(n) && this.away.has(n) && !fresh.includes(n));
    const left = before.filter((n) => !now.includes(n));
    for (const n of now) this.away.delete(n);
    if (!shown) return [];
    for (const n of left) this.away.add(n);
    return [...fresh.map(w.joined), ...back.map(w.returned), ...left.map(w.left)];
  }
}

/** What a screen reader hears when the note goes local, and why. */
export function localSaid(why: Why, lang: string, what: What = "note"): string {
  return said(what, lang).wentLocal(liveWords(lang).because[why]);
}

/** What a screen reader hears when the file is live again, or was read
 *  anew after sync compared it. */
export function backSaid(lang: string, what: What = "note", anew = false): string {
  const w = said(what, lang);
  return anew ? w.anew : w.back;
}
