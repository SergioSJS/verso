// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The token maker's dialog (ADR 0121 item 19; step T4b): a picture of the
// folder (or one chosen or dropped from the computer), a round crop moved
// and zoomed inside a circle — by the keyboard (arrows, + and −), by the
// pointer, by the slider — and a ring around it (a width, a colour from the
// theme's tokens or one picked). The result is drawn as it will be written;
// "Make" writes a new picture beside the note (WebP, PNG where the browser
// cannot encode WebP) and sets the note's `token-image` to it, both by the
// window (`BoardHost.tokens.maker`), so the rights, the free name and the
// property edit's revision check are the window's. The source picture is
// only read. Made in the page: nothing goes to the server.

import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import {
  type Crop,
  type Ring,
  type Size,
  IMAGE_FILE,
  MAX_ZOOM,
  MIN_ZOOM,
  PAN_STEP,
  PAN_STEP_BIG,
  RING_DEFAULT,
  RING_MAX,
  RING_TOKENS,
  ZOOM_STEP,
  dragBy,
  drawToken,
  outputSize,
  panBy,
  startCrop,
  zoomBy,
  zoomTo,
} from "./tokenMaker";
import { type MakerStrings } from "./tokenMakerStrings";
import { type BoardHost } from "./types";

const PREVIEW = 256;

type Source = {
  image: HTMLImageElement;
  size: Size;
  label: string;
  revoke: string | null;
};

const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> => new Promise((ok) => canvas.toBlob(ok, type, quality));

/** A theme token as a `#rrggbb`: its computed colour (the token may be a
 *  `light-dark(oklch(…))` the canvas cannot read), read back from a pixel. */
