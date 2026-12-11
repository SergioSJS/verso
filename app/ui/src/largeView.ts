// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A diagram or a picture of a note, over the whole window (the maintainer,
// 2026-12-10: a wide Mermaid diagram, squeezed into the text's width, had
// letters too small to read and nothing to enlarge it with). The same
// gestures as the data diagram (datagraph/view.ts): drag or scroll to move,
// Ctrl/⌘ with the wheel or a pinch to zoom at the pointer, + − 0 and the
// arrows. A diagram is drawn again at each size, never stretched, so its
// letters stay sharp.

import { asDialog, closed, opened } from "./dialogs/a11y";
import { h } from "./dom";
import { icon } from "./icons";
import { fitted, type Place, zoomedAt } from "./largeViewCore";
import { t } from "./strings";

/** The size a diagram or a picture has by itself, in pixels. */
function ownSize(el: SVGSVGElement | HTMLImageElement): { w: number; h: number } {
  const box = el.getBoundingClientRect();
  if (el instanceof HTMLImageElement) {
    if (el.naturalWidth > 0 && el.naturalHeight > 0) return { w: el.naturalWidth, h: el.naturalHeight };
  } else {
    const v = el.viewBox.baseVal;
    if (v && v.width > 0 && v.height > 0) return { w: v.width, h: v.height };
  }
  return { w: box.width || 300, h: box.height || 200 };
}

/** `el` shown large, over the window, in a copy; closed by Esc, its button
 *  or a click beside it, the focus back where it was. */
