// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The way to support Verso, in the settings (src/support.ts): a quiet line
// at the foot of the list of sections, there whatever the section, and an
// item of Credits, which the settings' search finds.

import { commands } from "../../bindings";
import { h } from "../../dom";
import { errorSentence } from "../../errors";
import { icon } from "../../icons";
import { SUPPORT_PAGE, sup } from "../../support";
import type { ItemCtx, SettingItem } from "./types";

/** Opens the page; why it did not open is said in `said`. */
async function open(said: HTMLElement): Promise<void> {
  const r = await commands.openSupportPage();
  said.textContent = r.status === "ok" ? "" : `${errorSentence(r.error)} ${SUPPORT_PAGE}`;
}

function saidLine(): HTMLElement {
  const said = h("span", "support-said");
  said.setAttribute("role", "status");
  return said;
}

export function supportFoot(): HTMLElement {
  const foot = h("div", "settings-foot");
  const said = saidLine();
  const b = h("button", "settings-support");
  b.type = "button";
  b.title = SUPPORT_PAGE;
  b.setAttribute("aria-label", sup.opens);
  b.append(icon("cup"), h("span", "", sup.foot));
  b.addEventListener("click", () => void open(said));
  foot.append(b, said);
  return foot;
}

export function supportItem(ctx: ItemCtx): SettingItem {
  return {
    section: "credits",
    title: sup.title,
    // Found by the name written without its hyphen too.
    desc: `${sup.desc} kofi`,
    node: () => {
      const box = h("div", "support-item");
      const said = saidLine();
      const b = h("button", "btn", sup.open);
      b.type = "button";
      b.title = SUPPORT_PAGE;
      b.addEventListener("click", () => void open(said));
      box.append(b, said);
      return ctx.item(sup.title, sup.desc, box);
    },
  };
}
