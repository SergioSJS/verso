// What the table's canvas keeps in memory (the Atlas bug hunt of
// 2026-12-03): the scenes' maps held within a byte budget and let go with
// the last board, a map too large for the device decoded smaller (never
// whole) in its same place, a picture that failed tried again, the game
// master's fog composed once per scene (never once per frame of a drag), a
// player's served light settling however many pictures she needs, the
// cards' copies revoked, the fog's tiles dropped at sign-out, and the
// pictures kept on canvases dropped when the graphics process resets them.
// Run with a small fake page: pictures are blobs carrying their size.

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: {
    contents: [
      'export * as cache from "./src/board/pictureCache";',
      'export * as maps from "./src/board/sceneMaps";',
      'export * as loss from "./src/board/canvasLoss";',
      'export * as fog from "./src/board/fogDraw";',
      'export * as light from "./src/board/lightCache";',
      'export * as tokens from "./src/board/tokenDraw";',
      'export * as copies from "./src/board/pictureCopy";',
      'export * as tiles from "./src/board/fogTiles";',
      'export * as blobs from "./src/board/pictureBlob";',
      'export * as news from "./src/board/fileNews";',
      'export * as vision from "./src/board/visionDraw";',
    ].join("\n"),
    resolveDir: ".",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/boardMemory.test-bundle.mjs",
  logLevel: "error",
});

// --- A fake page -----------------------------------------------------------

const page = { canvases: [], urls: new Map(), revoked: new Set(), decodes: 0, bitmapCalls: [], bitmaps: [], files: new Map(), fetches: 0 };
let urlN = 0;

class HTMLCanvasElement {}
class ImageBitmap {
  close() {
    this.closed = true;
  }
}
globalThis.HTMLCanvasElement = HTMLCanvasElement;
globalThis.ImageBitmap = ImageBitmap;
globalThis.window = globalThis;

const context = (c) =>
  new Proxy(
    { canvas: c, calls: [] },
    {
      get: (t, k) => (k in t ? t[k] : (...a) => t.calls.push([k, ...a])),
      set: (t, k, v) => ((t[k] = v), true),
    },
  );
const fakeCanvas = () => {
  const c = Object.create(HTMLCanvasElement.prototype);
  Object.assign(c, { width: 0, height: 0, dataset: {}, listeners: new Map() });
  c.getContext = () => (c.ctx ??= context(c));
  c.addEventListener = (type, cb) => c.listeners.set(type, [...(c.listeners.get(type) ?? []), cb]);
  c.removeEventListener = (type, cb) => c.listeners.set(type, (c.listeners.get(type) ?? []).filter((x) => x !== cb));
  c.fire = (type) => (c.listeners.get(type) ?? []).forEach((cb) => cb());
  page.canvases.push(c);
  return c;
};
globalThis.document = { createElement: (n) => (n === "canvas" ? fakeCanvas() : {}), hidden: false };

URL.createObjectURL = (blob) => {
  const u = `blob:fake/${++urlN}`;
  page.urls.set(u, blob);
  return u;
};
URL.revokeObjectURL = (u) => page.revoked.add(u);

/** A picture file: a blob that says its size. */
const picture = (w, h, type = "image/jpeg") => Object.assign(new Blob(["x"], { type }), { w, h });
globalThis.fetch = async (src) => {
  page.fetches++;
  const b = page.files.get(src);
  return b ? { ok: true, blob: async () => b } : { ok: false, blob: async () => null };
};

class FakeImage {
  constructor() {
    this.naturalWidth = 0;
    this.naturalHeight = 0;
    this.complete = false;
    this.onload = null;
    this.onerror = null;
    this.loaded = null;
  }
  set src(u) {
    this._src = u;
    this.loaded = new Promise((ok, no) =>
      queueMicrotask(() => {
        const b = page.urls.get(u) ?? page.files.get(u);
        if (!b || page.revoked.has(u)) {
          this.onerror?.();
          return no(new Error("unread"));
        }
        this.naturalWidth = b.w;
        this.naturalHeight = b.h;
        this.complete = true;
        this.onload?.();
        ok();
      }),
    );
    this.loaded.catch(() => undefined);
  }
  get src() {
    return this._src;
  }
  removeAttribute(n) {
    if (n === "src") this._src = "";
  }
  async decode() {
    page.decodes++;
    await this.loaded;
  }
}
globalThis.Image = FakeImage;
globalThis.createImageBitmap = async (blob, opts) => {
  page.bitmapCalls.push(opts ?? null);
  const b = new ImageBitmap();
  b.width = opts?.resizeWidth ?? blob.w;
  b.height = opts?.resizeHeight ?? blob.h;
  page.bitmaps.push(b);
  return b;
};

