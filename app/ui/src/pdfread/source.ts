// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A PDF's bytes, a piece at a time: a book of 160 MB opened whole was all
// read, sent to the window and held before its first page showed. The first
// piece is asked with a `Range`; a small file comes whole in it, and of a
// larger one pdf.js asks for what each page needs. Where ranges are not
// answered, the file comes whole, as before.

import { PDFDataRangeTransport } from "pdfjs-dist";

/** The first piece, and the most asked at once. */
export const PIECE = 1024 * 1024;

/** The bytes a `206` answer holds and the file's length, from its
 *  `Content-Range`; null for one that does not say. */
export function rangeOf(header: string | null): { start: number; end: number; total: number } | null {
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header?.trim() ?? "");
  if (!m) return null;
  const [start, last, total] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return last >= start && last < total ? { start, end: last + 1, total } : null;
}

async function whole(url: string, signal: AbortSignal): Promise<Uint8Array> {
  // pdf.js only fetches http(s) itself; the bytes come through the core's
  // protocol here, then go in as data.
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
  return new Uint8Array(await res.arrayBuffer());
}

class Pieces extends PDFDataRangeTransport {
  constructor(
    private readonly url: string,
    private readonly total: number,
    first: Uint8Array,
    private readonly stop: AbortController,
    private readonly failed: (why: string) => void,
  ) {
    super(total, first);
  }
  override requestDataRange(begin: number, end: number): void {
    void this.take(begin, end).then(
      (bytes) => {
        if (!this.stop.signal.aborted) this.onDataRange(begin, bytes);
      },
      (e: unknown) => {
        if (!this.stop.signal.aborted) this.failed(e instanceof Error ? e.message : String(e));
      },
    );
  }
  /** An answer may hold fewer bytes than asked (the host's own limit). */
  private async take(begin: number, end: number): Promise<Uint8Array> {
    const out = new Uint8Array(end - begin);
    let at = begin;
    while (at < end) {
      const res = await fetch(this.url, { headers: { Range: `bytes=${at}-${end - 1}` }, signal: this.stop.signal });
      const got = res.status === 206 ? rangeOf(res.headers.get("Content-Range")) : null;
      // Another length is another file: written again while it was read.
      if (!got || got.start !== at || got.total !== this.total) throw new Error("changed");
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length === 0) throw new Error("empty");
      out.set(bytes.subarray(0, end - at), at - begin);
      at += bytes.length;
    }
    return out;
  }
  override abort(): void {
    this.stop.abort();
  }
}

export type Source = { data: Uint8Array } | { range: PDFDataRangeTransport; rangeChunkSize: number; disableAutoFetch: true; disableStream: true };

/** `failed`: a piece asked after the document opened did not come. */
export async function openSource(url: string, stop: AbortController, failed: (why: string) => void): Promise<Source> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Range: `bytes=0-${PIECE - 1}` }, signal: stop.signal });
  } catch (e) {
    if (stop.signal.aborted) throw e;
    // An engine that asks leave for the header, and a host that gives none.
    return { data: await whole(url, stop.signal) };
  }
  if (res.status !== 206) {
    // An empty file has no first byte to send.
    if (!res.ok && res.status !== 416) throw new Error(`${res.status} ${res.statusText}`.trim());
    return { data: res.ok ? new Uint8Array(await res.arrayBuffer()) : await whole(url, stop.signal) };
  }
  const got = rangeOf(res.headers.get("Content-Range"));
  const first = new Uint8Array(await res.arrayBuffer());
  if (!got || got.start !== 0 || first.length === 0) return { data: await whole(url, stop.signal) };
  if (first.length >= got.total) return { data: first };
  return { range: new Pieces(url, got.total, first, stop, failed), rangeChunkSize: PIECE / 4, disableAutoFetch: true, disableStream: true };
}
