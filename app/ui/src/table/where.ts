// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Where everyone is", in the Table panel (ADR 0121 item 13; the maintainer,
// 2026-11-18: when the party splits, "tem que ser possível invocar o jogador
// pra ver o mapa certo"): the game master's and a co-game-master's section,
// never a player's. Each player → scene · board, or "out of any scene",
// live (the server's `table-where`, no polling); a name takes him there (the
// board, Play on that scene, the camera on that player's token as his window
// knows it); "Call" brings one player to the scene he is playing, "Call
// everyone" all of them.

import { type TablePlace } from "../bindings";
import { h, ui } from "../dom";
import { icon } from "../icons";
import { LANG } from "../strings";
import { isTableRoot } from "../campaign";
import { placeWords } from "../board/whereModel";
import { runsAt } from "../play/runs";
import { goPlace, onWhere, placeNow, sceneName, summon, whereAt } from "../play/where";
import { whereStrings } from "../play/whereStrings";
import { pick } from "./pick";

const ws = whereStrings(LANG);

/** The table the panel is at, `null` when none is. */
function at(): string | null {
  const p = pick();
  if (p.choosing) return null;
  return p.current ?? (isTableRoot("") ? "" : null);
}

function button(cls: string, label: string, title: string, ic?: Parameters<typeof icon>[0]): HTMLButtonElement {
  const b = h("button", cls);
  b.type = "button";
  b.title = title;
  if (ic) b.append(icon(ic, ""));
  b.append(h("span", "table-where-word", label));
  return b;
}

export class WhereSection {
  readonly el = h("section", "table-where");
  private readonly list = h("ul", "table-where-list");
  private readonly empty = h("p", "table-where-empty", ws.none);
  private readonly tools = h("div", "table-where-tools");
  private root: string | null = null;

  constructor() {
    const head = h("h3", "table-where-head", ws.heading);
    head.id = `where-${Math.random().toString(36).slice(2, 8)}`;
    this.el.setAttribute("aria-labelledby", head.id);
    this.el.dataset["testid"] = "table-where";
    this.list.setAttribute("aria-label", ws.list);
    this.el.hidden = true;
    const all = button("ghost table-where-call-all", ws.callAll, ws.callAllTitle, "bell");
    all.addEventListener("click", () => void this.call(null));
    this.tools.append(all);
    this.el.append(head, this.empty, this.list, this.tools);
    onWhere(() => this.paint());
  }

  /** The panel drew: the section follows the table it is at. */
  sync(): void {
    this.root = at();
    this.paint();
  }

  private paint(): void {
    const root = this.root;
    // Only who runs the table's play: a player is never shown it.
    if (root === null || !runsAt(root)) {
      this.el.hidden = true;
      return;
    }
    const people = whereAt(root);
    this.el.hidden = people === null;
    if (people === null) return;
    this.empty.hidden = people.length > 0;
    this.tools.hidden = people.length === 0;
    this.list.replaceChildren(...people.map((p) => this.row(p)));
  }

  private row(p: TablePlace): HTMLLIElement {
    const li = h("li", "table-where-row");
    li.dataset["who"] = p.by_id;
    // The scene first; its board only when it is not the one played here.
    const where = placeWords(p, sceneName, ws.out, placeNow()?.board ?? null);
    const name = h("button", "ghost table-where-go");
    name.type = "button";
    name.append(icon("compass", ""), h("span", "table-where-name", p.name), h("span", "table-where-place", where));
    if (p.board === null) {
      name.disabled = true;
      name.setAttribute("aria-label", `${p.name}: ${where}`);
    } else {
      name.title = ws.go(p.name);
      name.setAttribute("aria-label", `${p.name}: ${where}. ${ws.go(p.name)}`);
      name.addEventListener("click", () => goPlace(p));
    }
    const call = button("ghost table-where-call", ws.call, ws.callTitle(p.name), "bell");
    call.setAttribute("aria-label", ws.callTitle(p.name));
    call.addEventListener("click", () => void this.call(p.by_id));
    li.append(name, call);
    return li;
  }

  /** Calls one player (`who`), or every player, to the scene this window
   *  is playing. */
  private async call(who: string | null): Promise<void> {
    const here = placeNow();
    if (!here || here.scene === null) {
      ui.status.textContent = ws.needScene;
      return;
    }
    const r = await summon(here.board, here.scene, who === null ? null : [who], null);
    ui.status.textContent = r ? `${ws.reached(r.reached)}${r.unseen.length > 0 ? ws.unseen(r.unseen) : ""}` : ws.failed;
  }
}