const B = await import("./.bundles/boardMemory.test-bundle.mjs");
const flush = async (n = 30) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};
const MB = 1024 * 1024;

after(() => {
  B.blobs.dropPictureBlobs();
});

/** A clock the cache's waits run on, moved by hand. */
const fakeClock = () => {
  let t = 0;
  const timers = new Set();
  return {
    now: () => t,
    set: (run, ms) => {
      const h = { at: t + ms, run };
      timers.add(h);
      return h;
    },
    clear: (h) => timers.delete(h),
    advance(ms) {
      t += ms;
      for (const h of [...timers]) if (h.at <= t) (timers.delete(h), h.run());
    },
  };
};

// --- The cache ---------------------------------------------------------------

describe("the table's picture cache", () => {
  const make = (opts = {}) => {
    const freed = [];
    let fail = opts.fail ?? 0;
    const reads = [];
    const c = new B.cache.PictureCache({
      read: async (src) => {
        reads.push(src);
        if (fail > 0) {
          fail--;
          return null;
        }
        return { value: { src, n: reads.length }, bytes: opts.bytes ?? 100 * MB };
      },
      free: (v) => freed.push(v),
      budget: () => opts.budget ?? 250 * MB,
      clock: opts.clock,
    });
    return { c, freed, reads };
  };

  test("past the budget the maps no board drew go; the one drawn stays", async () => {
    const { c, freed } = make();
    const h = c.hold(() => undefined);
    for (let i = 0; i < 6; i++) {
      h.begin();
      c.get(`m${i}`, () => undefined, h);
      await flush(3);
      assert.ok(c.get(`m${i}`, () => undefined, h), `m${i} ready`);
    }
    assert.ok(c.bytes() <= 250 * MB, `${c.bytes() / MB} MB held`);
    assert.equal(freed.length, 4);
    assert.ok(c.get("m5", () => undefined, h), "the map drawn now is kept");
  });

  test("a map drawn now is never dropped, even over the budget", async () => {
    const { c } = make({ budget: 50 * MB });
    const h = c.hold(() => undefined);
    h.begin();
    c.get("a", () => undefined, h);
    c.get("b", () => undefined, h);
    await flush(3);
    assert.equal(c.bytes(), 200 * MB);
    assert.ok(c.get("a", () => undefined, h) && c.get("b", () => undefined, h));
  });

  test("everything is let go when the last board closes", async () => {
    const { c, freed } = make({ budget: 1e12 });
    const one = c.hold(() => undefined);
    const two = c.hold(() => undefined);
    for (const s of ["a", "b", "c"]) c.get(s, () => undefined, one);
    await flush(3);
    one.release();
    assert.equal(c.bytes(), 300 * MB, "the other board still holds them");
    two.release();
    assert.equal(c.bytes(), 0);
    assert.equal(c.size(), 0);
    assert.equal(freed.length, 3);
  });

  test("a read that failed is tried again after a wait, and the board told", async () => {
    const clock = fakeClock();
    const { c, reads } = make({ fail: 1, clock });
    const h = c.hold(() => undefined);
    let told = 0;
    assert.equal(c.get("m", () => told++, h), null);
    await flush(3);
    assert.equal(told, 1, "told it failed");
    assert.equal(c.get("m", () => told++, h), null);
    assert.equal(reads.length, 1, "not before its wait");
    clock.advance(B.cache.READ_WAITS[0]);
    assert.equal(told, 2, "told when the wait is over");
    c.get("m", () => told++, h);
    await flush(3);
    assert.equal(reads.length, 2);
    assert.ok(c.get("m", () => undefined, h), "read on the second try");
    h.release();
  });

  test("after its tries it gives up, and is tried again when the files are listed", async () => {
    const clock = fakeClock();
    const { c, reads } = make({ fail: 99, clock });
    let again = 0;
    const h = c.hold(() => again++);
    for (let i = 0; i <= B.cache.READ_WAITS.length; i++) {
      c.get("m", () => undefined, h);
      await flush(3);
      clock.advance(10_000);
    }
    assert.equal(reads.length, B.cache.READ_WAITS.length + 1);
    assert.ok(c.gaveUp("m"));
    c.get("m", () => undefined, h);
    await flush(3);
    assert.equal(reads.length, B.cache.READ_WAITS.length + 1, "no endless tries");
    c.retryGaveUp();
    assert.equal(again, 1, "the board drawn again");
    c.get("m", () => undefined, h);
    assert.equal(reads.length, B.cache.READ_WAITS.length + 2);
    h.release();
  });

  test("a changed file is read again, the picture before drawn meanwhile", async () => {
    const { c, freed } = make();
    const h = c.hold(() => undefined);
    c.get("m", () => undefined, h);
    await flush(3);
    const first = c.get("m", () => undefined, h);
    c.refresh("m");
    assert.equal(c.get("m", () => undefined, h), first, "the one before meanwhile");
    await flush(3);
    const second = c.get("m", () => undefined, h);
    assert.notEqual(second, first);
    assert.deepEqual(freed, [first]);
    h.release();
  });

  test("every board waiting on a picture is told when it comes", async () => {
    const { c } = make();
    const one = c.hold(() => undefined);
    const two = c.hold(() => undefined);
    let a = 0;
    let b = 0;
    c.get("m", () => a++, one);
    c.get("m", () => b++, two);
    await flush(3);
    assert.deepEqual([a, b], [1, 1]);
    one.release();
    two.release();
  });
});

