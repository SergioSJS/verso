// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The console's words for a folder deleted from the server (ADR 0123), in
// both languages (ADR 0035). The language is the admin's (web/strings.ts).

import { lang } from "./strings";

const pt = {
  deleteTitle: "Apagar a pasta do servidor",
  deleteDesc: "A pasta inteira vai para a lixeira de pastas: o nome, as pessoas, os compartilhamentos, as mesas, os links de leitura e o histórico. Quem tem uma cópia sincronizada fica com os arquivos, e a sincronização para.",
  deleteButton: "Apagar a pasta…",
  impact: (people: number, members: number, shares: number, tables: number, links: number) =>
    `${people === 1 ? "1 pessoa perde" : `${people} pessoas perdem`} o acesso (${members} da pasta toda, ${shares} por compartilhamentos)` +
    (tables > 0 ? `; ${tables === 1 ? "1 mesa fecha" : `${tables} mesas fecham`}` : "") +
    (links > 0 ? `; ${links === 1 ? "1 link de leitura para" : `${links} links de leitura param`}` : "") +
    ".",
  kept: (days: number) => (days > 0 ? `Restaurável por ${days} dias; depois é apagada de vez.` : "Restaurável até ser apagada de vez à mão."),
  typeName: (name: string) => `Escreva o nome da pasta para confirmar: ${name}`,
  yes: "Apagar do servidor",
  cancel: "Cancelar",
  trash: "Lixeira de pastas",
  trashDesc: "Pastas apagadas do servidor, pela dona ou por um admin. Restauradas, voltam como estavam, com as pessoas e os compartilhamentos.",
  by: (who: string | null, when: string) => (who ? `apagada por ${who} em ${when}` : `apagada em ${when}`),
  until: (when: string) => `apagada de vez em ${when}`,
  forever: "fica até ser apagada de vez",
  owners: (list: string[]) => (list.length ? `dona: ${list.join(", ")}` : "sem dona: diga quem fica com ela ao restaurar"),
  newOwner: "E-mail de quem fica com a pasta",
  restore: "Restaurar",
  purge: "Apagar agora",
  purgeAsk: (name: string) => `Apagar “${name}” de vez? Os arquivos, o histórico e as pessoas saem do servidor e não voltam. Escreva o nome para confirmar.`,
  purgeYes: "Apagar de vez",
  onlyOwner: (n: number) => (n === 1 ? "Esta conta é a única dona de 1 pasta:" : `Esta conta é a única dona de ${n} pastas:`),
  onlyOwnerWhat: "Antes de remover a conta, escolha o que acontece com elas.",
  toTrash: "Apagar as pastas (vão para a lixeira de pastas; só um admin as restaura, dizendo a nova dona)",
  toGive: "Dar as pastas a outra conta, como dona",
  giveTo: "E-mail da nova dona",
  removeYes: "Remover a conta",
};

const en: typeof pt = {
  deleteTitle: "Delete the folder from the server",
  deleteDesc: "The whole folder goes to the folder trash: its name, people, shares, tables, read links and history. Whoever has a synced copy keeps the files, and its sync stops.",
  deleteButton: "Delete the folder…",
  impact: (people, members, shares, tables, links) =>
    `${people === 1 ? "1 person loses" : `${people} people lose`} access (${members} of the whole folder, ${shares} through shares)` +
    (tables > 0 ? `; ${tables === 1 ? "1 table closes" : `${tables} tables close`}` : "") +
    (links > 0 ? `; ${links === 1 ? "1 read link stops" : `${links} read links stop`}` : "") +
    ".",
  kept: (days) => (days > 0 ? `Restorable for ${days} days; then deleted for good.` : "Restorable until deleted for good by hand."),
  typeName: (name) => `Type the folder's name to confirm: ${name}`,
  yes: "Delete from the server",
  cancel: "Cancel",
  trash: "Folder trash",
  trashDesc: "Folders deleted from the server, by their owner or an admin. Restored, they come back as they were, with their people and shares.",
  by: (who, when) => (who ? `deleted by ${who} on ${when}` : `deleted on ${when}`),
  until: (when) => `deleted for good on ${when}`,
  forever: "kept until deleted for good",
  owners: (list) => (list.length ? `owner: ${list.join(", ")}` : "no owner: name who takes it when restoring"),
  newOwner: "E-mail of who takes the folder",
  restore: "Restore",
  purge: "Delete now",
  purgeAsk: (name) => `Delete “${name}” for good? Its files, history and people leave the server and do not come back. Type its name to confirm.`,
  purgeYes: "Delete for good",
  onlyOwner: (n) => (n === 1 ? "This account is the only owner of 1 folder:" : `This account is the only owner of ${n} folders:`),
  onlyOwnerWhat: "Before removing the account, choose what becomes of them.",
  toTrash: "Delete the folders (they go to the folder trash; only an admin restores them, naming the new owner)",
  toGive: "Give the folders to another account, as owner",
  giveTo: "E-mail of the new owner",
  removeYes: "Remove the account",
};

export function cfb(): typeof pt {
  return lang() === "pt" ? pt : en;
}
