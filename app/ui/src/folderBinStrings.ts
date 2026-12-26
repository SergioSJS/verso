// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What deleting a folder from the server says (ADR 0123), in both languages
// (ADR 0035): the folder menu's entry, the dialog that asks, the folder
// trash in Settings › Servers and the browser's folder list.

import { LANG } from "./strings";

const pt = {
  menu: "Apagar esta pasta do servidor…",
  rowButton: "Apagar do servidor…",
  menuNamed: (name: string) => `Apagar ${name} do servidor`,
  title: (name: string) => `Apagar “${name}” do servidor?`,
  lead: (days: number) =>
    days > 0
      ? `Vai a pasta inteira: o nome, as pessoas, os compartilhamentos, as mesas, os links de leitura e o histórico. Ela vai para a lixeira de pastas do servidor, de onde você a restaura como estava por ${days} dias; depois é apagada de vez.`
      : "Vai a pasta inteira: o nome, as pessoas, os compartilhamentos, as mesas, os links de leitura e o histórico. Ela vai para a lixeira de pastas do servidor, de onde você a restaura como estava até apagá-la de vez.",
  people: (n: number, members: number, shares: number) =>
    n === 0
      ? "Ninguém mais tem acesso a ela."
      : `${n === 1 ? "1 pessoa perde" : `${n} pessoas perdem`} o acesso: ${members} da pasta toda e ${shares} por compartilhamentos.`,
  tables: (n: number) => (n === 1 ? "A mesa da pasta fecha; os jogadores estão entre essas pessoas." : `As ${n} mesas da pasta fecham; os jogadores estão entre essas pessoas.`),
  readLinks: (n: number) => (n === 1 ? "1 link de leitura para de abrir." : `${n} links de leitura param de abrir.`),
  devices: "Quem tem uma cópia sincronizada fica com os arquivos no próprio aparelho, e a sincronização para. Nada é apagado no aparelho de ninguém.",
  typeName: (name: string) => `Para confirmar, escreva o nome da pasta: ${name}`,
  confirm: "Apagar do servidor",
  cancel: "Cancelar",
  loading: "Vendo quem tem acesso…",
  deleted: (name: string) => `“${name}” está na lixeira de pastas`,
  deletedWhy: (until: string | null) =>
    until ? `Você a restaura em Ajustes › Servidores até ${until}.` : "Você a restaura em Ajustes › Servidores até apagá-la de vez.",
  deletedWhyWeb: (until: string | null) =>
    until ? `Você a restaura na lista de pastas (Abrir outra pasta) até ${until}.` : "Você a restaura na lista de pastas (Abrir outra pasta) até apagá-la de vez.",
  trash: "Lixeira de pastas",
  trashLead: "Pastas apagadas do servidor. Quem tinha uma cópia sincronizada ficou com os arquivos.",
  by: (who: string | null, when: string) => (who ? `apagada por ${who} em ${when}` : `apagada em ${when}`),
  until: (when: string) => `apagada de vez em ${when}`,
  forever: "fica até ser apagada de vez",
  notYours: "só a dona restaura",
  restore: "Restaurar",
  restoreNamed: (name: string) => `Restaurar ${name}`,
  restored: (name: string) => `“${name}” voltou, com as pessoas e os compartilhamentos de antes. Quem sincronizava liga a sincronização de novo.`,
  purge: "Apagar agora",
  purgeNamed: (name: string) => `Apagar ${name} de vez`,
  purgeAsk: (name: string) => `Apagar “${name}” de vez? Os arquivos, o histórico e as pessoas da pasta saem do servidor e não voltam. Escreva o nome para confirmar.`,
  purgeYes: "Apagar de vez",
  purged: (name: string) => `“${name}” foi apagada de vez do servidor.`,
  mismatch: "O nome não confere: escreva-o exatamente como está.",
  proveCancelled: "Sem confirmar que é você, nada foi apagado.",
  notReached: "O servidor desta pasta não está ao alcance agora: tente de novo quando ela estiver conectada.",
};

const en: typeof pt = {
  menu: "Delete this folder from the server…",
  rowButton: "Delete from server…",
  menuNamed: (name) => `Delete ${name} from the server`,
  title: (name) => `Delete “${name}” from the server?`,
  lead: (days) =>
    days > 0
      ? `The whole folder goes: its name, people, shares, tables, read links and history. It goes to the server's folder trash, where you can restore it as it was for ${days} days; then it is deleted for good.`
      : "The whole folder goes: its name, people, shares, tables, read links and history. It goes to the server's folder trash, where you can restore it as it was until you delete it for good.",
  people: (n, members, shares) =>
    n === 0 ? "Nobody else has access to it." : `${n === 1 ? "1 person loses" : `${n} people lose`} access: ${members} of the whole folder and ${shares} through shares.`,
  tables: (n) => (n === 1 ? "The folder's table closes; its players are among these people." : `The folder's ${n} tables close; their players are among these people.`),
  readLinks: (n) => (n === 1 ? "1 read link stops opening." : `${n} read links stop opening.`),
  devices: "Whoever has a synced copy keeps the files on their own device, and its sync stops. Nothing is deleted on anyone's device.",
  typeName: (name) => `To confirm, type the folder's name: ${name}`,
  confirm: "Delete from the server",
  cancel: "Cancel",
  loading: "Looking at who has access…",
  deleted: (name) => `“${name}” is in the folder trash`,
  deletedWhy: (until) => (until ? `Restore it in Settings › Servers until ${until}.` : "Restore it in Settings › Servers until you delete it for good."),
  deletedWhyWeb: (until) => (until ? `Restore it in the list of folders (Open another folder) until ${until}.` : "Restore it in the list of folders (Open another folder) until you delete it for good."),
  trash: "Folder trash",
  trashLead: "Folders deleted from the server. Whoever had a synced copy kept the files.",
  by: (who, when) => (who ? `deleted by ${who} on ${when}` : `deleted on ${when}`),
  until: (when) => `deleted for good on ${when}`,
  forever: "kept until deleted for good",
  notYours: "only its owner restores it",
  restore: "Restore",
  restoreNamed: (name) => `Restore ${name}`,
  restored: (name) => `“${name}” is back, with its people and shares as they were. Whoever synced it turns sync on again.`,
  purge: "Delete now",
  purgeNamed: (name) => `Delete ${name} for good`,
  purgeAsk: (name) => `Delete “${name}” for good? Its files, history and people leave the server and do not come back. Type its name to confirm.`,
  purgeYes: "Delete for good",
  purged: (name) => `“${name}” was deleted from the server for good.`,
  mismatch: "The name does not match: type it exactly as it is.",
  proveCancelled: "Without confirming it is you, nothing was deleted.",
  notReached: "This folder's server is not in reach now: try again once the folder is connected.",
};

export const fb = LANG.toLowerCase().startsWith("pt") ? pt : en;