// --- The scenes' maps (sceneMaps.ts, through its own reading) ----------------

describe("the scenes' maps", () => {
  const live = () => page.canvases.filter((c) => c.width > 0 && c.height > 0).reduce((n, c) => n + c.width * c.height * 4, 0);

  test("held within the budget, and all let go when the board closes", async () => {
    const h = B.maps.holdMaps(() => undefined, false);
    const urlsBefore = page.urls.size;
    for (let i = 0; i < 10; i++) {
      const src = `verso://m/${i}.jpg`;
      page.files.set(src, picture(4096, 4096));
      h.begin();
      B.maps.mapPicture(src, () => undefined, h);
      await flush();
      assert.ok(B.maps.mapPicture(src, () => undefined, h), `map ${i} read`);
    }
    const held = B.maps.mapBytes();
    // Measured: before this change every map stayed, 10 × 89.5 MB.
    assert.ok(held <= B.maps.DESKTOP_MAPS.bytes, `${(held / MB).toFixed(0)} MB held`);
    assert.ok(held >= 89 * MB);
    h.release();
    assert.equal(B.maps.mapBytes(), 0);
    assert.equal(live(), 0, "every half emptied");
    const made = [...page.urls.keys()].slice(urlsBefore);
    assert.ok(made.length >= 10 && made.every((u) => page.revoked.has(u)), "every address revoked");
  });

  test("a map larger than a phone decodes is decoded smaller, never whole, in its same place", async () => {
    const h = B.maps.holdMaps(() => undefined, true);
    const src = "verso://m/huge.jpg";
    page.files.set(src, picture(16000, 9000));
    const decodes = page.decodes;
    const calls = page.bitmapCalls.length;
    B.maps.mapPicture(src, () => undefined, h);
    await flush();
    const pic = B.maps.mapPicture(src, () => undefined, h);
    assert.ok(pic, "read");
    assert.equal(page.decodes, decodes, "the picture element never decoded");
    const asked = page.bitmapCalls.slice(calls);
    assert.equal(asked.length, 1);
    assert.ok(asked[0].resizeWidth * asked[0].resizeHeight <= B.maps.PHONE_MAPS.pixels, "decoded at the cap");
    assert.deepEqual([pic.w, pic.h], [16000, 9000], "placed by its own size");
    assert.ok(pic.sizes[0].w * pic.sizes[0].h <= B.maps.PHONE_MAPS.pixels);
    assert.ok(B.maps.mapBytes() <= 1.34 * B.maps.PHONE_MAPS.pixels * 4);
    // Drawn where the whole picture would be, at every zoom.
    const whole = { w: 16000, h: 9000, sizes: [{ w: 16000, h: 9000 }], levels: [{}] };
    const box = { x: 10, y: 20, width: 1600, height: 1000 };
    for (const zoom of [0.05, 0.3, 1, 4]) {
      const v = { scrollX: -5, scrollY: -7, zoom, width: 1200, height: 800 };
      const at = (p) => {
        const calls = [];
        B.maps.drawMap({ drawImage: (...a) => calls.push(a) }, p, box, v, 2);
        return calls[0]?.slice(5);
      };
      const [a, b] = [at(pic), at(whole)];
      for (let i = 0; i < 4; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-6, `zoom ${zoom}`);
    }
    h.release();
  });

  test("the decode size keeps the picture's proportions under the cap", () => {
    assert.deepEqual(B.maps.decodeSize(2048, 1536, 16e6), { w: 2048, h: 1536 });
    const s = B.maps.decodeSize(16000, 9000, 16e6);
    assert.ok(s.w * s.h <= 16e6 && Math.abs(s.w / s.h - 16000 / 9000) < 0.001);
  });

  test("a map that could not be read is tried again when its file changes", async () => {
    const h = B.maps.holdMaps(() => undefined, false);
    const src = "verso://m/late.png";
    B.maps.mapPicture(src, () => undefined, h);
    await flush();
    assert.equal(B.maps.mapPicture(src, () => undefined, h), null);
    page.files.set(src, picture(512, 512, "image/png"));
    B.blobs.forgetPictureBlob(src);
    B.maps.mapChanged(src);
    B.maps.mapPicture(src, () => undefined, h);
    await flush();
    assert.ok(B.maps.mapPicture(src, () => undefined, h), "read once it is there");
    h.release();
  });

  test("the canvases reset by the graphics process: the maps dropped, the board drawn again", async () => {
    let again = 0;
    const h = B.maps.holdMaps(() => again++, false);
    const src = "verso://m/lost.jpg";
    page.files.set(src, picture(1024, 1024));
    B.maps.mapPicture(src, () => undefined, h);
    await flush();
    assert.ok(B.maps.mapBytes() > 0);
    const table = fakeCanvas();
    let redrawn = 0;
    const stop = B.loss.watchCanvas(table, () => redrawn++);
    const gen = B.loss.lostGeneration();
    table.fire("contextrestored");
    assert.equal(redrawn, 1);
    assert.equal(B.loss.lostGeneration(), gen + 1);
    assert.equal(B.maps.mapBytes(), 0, "the blank halves dropped");
    assert.ok(again >= 1, "the board drawn again");
    stop();
    h.release();
  });
});

