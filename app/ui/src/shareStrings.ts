// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What sharing between people on one UniVerso says (ADR 0081), in both
// languages (ADR 0035): the share dialog, the tree's mark, a link out of
// what was shared, the lists of folders and the folder switcher.

import { phoneAware } from "./screen/phoneWords";
import { LANG } from "./strings";

const pt = {
  share: "Compartilhar…",
  shareWhole: "Compartilhar a pasta toda…",
  title: (name: string) => `Compartilhar “${name}”`,
  titleWhole: (name: string) => `Pessoas da pasta “${name}”`,
  kept: "Quem recebe e sincroniza fica com o que baixou, mesmo depois que você tirar o acesso.",
  people: "Quem tem acesso",
  nobody: "Ninguém ainda.",
  you: "você",
  roleReader: "lê",
  roleEditor: "edita",
  roleOwner: "dona",
  roleOf: (name: string, role: string) => `${name}, ${role}; mudar o papel`,
  remove: "Tirar",
  removeNamed: (name: string) => `Tirar ${name}`,
  confirmRemove: (name: string) => `Tirar o acesso de ${name}? As janelas abertas fecham a pasta agora.`,
  yes: "Sim, tirar",
  cancel: "Cancelar",
  email: "E-mail",
  role: "Papel",
  add: "Compartilhar",
  added: (email: string) => `Compartilhada com ${email}.`,
  removed: "Acesso tirado.",
  saved: "Salvo.",
  nameClash: (name: string) => `Já existe outra pessoa chamada ${name} nesta mesa: peça a uma das duas que troque o nome de exibição.`,
  noAccount: "Nenhuma conta tem esse e-mail neste servidor: peça a quem administra um convite para essa pessoa.",
  noAccountInvite: (email: string) => `Nenhuma conta tem o e-mail ${email} neste servidor. Você pode convidar quem ainda não tem conta: gere um link de convite e mande para a pessoa. Ela cria a conta e já entra com este papel.`,
  inviteReadersOnly: "Seu convite dá leitura: escolha “lê” e gere o link de novo. Depois que a pessoa entrar, você pode dar mais.",
  inviteTooMany: (n: number) => `Você já tem ${n} convites esperando, o máximo. Espere que um seja usado ou vença, ou peça a quem administra o servidor que encerre um.`,
  inviteMake: "Gerar link de convite",
  inviteMakeNamed: (email: string) => `Gerar link de convite para ${email}`,
  inviteField: "Link do convite",
  inviteCopy: "Copiar o link",
  inviteCopied: "Link copiado.",
  inviteExpires: (date: string) => `Uso único, vale até ${date}.`,
  proveFirst: "Dar ou mudar um papel pede que você confirme que é você; nada mudou.",
  stop: "Parar de compartilhar",
  confirmStop: "Parar de compartilhar esta pasta com todo mundo? As janelas abertas fecham a pasta agora.",
  stopped: "A pasta não é mais compartilhada.",
  close: "Fechar",
  missing: "A pasta compartilhada não está mais aqui: foi renomeada ou movida fora do servidor. Pare de compartilhar e compartilhe a pasta de novo onde ela está.",
  attachmentsLooking: "Procurando os anexos que as notas mostram…",
  attachmentsOutside: (n: number, folder: string) => `${n === 1 ? "Um anexo" : `${n} anexos`} que as notas mostram ${n === 1 ? "fica" : "ficam"} fora desta pasta, em “${folder}”: quem recebe vê no lugar “não está no que foi compartilhado com você”.`,
  attachmentsAtRoot: (n: number) => `${n === 1 ? "Um anexo" : `${n} anexos`} que as notas mostram ${n === 1 ? "fica" : "ficam"} na raiz da pasta: para compartilhar, mova-os para uma pasta de anexos.`,
  attachmentsAdd: (folder: string) => `Incluir “${folder}”, só leitura`,
  attachmentsShown: (folder: string) => `A pasta de anexos “${folder}” vai junto, só leitura.`,
  attachmentsRemove: "Não incluir mais",
  attachmentsNone: "Os anexos que as notas mostram estão dentro desta pasta.",
  notShared: "Não está no que foi compartilhado com você.",
  notSharedShort: "não compartilhado",
  deleteEndsShares: "Ela está compartilhada: o compartilhamento acaba junto, e quem recebe perde o acesso.",
  sharedWith: (n: number) => (n === 1 ? "compartilhada com 1 pessoa" : `compartilhada com ${n} pessoas`),
  notOnServer: "Esta pasta não está num servidor: sincronize com um UniVerso para compartilhar.",
  // The folder switcher (item 5).
  switcher: "Trocar de pasta",
  here: "Neste computador",
  herePhone: "Neste celular",
  mine: "Meus",
  sharedWithMe: "Compartilhados comigo",
  sharedByMe: "Compartilhados por mim",
  openOther: "Abrir outra pasta…",
  // The iOS app opens only the folders in its own Documents (review #4).
  openOtherNone: "Neste aparelho, o Verso abre só as pastas que estão nos Documentos dele; elas aparecem na lista de pastas.",
  moreFolders: (n: number) => `Mais ${n}…`,
  hideFolder: (name: string) => `Ocultar “${name}” da lista`,
  folderHidden: (name: string) => `“${name}” saiu da lista`,
  folderHiddenUndo: "Desfazer",
  folderHiddenWhy: "Nada foi apagado. Ajustes › Arquivos e links › Mostrar pastas ocultas traz de volta.",
  showHiddenTitle: "Mostrar pastas ocultas",
  showHiddenDesc: "Traz de volta ao seletor de pastas as pastas recentes que você tirou da lista com o ×. Nada foi apagado.",
  showHiddenButton: (n: number) => (n === 0 ? "Nenhuma pasta oculta" : n === 1 ? "Mostrar 1 pasta oculta" : `Mostrar ${n} pastas ocultas`),
  fullPath: (name: string, place: string) => (place ? `${name} — ${place}` : name),
  manage: "Servidores…",
  loading: "Carregando…",
  ownerIs: (name: string) => `de ${name}`,
  gone: "não está mais lá",
  current: "aberta",
};