function resolved(variable: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${variable})`;
  document.body.append(probe);
  const css = getComputedStyle(probe).color;
  probe.remove();
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "#888888";
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

/** Whether this browser encodes WebP (it answers a PNG when it cannot). */
async function canWebp(): Promise<boolean> {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  return (await blobOf(c, "image/webp"))?.type === "image/webp";
}

function load(blob: Blob, label: string): Promise<Source | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () =>
      ok({
        image,
        size: { w: image.naturalWidth || 1, h: image.naturalHeight || 1 },
        label,
        revoke: url,
      });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      ok(null);
    };
    image.src = url;
  });
}

export function TokenMaker({ ms, host, note, name, onClose, onDone }: { ms: MakerStrings; host: BoardHost; note: string; name: string; onClose: () => void; onDone: () => void }): JSX.Element {
  const maker = host.tokens?.maker;
  const [source, setSource] = useState<Source | null>(null);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, cx: 0, cy: 0 });
  const [ring, setRing] = useState<Ring>({
    width: RING_DEFAULT,
    color: "#000000",
  });
  const [colourId, setColourId] = useState<string>("seal");
  const [webp, setWebp] = useState(true);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const live = useRef(source);
  live.current = source;

  // The theme's tokens as colours, read once the dialog is open.
  const tokens = useMemo(() => RING_TOKENS.map((t) => ({ id: t.id, value: resolved(t.variable) })), []);
  const leave = useRef(onClose);
  leave.current = onClose;
  useEffect(() => {
    const first = tokens.find((t) => t.id === "seal");
    if (first) setRing((r) => ({ ...r, color: first.value }));
    void canWebp().then(setWebp);
    // Escape leaves wherever the focus is (a file chosen from the computer moves it).
    const esc = (e: KeyboardEvent): void => {
      if (e.key === "Escape") leave.current();
    };
    window.addEventListener("keydown", esc);
    box.current?.querySelector<HTMLElement>("button")?.focus();
    return () => {
      window.removeEventListener("keydown", esc);
      if (live.current?.revoke) URL.revokeObjectURL(live.current.revoke);
    };
  }, [tokens]);

  const use = (s: Source | null): void => {
    if (!s) {
      setSaid(ms.unreadable);
      return;
    }
    if (source?.revoke) URL.revokeObjectURL(source.revoke);
    setSource(s);
    setCrop(startCrop(s.size));
    setSaid("");
  };
  const fromFolder = async (): Promise<void> => {
    const got = await host.pickFile("", { pictures: true, title: ms.fromFolderAsk, near: note });
    if (!got) return;
    try {
      const r = await fetch(host.fileSrc(got));
      if (!r.ok) throw new Error("unreadable");
      use(await load(await r.blob(), got.split("/").pop() ?? got));
    } catch {
      use(null);
    }
  };
  const fromFile = async (f: File | undefined): Promise<void> => {
    if (f && (f.type.startsWith("image/") || IMAGE_FILE.test(f.name))) use(await load(f, f.name));
    else if (f) use(null);
  };

  // The preview: the token as it will be written.
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = c.height = PREVIEW;
    if (source) drawToken(ctx, source.image, source.size, crop, ring, PREVIEW);
    else ctx.clearRect(0, 0, PREVIEW, PREVIEW);
  }, [source, crop, ring]);

  // The wheel zooms; a listener of its own, since a wheel handler of the page's is passive.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const wheel = (e: WheelEvent): void => {
      const s = live.current;
      if (!s) return;
      e.preventDefault();
      setCrop((w) => zoomBy(w, s.size, e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP));
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, []);

  const key = (e: React.KeyboardEvent<HTMLCanvasElement>): void => {
    if (!source) return;
    const step = e.shiftKey ? PAN_STEP_BIG : PAN_STEP;
    const by: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = by[e.key];
    if (move) setCrop((w) => panBy(w, source.size, move[0], move[1]));
    else if (e.key === "+" || e.key === "=") setCrop((w) => zoomBy(w, source.size, ZOOM_STEP));
    else if (e.key === "-" || e.key === "_") setCrop((w) => zoomBy(w, source.size, 1 / ZOOM_STEP));
    else return;
    e.preventDefault();
  };

  const ext = webp ? "webp" : "png";
  const target = source && maker ? maker.name(note, ext) : "";
  const slash = target.lastIndexOf("/");
  const go = async (): Promise<void> => {
    if (!source || !maker || busy) return;
    if (!maker.allowed(note)) {
      setSaid(ms.refused);
      host.status(ms.refused);
      return;
    }
    setBusy(true);
    setSaid(ms.encoding);
    try {
      const out = document.createElement("canvas");
      const side = outputSize(crop, source.size);
      out.width = out.height = side;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      drawToken(ctx, source.image, source.size, crop, ring, side);
      const blob = (webp ? await blobOf(out, "image/webp", 0.92) : null) ?? (await blobOf(out, "image/png"));
      if (!blob) throw new Error("no picture");
      const made = await maker.make(note, new Uint8Array(await blob.arrayBuffer()), blob.type === "image/webp" ? "webp" : "png");
      if (made.status !== "ok") {
        const why = made.status === "refused" ? ms.refused : ms.failed;
        setSaid(why);
        host.status(why);
      } else if (!made.linked) {
        setSaid(ms.linkFailed(made.file));
        host.status(ms.linkFailed(made.file));
      } else {
        host.status(ms.done(made.file, name));
        onDone();
        return;
      }
    } catch {
      setSaid(ms.failed);
      host.status(ms.failed);
    }
    setBusy(false);
  };

  return (
    <div
      className="board-export board-token-dialog board-token-maker"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void fromFile(e.dataTransfer.files[0]);
      }}
    >
      <div className="board-export-box" role="dialog" aria-modal="true" aria-label={ms.title(name)} ref={box} data-testid="board-token-maker">
        <h2>{ms.title(name)}</h2>
        <fieldset className="board-scene-look">
          <legend>{ms.source}</legend>
          <div className="board-export-actions">
            <button type="button" onClick={() => void fromFolder()} data-testid="board-maker-folder">
              {ms.fromFolder}
            </button>
            <label className="board-maker-file">
              <input type="file" accept="image/*" onChange={(e) => void fromFile(e.target.files?.[0])} data-testid="board-maker-file" />
              <span>{ms.fromComputer}</span>
            </label>
          </div>
          <p className="board-token-hint" data-testid="board-maker-source">
            {source ? ms.sourceName(source.label) : `${ms.noSource} ${ms.dropHint}`}
          </p>
        </fieldset>
        <div className="board-maker-stage">
          <canvas
            ref={canvas}
            className="board-maker-preview"
            tabIndex={source ? 0 : -1}
            role="img"
            aria-label={ms.previewLabel}
            aria-describedby="maker-help"
            data-testid="board-maker-preview"
            data-zoom={crop.zoom.toFixed(3)}
            data-cx={Math.round(crop.cx)}
            data-cy={Math.round(crop.cy)}
            onKeyDown={key}
            onPointerDown={(e) => {
              if (!source) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId || !source) return;
              const width = e.currentTarget.getBoundingClientRect().width;
              const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
              drag.current = { id: d.id, x: e.clientX, y: e.clientY };
              setCrop((w) => dragBy(w, source.size, dx, dy, width));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          />
          <p id="maker-help" className="board-token-hint">
            {ms.previewHelp}
          </p>
        </div>
        <div className="board-maker-zoom">
          <label htmlFor="maker-zoom">{ms.zoom}</label>
          <button type="button" aria-label={ms.zoomOut} title={ms.zoomOut} disabled={!source} onClick={() => source && setCrop((w) => zoomBy(w, source.size, 1 / ZOOM_STEP))}>
            −
          </button>
          <input
            id="maker-zoom"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={crop.zoom}
            disabled={!source}
            onChange={(e) => source && setCrop((w) => zoomTo(w, source.size, Number(e.target.value)))}
            data-testid="board-maker-zoom"
          />
          <button type="button" aria-label={ms.zoomIn} title={ms.zoomIn} disabled={!source} onClick={() => source && setCrop((w) => zoomBy(w, source.size, ZOOM_STEP))}>
            +
          </button>
        </div>
        <fieldset className="board-scene-look">
          <legend>{ms.ringHeading}</legend>
          <div className="board-scene-field">
            <label htmlFor="maker-ring">{ms.ringWidth}</label>
            <input
              id="maker-ring"
              type="range"
              min={0}
              max={RING_MAX}
              step={1}
              value={ring.width}
              aria-valuetext={ring.width === 0 ? ms.ringNone : `${ring.width}%`}
              onChange={(e) => setRing((r) => ({ ...r, width: Number(e.target.value) }))}
              data-testid="board-maker-ring"
            />
          </div>
          <div className="board-scene-field" role="group" aria-label={ms.ringColour}>
            <span>{ms.ringColour}</span>
            <div className="board-export-actions">
              {tokens.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="board-maker-swatch"
                  style={{ background: t.value }}
                  aria-label={ms.tokenColour[t.id]}
                  title={ms.tokenColour[t.id]}
                  aria-pressed={colourId === t.id}
                  data-colour={t.id}
                  onClick={() => {
                    setColourId(t.id);
                    setRing((r) => ({ ...r, color: t.value }));
                  }}
                />
              ))}
              <input
                type="color"
                aria-label={ms.ringPick}
                title={ms.ringPick}
                value={/^#[0-9a-f]{6}$/i.test(ring.color) ? ring.color : "#888888"}
                onChange={(e) => {
                  setColourId("custom");
                  setRing((r) => ({ ...r, color: e.target.value }));
                }}
                data-testid="board-maker-colour"
              />
            </div>
          </div>
        </fieldset>
        <p className="board-token-hint" data-testid="board-maker-will">
          {source ? ms.willWrite(target.slice(slash + 1), slash > 0 ? target.slice(0, slash) : "") : ""} {ms.untouched} {webp ? ms.webpNote : ms.pngNote}
        </p>
        <p className="board-token-hint" role="status" aria-live="polite" data-testid="board-maker-said">
          {said}
        </p>
        <div className="board-export-actions board-token-dialog-actions is-foot">
          <span className="board-export-gap" />
          <button type="button" onClick={onClose}>
            {ms.cancel}
          </button>
          <button type="button" className="primary" disabled={!source || busy} onClick={() => void go()} data-testid="board-maker-make">
            {ms.make}
          </button>
        </div>
      </div>
    </div>
  );
}