// --- One open board's maps, asked for as the table's layer asks ---------------
// (sceneLayer.tsx's paint: `begin` once a frame, then `mapFor` for every
// scene with a map; the review of 2026-12-06: every scene's map counted as
// drawn in every frame, so the budget never bit on an open board.)

describe("the maps of one open board, asked for frame by frame", () => {
  // Four scenes in a row, 4000 px maps: 85 MB each with their halves.
  const row = (tag) => [0, 1, 2, 3].map((i) => ({ src: `verso://m/${tag}${i}.jpg`, box: { x: i * 5000, y: 0, width: 4000, height: 4000 } }));
  const decodes = () => page.decodes + page.bitmapCalls.length;
  const frames = async (h, scenes, v, n = 8) => {
    for (let i = 0; i < n; i++) {
      h.begin();
      for (const s of scenes) B.maps.mapFor(s.src, s.box, v, () => undefined, h);
      await flush(4);
    }
  };
  /** A phone's view (390 × 844) at a quarter, its left edge at `x`. */
  const at = (x, zoom = 0.25) => ({ scrollX: -x, scrollY: 0, zoom, width: 390, height: 844 });
  const held = (s) => B.maps.mapBytes() > 0 && B.maps.mapFor(s.src, s.box, at(s.box.x), () => undefined, { begin() {}, release() {} }) !== null;

  test("on a phone, the maps out of view are let go past the budget; the one in view stays", async () => {
    const scenes = row("phone");
    for (const s of scenes) page.files.set(s.src, picture(4000, 4000));
    const h = B.maps.holdMaps(() => undefined, true);
    await frames(h, scenes, at(0));
    // Measured before this change: 4 × 85 MB = 340 MB held, every map "drawn".
    assert.ok(B.maps.mapBytes() <= B.maps.PHONE_MAPS.bytes, `${(B.maps.mapBytes() / MB).toFixed(0)} MB held on a phone`);
    assert.ok(held(scenes[0]), "the map in view kept");
    // Panned to the last scene: it is read, still within the budget.
    await frames(h, scenes, at(15000));
    assert.ok(held(scenes[3]), "the map panned to read");
    assert.ok(B.maps.mapBytes() <= B.maps.PHONE_MAPS.bytes);
    // Staying there reads nothing more (no let go, read again, let go).
    const d = decodes();
    await frames(h, scenes, at(15000), 12);
    assert.equal(decodes(), d, "no map read again while the view stays");
    h.release();
  });

  test("maps in view together are all kept over the budget, and never read again", async () => {
    const scenes = row("near");
    for (const s of scenes) page.files.set(s.src, picture(4000, 4000));
    const h = B.maps.holdMaps(() => undefined, true);
    // Zoomed out over three scenes (255 MB): none is let go for the budget.
    await frames(h, scenes, at(0, 0.03));
    const d = decodes();
    await frames(h, scenes, at(0, 0.03), 12);
    assert.equal(decodes(), d, "no map read twice");
    for (const s of scenes.slice(0, 3)) assert.ok(held(s), `${s.src} kept`);
    h.release();
  });

  test("under the budget nothing changes: every map read once, none read again on a pan", async () => {
    const scenes = row("desk");
    for (const s of scenes) page.files.set(s.src, picture(4000, 4000));
    const before = decodes();
    const h = B.maps.holdMaps(() => undefined, false);
    const v = (x) => ({ scrollX: -x, scrollY: 0, zoom: 0.5, width: 1440, height: 900 });
    await frames(h, scenes, v(0), 10);
    assert.equal(decodes() - before, 4, "the maps out of view read ahead too");
    for (const x of [5000, 10000, 15000, 0]) await frames(h, scenes, v(x), 3);
    assert.equal(decodes() - before, 4, "a pan reads nothing again");
    h.release();
  });

  test("the test that a box lies near the view is cheap: no allocation, a few comparisons", () => {
    const v = { scrollX: -1000, scrollY: -500, zoom: 0.5, width: 1440, height: 900 };
    assert.equal(B.maps.nearView({ x: 1000, y: 500, width: 10, height: 10 }, v), true, "in view");
    assert.equal(B.maps.nearView({ x: 1000 + 2880 + 100, y: 500, width: 10, height: 10 }, v), true, "within half a view of it");
    assert.equal(B.maps.nearView({ x: 1000 + 2880 + 1500, y: 500, width: 10, height: 10 }, v), false, "farther");
    assert.equal(B.maps.nearView({ x: 1000, y: 500 - 900 - 20, width: 10, height: 10 }, v), false, "above, farther");
  });
});