export function openLarge(el: SVGSVGElement | HTMLImageElement, label: string): void {
  const vector = !(el instanceof HTMLImageElement) || /\.svg(\?|$)/i.test(el.currentSrc);
  const size = ownSize(el);
  const copy = el.cloneNode(true) as SVGSVGElement | HTMLImageElement;
  copy.removeAttribute("style");
  copy.setAttribute("class", `${el.getAttribute("class") ?? ""} large-content`.trim());
  if (copy instanceof HTMLImageElement) copy.draggable = false;

  const shade = h("div", "large-view");
  const bar = h("div", "large-bar");
  const stage = h("div", "large-stage");
  // Takes the focus as the view opens and at a press on it, so the keys
  // reach the view (WebKit leaves them on the page otherwise); the keys work
  // from the buttons too, so it is no stop of Tab.
  stage.tabIndex = -1;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", label);
  const level = h("span", "large-level");
  level.setAttribute("role", "status");
  const act = (mark: string, name: string, run: () => void): HTMLButtonElement => {
    const b = h("button", "large-act");
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    b.append(icon(mark));
    b.addEventListener("click", run);
    return b;
  };

  let at: Place = { zoom: 1, x: 0, y: 0 };
  const draw = (): void => {
    copy.style.width = `${size.w * at.zoom}px`;
    copy.style.height = `${size.h * at.zoom}px`;
    copy.style.transform = `translate(${at.x}px, ${at.y}px)`;
    level.textContent = `${Math.round(at.zoom * 100)} %`;
  };
  const room = (): { w: number; h: number } => ({ w: stage.clientWidth, h: stage.clientHeight });
  const zoom = (next: number, x = stage.clientWidth / 2, y = stage.clientHeight / 2): void => {
    at = zoomedAt(at, next, x, y, size, room());
    draw();
  };
  const move = (dx: number, dy: number): void => {
    at = zoomedAt({ ...at, x: at.x + dx, y: at.y + dy }, at.zoom, 0, 0, size, room());
    draw();
  };
  const fit = (): void => {
    at = fitted(size, room(), vector);
    draw();
  };
  const close = (): void => {
    if (!shade.isConnected) return;
    removeEventListener("resize", fit);
    closed(shade);
    shade.remove();
  };

  bar.append(
    act("zoomOut", t.zoomOut, () => zoom(at.zoom / 1.25)),
    level,
    act("zoomIn", t.zoomIn, () => zoom(at.zoom * 1.25)),
    act("maximize", t.largeFit, fit),
    act("close", t.largeClose, close),
  );
  stage.append(copy);
  shade.append(stage, bar);
  asDialog(shade, label, close);

  shade.addEventListener("keydown", (e) => {
    const step = 60;
    const keys: Record<string, () => void> = {
      "+": () => zoom(at.zoom * 1.25),
      "=": () => zoom(at.zoom * 1.25),
      "-": () => zoom(at.zoom / 1.25),
      "0": fit,
      ArrowLeft: () => move(step, 0),
      ArrowRight: () => move(-step, 0),
      ArrowUp: () => move(0, step),
      ArrowDown: () => move(0, -step),
    };
    const run = keys[e.key];
    if (!run) return;
    // ⌘ + − 0 too: here they size what is shown, not the window.
    e.preventDefault();
    e.stopPropagation();
    run();
  });
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(at.zoom * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else if (e.shiftKey && e.deltaX === 0) move(-e.deltaY, 0);
      else move(-e.deltaX, -e.deltaY);
    },
    { passive: false },
  );
  // A trackpad's pinch in WebKit is a gesture; a finger's is the pointers' below.
  let pinchFrom = 1;
  stage.addEventListener("gesturestart", (e) => {
    e.preventDefault();
    pinchFrom = at.zoom;
  });
  stage.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (fingers.size > 1) return;
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    const r = stage.getBoundingClientRect();
    zoom(pinchFrom * g.scale, g.clientX - r.left, g.clientY - r.top);
  });

  // One pointer moves it, two fingers zoom it about their middle.
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = false;
  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (fingers.size === 0) moved = false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (Math.hypot(now.x - was.x, now.y - was.y) < 3 && !moved) return;
    moved = true;
    fingers.set(e.pointerId, now);
    if (!other) return move(now.x - was.x, now.y - was.y);
    const before = Math.hypot(was.x - other.x, was.y - other.y);
    const r = stage.getBoundingClientRect();
    move((now.x - was.x) / 2, (now.y - was.y) / 2);
    if (before > 0) zoom((at.zoom * Math.hypot(now.x - other.x, now.y - other.y)) / before, (now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top);
  });
  const lift = (e: PointerEvent): void => void fingers.delete(e.pointerId);
  stage.addEventListener("pointerup", lift);
  stage.addEventListener("pointercancel", lift);
  stage.addEventListener("click", (e) => {
    if (moved) return;
    const r = copy.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });

  document.body.append(shade);
  opened(shade);
  fit();
  stage.focus({ preventScroll: true });
  addEventListener("resize", fit);
}

/** The button that shows a diagram or a picture large; `what` is asked at
 *  the click, as a diagram is drawn after its button. */
export function largeButton(what: () => SVGSVGElement | HTMLImageElement | null, label: () => string): HTMLButtonElement {
  const b = h("button", "large-btn");
  b.type = "button";
  b.title = t.enlarge;
  b.setAttribute("aria-label", t.enlarge);
  b.append(icon("zoomIn"));
  // In the editor, a press on a widget moves the caret: not on this button.
  b.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  b.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const el = what();
    // WebKit gives a clicked button no focus: given here, so that closing
    // comes back to it.
    b.focus({ preventScroll: true });
    if (el) openLarge(el, label() || t.enlarge);
  });
  return b;
}

/** A diagram's button, and in the reading view a click on the diagram too.
 *  Named by the diagram's own title (`accTitle`), when it has one. */
export function largeDiagram(mount: HTMLElement, click: boolean): HTMLButtonElement {
  const svg = (): SVGSVGElement | null => mount.querySelector("svg");
  const label = (): string => svg()?.querySelector(":scope > title")?.textContent?.trim() ?? "";
  const b = largeButton(svg, label);
  if (click) {
    mount.classList.add("large-click");
    mount.addEventListener("click", (e) => {
      // Words being selected, or a link of the diagram, stay what they are.
      if (!svg() || (e.target as Element).closest("a") || !(getSelection()?.isCollapsed ?? true)) return;
      b.click();
    });
  }
  return b;
}

