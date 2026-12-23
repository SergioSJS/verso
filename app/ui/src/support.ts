// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a person may support Verso (asked for by the maintainer on
// 2026-12-23): a line at the foot of the settings' list of sections and an
// item of Credits. The app opens it in the system's browser by a command
// with no argument (`open_support_page`, app/src-tauri/src/web.rs, which
// has the same address); a browser's window opens a tab (web/bridge.ts).

import { LANG } from "./strings";

export const SUPPORT_PAGE = "https://ko-fi.com/meioorc";

const pt = {
  title: "Apoie o Verso",
  desc: "O Verso é gratuito e de código aberto. Se ele ajuda as suas notas ou a sua mesa, você pode pagar um café no Ko-fi. A página abre no seu navegador.",
  foot: "Apoie no Ko-fi",
  open: "Abrir o Ko-fi",
  opens: "Apoie o Verso no Ko-fi: abre no seu navegador",
};
const en: typeof pt = {
  title: "Support Verso",
  desc: "Verso is free and open source. If it helps your notes or your table, you can buy it a coffee on Ko-fi. The page opens in your browser.",
  foot: "Support on Ko-fi",
  open: "Open Ko-fi",
  opens: "Support Verso on Ko-fi: opens in your browser",
};
export const sup = LANG.toLowerCase().startsWith("pt") ? pt : en;