// --- The other pictures kept on canvases, after a reset (the review of 2026-12-06)

describe("the sight's pictures after the canvases were reset", () => {
  test("the players' sight drawn smooth is made again, not drawn blank until the view moves", () => {
    globalThis.Path2D ??= class {
      rect() {}
    };
    const paint = B.vision.shapesPainter();
    const table = fakeCanvas();
    table.width = 800;
    table.height = 600;
    const ctx = table.getContext("2d");
    const sets = [{ box: { x: 0, y: 0, width: 100, height: 100 }, regions: [] }];
    const v = { scrollX: 0, scrollY: 0, zoom: 1, width: 800, height: 600 };
    const made = () => page.canvases.filter((c) => c !== table && c.width === 800 && c.ctx?.calls.some((k) => k[0] === "clearRect")).reduce((n, c) => n + c.ctx.calls.filter((k) => k[0] === "clearRect").length, 0);
    paint(ctx, sets, v, 1);
    paint(ctx, sets, v, 1);
    const once = made();
    assert.equal(once, 1, "made once while nothing changes");
    B.loss.canvasesLost();
    paint(ctx, sets, v, 1);
    assert.equal(made(), 2, "made again after the reset");
  });

  test("a player's squares and the game master's token view and players' sight are made again", () => {
    // Hooks (useFog.tsx, useVision.tsx): each drops what it kept on a
    // canvas when the canvases are reset, so the next frame makes it anew.
    const fog = readFileSync(new URL("../src/board/useFog.tsx", import.meta.url), "utf8");
    assert.match(fog, /onCanvasesLost\(\(\) => \{[^}]*lastShown\.current\.clear\(\)[^}]*setDecoded\(new Map\(\)\)/, "useFog: the decoded squares and the last shown let go");
    assert.match(fog, /if \(gen !== lostGeneration\(\)\) return;/, "useFog: a decoding begun before the reset is not kept");
    const vision = readFileSync(new URL("../src/board/useVision.tsx", import.meta.url), "utf8");
    assert.match(vision, /onCanvasesLost\(\(\) => setTick\(/, "useVision: the token view and the players' sight asked for again");
  });
});

// --- The limits follow the device, not the window (the review of 2026-12-06) --

describe("the maps' and the art's limits", () => {
  const env = (coarse, nav = {}) => ({ matchMedia: (q) => ({ matches: q === "(pointer: coarse)" && coarse }), navigator: { userAgent: "x", maxTouchPoints: 0, ...nav } });

  test("are a phone's on a touch device or a small one, whatever the window's width", () => {
    assert.equal(B.cache.smallDevice(env(true)), true, "a phone or a tablet (an iPad wider than 760 px)");
    assert.equal(B.cache.smallDevice(env(false, { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 })), true, "an iPad with a trackpad says it is a Mac");
    assert.equal(B.cache.smallDevice(env(false, { deviceMemory: 4 })), true, "a browser that says it has 4 GB");
    assert.equal(B.cache.smallDevice(env(false, { deviceMemory: 8 })), false, "a computer");
    assert.equal(B.cache.smallDevice(env(false, { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" })), false, "a Mac");
    assert.equal(B.cache.smallDevice(env(false, { maxTouchPoints: 10 })), false, "a computer with a touch screen and a mouse");
    assert.equal(B.cache.smallDevice({}), false, "nothing to ask: a computer's");
  });

  test("a window crossing the phone's width keeps the board's maps and art", () => {
    // The hold is made once with the board (useTableMemory.ts): before, it
    // hung on the window's phone layout, and crossing 760 px let every map
    // and every token's art go and read them again.
    const src = readFileSync(new URL("../src/board/useTableMemory.ts", import.meta.url), "utf8");
    const hold = src.slice(src.indexOf("holdMaps("), src.indexOf("useEffect(() => () => releaseFogScratch()"));
    assert.match(hold, /\}, \[\]\);\s*$/, "the holders made once, for the board's life");
    assert.doesNotMatch(src.slice(src.indexOf("export function useTableMemory(")), /phone/, "nothing hangs on the window's layout");
  });
});

// --- The game master's fog (fogDraw.ts) --------------------------------------

describe("the game master's fog composed for the view", () => {
  const painted = { kind: "painted", base: "covered", ops: [] };
  const v = { scrollX: 0, scrollY: 0, zoom: 1, width: 1440, height: 900 };
  const gm = { mode: "players", vision: [] };

  test("a scene's frame dragged makes no canvas per frame, and one left is dropped", () => {
    const table = fakeCanvas();
    table.width = 2880;
    table.height = 1800;
    const ctx = table.getContext("2d");
    const before = page.canvases.length;
    for (let x = 0; x < 60; x++) B.fog.drawFogs(ctx, [{ id: "s1", box: { x, y: 0, width: 800, height: 600 }, painted, preview: null }], v, 2, gm);
    const made = page.canvases.length - before;
    // Measured: before this change, 62 canvases of 2880 × 1800 (1.2 GB).
    assert.ok(made <= 3, `${made} canvases made`);
    assert.equal(B.fog.fogKeptCount(table), 1);
    B.fog.drawFogs(ctx, [], v, 2, gm);
    assert.equal(B.fog.fogKeptCount(table), 0, "the scene gone: its fog let go");
    B.fog.releaseFogScratch();
  });

  test("composed again after the canvases were reset", () => {
    const table = fakeCanvas();
    table.width = 800;
    table.height = 600;
    const ctx = table.getContext("2d");
    const s = [{ id: "s1", box: { x: 0, y: 0, width: 400, height: 300 }, painted, preview: null }];
    const composed = () => page.canvases.reduce((n, c) => n + (c.ctx?.calls.filter((k) => k[0] === "fillRect").length ?? 0), 0);
    B.fog.drawFogs(ctx, s, v, 1, gm);
    const once = composed();
    B.fog.drawFogs(ctx, s, v, 1, gm);
    assert.equal(composed(), once, "copied while nothing changes");
    B.loss.canvasesLost();
    B.fog.drawFogs(ctx, s, v, 1, gm);
    assert.ok(composed() > once, "made again");
    B.fog.releaseFogScratch();
  });

  test("several scenes in view keep one composed canvas, whatever their number (review 2026-12-06)", () => {
    // Measured (a real raster canvas of 2880 × 1800, a pan): before, one
    // full-view canvas per scene, each composed again every frame — 1, 5
    // and 20 scenes 21, 115 and 510 ms a frame; after, one, 20 ms.
    const table = fakeCanvas();
    table.width = 2880;
    table.height = 1800;
    const ctx = table.getContext("2d");
    const five = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, box: { x: i * 280, y: 0, width: 260, height: 160 }, painted: { ...painted }, preview: null }));
    const before = page.canvases.length;
    for (let f = 0; f < 30; f++) B.fog.drawFogs(ctx, five, { ...v, scrollX: -f }, 2, gm);
    assert.equal(B.fog.fogKeptCount(table), 1, "one composed canvas for the five");
    const made = page.canvases.length - before;
    assert.ok(made <= 3, `${made} canvases made`);
    B.fog.drawFogs(ctx, [], v, 2, gm);
    assert.equal(B.fog.fogKeptCount(table), 0, "none drawn: let go");
    B.fog.releaseFogScratch();
  });
});

// --- A player's served light (lightCache.ts) ---------------------------------

describe("a player's served light pictures", () => {
  /** The light's canvas as useLightGlow.ts drives it: every decode done
   *  makes the scenes again, which ask for every key they need. */
  const run = (K, budget = 2000) => {
    const served = new B.light.Served(6);
    let decodes = 0;
    const queue = [];
    const keys = Array.from({ length: K }, (_, i) => `g|${i}`);
    const draw = () => {
      served.begin();
      for (const k of keys)
        served.get(
          k,
          () => {
            decodes++;
            return new Promise((r) => queue.push(() => r({ pic: k })));
          },
          draw,
        );
    };
    draw();
    return (async () => {
      while (queue.length && decodes < budget) {
        queue.shift()();
        await flush(2);
      }
      return { decodes, held: served.size };
    })();
  };

  test("settles whatever the number of pictures needed (7 and 8 decoded for ever before)", async () => {
    for (const K of [2, 6, 7, 8, 12]) {
      const { decodes } = await run(K);
      assert.equal(decodes, K, `${K} keys needed`);
    }
  });

  test("pictures no scene needs are dropped past the few kept", async () => {
    const served = new B.light.Served(6);
    for (let i = 0; i < 10; i++) {
      served.begin();
      served.get(`k${i}`, async () => ({ i }), () => undefined);
      await flush(2);
    }
    assert.ok(served.size <= 6);
  });
});

// --- The tokens' art (tokenDraw.ts) -----------------------------------------

describe("the tokens' art", () => {
  const ink = { paper: "#fff", ink2: "#333", ring: "#000", seal: "#a00", ink: "#000", font: "serif" };
  const v = { scrollX: 0, scrollY: 0, zoom: 1, width: 800, height: 600 };
  const box = { x: 10, y: 10, width: 70, height: 70 };
  const face = (picture) => ({ picture, initials: "AB", hidden: false, selected: false, name: null });
  const drewArt = (ctx) => ctx.calls.some((c) => c[0] === "drawImage");

  test("art that failed is read again when its file comes; every board told; let go at close", async () => {
    const src = (p) => `verso://t/${p}`;
    let a = 0;
    let b = 0;
    const one = B.tokens.holdTokenArt(() => undefined, false);
    const two = B.tokens.holdTokenArt(() => undefined, false);
    const c1 = fakeCanvas().getContext("2d");
    B.tokens.drawToken(c1, face("orc.png"), box, v, 1, ink, src, () => a++, one);
    await flush();
    assert.equal(drewArt(c1), false, "initials while it is missing");
    // Its file reaches the folder by sync.
    page.files.set(src("orc.png"), picture(200, 200, "image/png"));
    B.blobs.forgetPictureBlob(src("orc.png"));
    B.tokens.tokenArtChanged(src("orc.png"));
    const c2 = fakeCanvas().getContext("2d");
    B.tokens.drawToken(c2, face("orc.png"), box, v, 1, ink, src, () => a++, one);
    B.tokens.drawToken(c2, face("orc.png"), box, v, 1, ink, src, () => b++, two);
    await flush();
    assert.ok(a >= 1 && b >= 1, "both boards told");
    const c3 = fakeCanvas().getContext("2d");
    B.tokens.drawToken(c3, face("orc.png"), box, v, 1, ink, src, () => undefined, one);
    assert.ok(drewArt(c3), "drawn once read");
    const urls = [...page.urls.keys()];
    one.release();
    two.release();
    assert.ok(page.revoked.has(urls[urls.length - 1]), "let go with the last board");
  });

  test("art changed on disk is read again", async () => {
    const src = (p) => `verso://t/${p}`;
    const h = B.tokens.holdTokenArt(() => undefined, false);
    page.files.set(src("elf.png"), picture(100, 100, "image/png"));
    const c = fakeCanvas().getContext("2d");
    B.tokens.drawToken(c, face("elf.png"), box, v, 1, ink, src, () => undefined, h);
    await flush();
    const fetches = page.fetches;
    page.files.set(src("elf.png"), picture(300, 300, "image/png"));
    B.blobs.forgetPictureBlob(src("elf.png"));
    B.tokens.tokenArtChanged(src("elf.png"));
    await flush();
    assert.equal(page.fetches, fetches + 1, "its bytes read anew");
    h.release();
  });
});

// --- The cards' copies (pictureCopy.ts) -------------------------------------

describe("the cards' picture copies", () => {
  globalThis.location = { href: "verso://localhost/", origin: "verso://localhost" };
  class FakeWorker {
    constructor() {
      this.ls = [];
    }
    addEventListener(type, cb) {
      if (type === "message") this.ls.push(cb);
    }
    postMessage(d) {
      queueMicrotask(() => this.ls.forEach((cb) => cb({ data: { id: d.id, out: new Blob(["c"], { type: "image/jpeg" }), px: null } })));
    }
    terminate() {}
  }
  globalThis.Worker = FakeWorker;

  test("past the most kept, the oldest copies' addresses are revoked", async () => {
    const made = [];
    for (let i = 0; i < B.copies.COPIES_MOST + 10; i++) {
      const src = `verso://c/${i}.jpg`;
      page.files.set(src, picture(2000, 1500));
      made.push(await B.copies.pictureCopy(src));
    }
    assert.ok(made.every((u) => typeof u === "string"));
    assert.ok(B.copies.copyStats().urls <= B.copies.COPIES_MOST);
    assert.ok(made.slice(0, 10).every((u) => page.revoked.has(u)), "the oldest revoked");
    assert.ok(!page.revoked.has(made[made.length - 1]));
  });

  test("a changed picture gets a new copy", async () => {
    const src = "verso://c/changed.jpg";
    page.files.set(src, picture(2000, 1500));
    const first = await B.copies.pictureCopy(src);
    B.copies.forgetCopy(src);
    assert.ok(page.revoked.has(first));
    const second = await B.copies.pictureCopy(src);
    assert.notEqual(second, first);
  });
});

// --- The players' fog tiles (fogTiles.ts) ------------------------------------

test("the tiles decoded for drawing are dropped at sign-out", async () => {
  page.files.set("data:tile/1", picture(256, 256, "image/webp"));
  B.tiles.tileImg("data:tile/1", () => undefined);
  await flush(2);
  assert.equal(B.tiles.tileImgCount(), 1);
  B.tiles.dropFogTiles();
  assert.equal(B.tiles.tileImgCount(), 0);
});
