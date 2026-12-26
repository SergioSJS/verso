// PDFs made here for the reader's tests: pages of text with a table of
// contents, printed page numbers, links inside and out, and one locked by a
// password. Written by hand, byte by byte, so that nothing of anyone's is in
// the repository.

import { createHash } from "node:crypto";

const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");
const md5 = (...parts) => createHash("md5").update(Buffer.concat(parts)).digest();

function rc4(key, data) {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.alloc(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

/** The lines of page `n` (from 1), before its title. */
export const linesOf = (n) => Array.from({ length: 24 }, (_, i) => `Page ${n} line ${i + 1}: the quick brown fox reads a long book by the river.`);

/**
 * `pages`: how many. `labels`: the first two numbered i, ii, then from 1.
 * `outline`: a chapter every four pages, each with a section. `links`: on
 * page 1, one to page 9 and one to the web. `words`: `{ page: text }`, an
 * extra line. `bulk`: bytes of an object nothing reads, to make it long.
 * `password`: locked with it (no strings then: only the pages).
 */
export function makePdf({ pages = 14, labels = false, outline = false, links = false, words = {}, bulk = 0, password = null } = {}) {
  const objects = [];
  const add = (body) => objects.push(body);
  const stream = (data) => ({ stream: Buffer.from(data, "latin1") });
  const first = 4;
  const pageAt = (n) => first + (n - 1) * 2;
  const after = first + pages * 2;
  const extra = [];
  const reserve = (body) => {
    extra.push(body);
    return after + extra.length - 1;
  };
  let annots = "";
  if (links) {
    const inside = reserve(`<< /Type /Annot /Subtype /Link /Rect [72 640 260 656] /Border [0 0 0] /Dest [${pageAt(9)} 0 R /XYZ 0 500 null] >>`);
    const web = reserve("<< /Type /Annot /Subtype /Link /Rect [72 615 260 631] /Border [0 0 0] /A << /S /URI /URI (https://example.com/book) >> >>");
    annots = ` /Annots [${inside} 0 R ${web} 0 R]`;
  }
  let root = "";
  if (outline) {
    const chapters = [];
    for (let n = 1; n <= pages; n += 4) chapters.push(n);
    const top = after + extra.length;
    const at = (i) => top + 1 + i * 2;
    reserve(`<< /Type /Outlines /First ${at(0)} 0 R /Last ${at(chapters.length - 1)} 0 R /Count ${chapters.length} >>`);
    chapters.forEach((n, i) => {
      const next = i + 1 < chapters.length ? ` /Next ${at(i + 1)} 0 R` : "";
      const prev = i > 0 ? ` /Prev ${at(i - 1)} 0 R` : "";
      reserve(`<< /Title (Chapter ${i + 1}) /Parent ${top} 0 R /Dest [${pageAt(n)} 0 R /XYZ 0 792 null] /First ${at(i) + 1} 0 R /Last ${at(i) + 1} 0 R /Count -1${prev}${next} >>`);
      reserve(`<< /Title (Section ${i + 1}.1) /Parent ${at(i)} 0 R /Dest [${pageAt(Math.min(pages, n + 1))} 0 R /XYZ 0 792 null] >>`);
    });
    root += ` /Outlines ${top} 0 R`;
  }
  if (labels) root += " /PageLabels << /Nums [0 << /S /r >> 2 << /S /D >>] >>";

  add(`<< /Type /Catalog /Pages 2 0 R${root} >>`);
  add(`<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${pageAt(i + 1)} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  for (let n = 1; n <= pages; n++) {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageAt(n) + 1} 0 R${n === 1 ? annots : ""} >>`);
    const line = (size, y, text) => `BT /F1 ${size} Tf 72 ${y} Td (${text}) Tj ET\n`;
    let text = line(24, 720, `Title of page ${n}`);
    if (n === 1 && links) text += line(12, 644, "Go to page nine") + line(12, 619, "The book on the web");
    if (words[n]) text += line(12, 680, words[n]);
    linesOf(n).forEach((l, i) => (text += line(11, 580 - i * 20, l)));
    add(stream(text));
  }
  for (const e of extra) add(e);
  if (bulk > 0) add(stream(Buffer.alloc(bulk, 0x20).toString("latin1")));

  let lock = "";
  let key = null;
  if (password !== null) {
    const pass = Buffer.concat([Buffer.from(password, "latin1"), PAD]).subarray(0, 32);
    const id = Buffer.from("00112233445566778899aabbccddeeff", "hex");
    const p = Buffer.alloc(4);
    p.writeInt32LE(-4);
    const owner = rc4(md5(pass).subarray(0, 5), pass);
    key = md5(pass, owner, p, id).subarray(0, 5);
    const user = rc4(key, PAD);
    const at = objects.length + 1;
    add(`<< /Filter /Standard /V 1 /R 2 /Length 40 /P -4 /O <${owner.toString("hex")}> /U <${user.toString("hex")}> >>`);
    lock = ` /Encrypt ${at} 0 R /ID [<${id.toString("hex")}> <${id.toString("hex")}>]`;
  }
  const sealed = (n, data) => {
    if (!key) return data;
    const which = Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, 0, 0]);
    return rc4(md5(key, which).subarray(0, 10), data);
  };

  const parts = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let length = parts[0].length;
  const offsets = [];
  const push = (b) => {
    const bytes = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    parts.push(bytes);
    length += bytes.length;
  };
  objects.forEach((o, i) => {
    offsets.push(length);
    push(`${i + 1} 0 obj\n`);
    if (typeof o === "string") push(`${o}\nendobj\n`);
    else {
      push(`<< /Length ${o.stream.length} >>\nstream\n`);
      push(sealed(i + 1, o.stream));
      push("\nendstream\nendobj\n");
    }
  });
  const xref = length;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const o of offsets) push(`${String(o).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${lock} >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}

/** Put a file of bytes in the harness's folder, and tell the window. */
export async function putFile(app, path, bytes) {
  await app.page.evaluate(
    ([p, b64]) => window.__harness.writeBytesOutside(p, b64),
    [path, bytes.toString("base64")],
  );
  await app.folderChanged([path], true);
}
