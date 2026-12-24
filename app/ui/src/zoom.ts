// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The desktop window's zoom (ADR 0072, revised 2026-10-20): Cmd/Ctrl + - 0
// and Ctrl with the wheel (a trackpad's pinch comes as one) zoom the whole
// window by the webview's own zoom, 50 % to 200 %. Kept per device, on
// this machine's layer and never with the account's settings (it depends on
// the screen), and restored at start-up and in every new window. In a
// browser nothing here runs: the browser zooms, and Verso does not take
// its keys. The text size setting (settings.fontSize) is another thing and
// stays as it is.
//
// A phone's or a tablet's app has no zoom of the webview (Tauri's command
// is the desktop's alone, and the row of the settings did nothing there:
// the maintainer's iPad, 2026-12-23): the same row sets the size of the
// letters and the icons (screen/size.ts), 80 % to 140 %.

import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { host, loadCan } from "./can";
import { ui } from "./dom";
import { prettyKeys } from "./keyNames";
import { zoomSize } from "./screen/size";
import { pt, t } from "./strings";
import { clampZoom, parseZoom, ZOOM_MAX, ZOOM_MIN, selfZooming, stepZoom, wheelSteps, zoomPercent } from "./zoomCore";

const KEY = "verso.zoom";

const words = t === pt
  ? { status: (p: number) => `Zoom ${p} %`, zoomIn: "Aumentar zoom", zoomOut: "Diminuir zoom", zoomReset: "Zoom real (100%)",
      title: "Zoom da janela", desc: `Amplia a janela inteira (50 % a 200 %), neste computador. Atalhos: ${prettyKeys("Mod")} com + − 0, ou ${prettyKeys("Ctrl")} com a roda.`, resetBtn: "Redefinir (100%)",
      sizeTitle: "Tamanho da letra e dos ícones", sizeDesc: "Aumenta ou diminui o app inteiro, menos os mapas (80 % a 140 %), só neste aparelho.",
      fontDesc: "Tamanho do texto das notas (leitura e edição). O resto do app é em “Tamanho da letra e dos ícones”, abaixo." }
  : { status: (p: number) => `Zoom ${p} %`, zoomIn: "Zoom in", zoomOut: "Zoom out", zoomReset: "Actual size",
      title: "Window zoom", desc: `Scales the whole window (50 % to 200 %), on this computer. Keys: ${prettyKeys("Mod")} with + − 0, or ${prettyKeys("Ctrl")} with the wheel.`, resetBtn: "Reset (100%)",
      sizeTitle: "Size of letters and icons", sizeDesc: "Makes the whole app larger or smaller, but for the maps (80 % to 140 %), on this device only.",
      fontDesc: "Size of the notes' text (reading and editing). The rest of the app is under “Size of letters and icons”, below." };
export const zoomLabels = { in: words.zoomIn, out: words.zoomOut, reset: words.zoomReset };
/** The size of the letters stands in for the zoom (a phone's or tablet's app). */
const bySize = (): boolean => host() === "mobile";
/** How far the zoom goes, down and up, on this host. */
export const zoomEnds = (): { min: number; max: number } => (bySize() ? { min: 0.8, max: 1.4 } : { min: ZOOM_MIN, max: ZOOM_MAX });
export const zoomWords = { get title() { return bySize() ? words.sizeTitle : words.title; }, get desc() { return bySize() ? words.sizeDesc : words.desc; }, resetBtn: words.resetBtn, in: words.zoomIn, out: words.zoomOut, level: (p: number) => `${p} %` };

/** The line under the notes' text size: where the app's own size is set. A
 *  phone's or tablet's app has no window zoom to point to. */
export const fontSizeDesc = (): string => (bySize() ? words.fontDesc : t.fontSizeDesc);

const listeners = new Set<(z: number) => void>();
/** Told whenever the zoom changes (the settings row follows it). Returns the way off. */
export function onZoom(fn: (z: number) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let badge: HTMLElement | null = null;
let badgeTimer = 0;
/** A small level shown over the window for a moment ("Zoom 110 %"). Not a
 *  live region itself: the status line it is also written to is mirrored by
 *  the polite one (statusLive.ts), and two would say it twice. */
function showBadge(p: number): void {
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "zoom-badge";
    badge.className = "zoom-badge";
    badge.setAttribute("aria-hidden", "true");
    document.body.append(badge);
  }
  badge.textContent = words.status(p);
  badge.classList.add("on");
  clearTimeout(badgeTimer);
  badgeTimer = window.setTimeout(() => badge?.classList.remove("on"), 1400);
}

/** An app's host, or the harness playing it (`?zoom=host`). */
export function hasHostZoom(): boolean {
  return isTauri() || new URLSearchParams(location.search).get("zoom") === "host";
}

let current = 1;
try {
  current = parseZoom(localStorage.getItem(KEY));
} catch {
  // A storage that refuses: 100 % and nothing kept.
}

export function currentZoom(): number {
  return current;
}

/** The webview's own zoom, which scales what the host tells in pixels. */
export function webviewZoom(): number {
  return bySize() ? 1 : current;
}

async function apply(z: number): Promise<void> {
  if (bySize()) return zoomSize(z);
  try {
    await getCurrentWebview().setZoom(z);
  } catch (e) {
    console.error("zoom:", e);
  }
}

/** Zoom to `z` (clamped), keep it, say it. */
export function setZoom(z: number, say = true): void {
  if (!hasHostZoom()) return;
  const { min, max } = zoomEnds();
  const next = clampZoom(Math.min(max, Math.max(min, z)));
  const changed = next !== current;
  current = next;
  try {
    localStorage.setItem(KEY, String(next));
  } catch {
    // Not kept; it still applies to this window.
  }
  void apply(next);
  if (say && changed) {
    ui.status.textContent = words.status(zoomPercent(next));
    showBadge(zoomPercent(next));
  }
  if (changed) for (const fn of listeners) fn(next);
}

export const zoomIn = (): void => setZoom(stepZoom(current, 1));
export const zoomOut = (): void => setZoom(stepZoom(current, -1));
export const zoomReset = (): void => setZoom(1);

/** At start-up: the zoom kept for this device, and the wheel. */
export function initZoom(): void {
  if (!hasHostZoom()) return;
  // Which zoom it is waits for the host to say what it is.
  if (current !== 1) void loadCan().then(() => apply(current));
  let acc = 0;
  let last = 0;
  window.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey || e.defaultPrevented) return;
      // A view that zooms itself keeps the event.
      if (selfZooming(e.target)) return;
      e.preventDefault();
      // A pause between gestures starts the count again.
      if (e.timeStamp - last > 400) acc = 0;
      last = e.timeStamp;
      const r = wheelSteps(acc, e.deltaY);
      acc = r.acc;
      if (r.steps === 1) zoomIn();
      else if (r.steps === -1) zoomOut();
    },
    { passive: false },
  );
}