const en: typeof pt = {
  share: "Share…",
  shareWhole: "Share the whole folder…",
  title: (name) => `Share “${name}”`,
  titleWhole: (name) => `People of the folder “${name}”`,
  kept: "Whoever receives and syncs keeps what they downloaded, even after you remove their access.",
  people: "Who has access",
  nobody: "Nobody yet.",
  you: "you",
  roleReader: "reads",
  roleEditor: "edits",
  roleOwner: "owner",
  roleOf: (name, role) => `${name}, ${role}; change role`,
  remove: "Remove",
  removeNamed: (name) => `Remove ${name}`,
  confirmRemove: (name) => `Remove ${name}'s access? Their open windows close the folder now.`,
  yes: "Yes, remove",
  cancel: "Cancel",
  email: "E-mail",
  role: "Role",
  add: "Share",
  added: (email) => `Shared with ${email}.`,
  removed: "Access removed.",
  saved: "Saved.",
  nameClash: (name) => `There is already another ${name} at this table: ask one of them to change their display name.`,
  noAccount: "No account has that e-mail on this server: ask whoever runs it for an invitation for that person.",
  noAccountInvite: (email) => `No account has the e-mail ${email} on this server. You may invite someone who has no account yet: make an invitation link and send it to the person. They make the account and come in with this role.`,
  inviteReadersOnly: "Your invitation gives reading: choose “reads” and make the link again. Once the person is in, you may give more.",
  inviteTooMany: (n) => `You have ${n} invitations waiting already, the most. Wait until one is used or expires, or ask whoever runs the server to end one.`,
  inviteMake: "Make an invitation link",
  inviteMakeNamed: (email) => `Make an invitation link for ${email}`,
  inviteField: "Invitation link",
  inviteCopy: "Copy the link",
  inviteCopied: "Link copied.",
  inviteExpires: (date) => `Single use, good until ${date}.`,
  proveFirst: "Giving or changing a role needs you to confirm it is you; nothing changed.",
  stop: "Stop sharing",
  confirmStop: "Stop sharing this folder with everyone? Their open windows close the folder now.",
  stopped: "The folder is no longer shared.",
  close: "Close",
  missing: "The shared folder is no longer here: it was renamed or moved outside the server. Stop sharing it and share the folder again where it is.",
  attachmentsLooking: "Looking for the attachments the notes show…",
  attachmentsOutside: (n, folder) => `${n === 1 ? "One attachment" : `${n} attachments`} the notes show ${n === 1 ? "is" : "are"} outside this folder, in “${folder}”: whoever receives sees “not in what was shared with you” in ${n === 1 ? "its" : "their"} place.`,
  attachmentsAtRoot: (n) => `${n === 1 ? "One attachment" : `${n} attachments`} the notes show ${n === 1 ? "is" : "are"} at the folder's root: to share ${n === 1 ? "it" : "them"}, move ${n === 1 ? "it" : "them"} into an attachments folder.`,
  attachmentsAdd: (folder) => `Include “${folder}”, read-only`,
  attachmentsShown: (folder) => `The attachments folder “${folder}” goes with it, read-only.`,
  attachmentsRemove: "Stop including it",
  attachmentsNone: "The attachments the notes show are inside this folder.",
  notShared: "Not in what was shared with you.",
  notSharedShort: "not shared",
  deleteEndsShares: "It is shared: the share ends with it, and whoever received it loses access.",
  sharedWith: (n) => (n === 1 ? "shared with 1 person" : `shared with ${n} people`),
  notOnServer: "This folder is not on a server: sync it with a UniVerso to share it.",
  switcher: "Switch folder",
  here: "On this computer",
  herePhone: "On this phone",
  mine: "Mine",
  sharedWithMe: "Shared with me",
  sharedByMe: "Shared by me",
  openOther: "Open another folder…",
  openOtherNone: "On this device, Verso opens only the folders in its own Documents; they are in the folder list.",
  moreFolders: (n: number) => `${n} more…`,
  hideFolder: (name: string) => `Hide “${name}” from the list`,
  folderHidden: (name: string) => `“${name}” left the list`,
  folderHiddenUndo: "Undo",
  folderHiddenWhy: "Nothing was deleted. Settings › Files and links › Show hidden folders brings it back.",
  showHiddenTitle: "Show hidden folders",
  showHiddenDesc: "Brings back to the folder switcher the recent folders you took off the list with the ×. Nothing was deleted.",
  showHiddenButton: (n: number) => (n === 0 ? "No hidden folders" : n === 1 ? "Show 1 hidden folder" : `Show ${n} hidden folders`),
  fullPath: (name: string, place: string) => (place ? `${name} — ${place}` : name),
  manage: "Servers…",
  loading: "Loading…",
  ownerIs: (name) => `${name}'s`,
  gone: "no longer there",
  current: "open",
};

export const sh = phoneAware(LANG.toLowerCase().startsWith("pt") ? pt : en);

/** Both languages, for the tests that check they say the same thing. */
export const shareWords = { pt, en };

/** What a grant says, and after it, when the person now at the table has a
 *  display name another person there already has (`name_clash` of the
 *  grant's answer, ADR 0074, decided 2026-12-06), that there are two of
 *  that name: the grant went through, and the owner may ask one to rename. */
export function withClash(done: string, clash: string | null | undefined, say: (name: string) => string = sh.nameClash): string {
  return clash ? `${done} ${say(clash)}` : done;
}

/** A role as the lists say it. */
export function roleWord(role: string): string {
  return role === "owner" ? sh.roleOwner : role === "editor" ? sh.roleEditor : sh.roleReader;
}
