// A rule with `:has()` ends on something named: a class, an id, an attribute
// or an element's tag. The browser keeps ONE list of what any `:has()` may
// touch; a rule that ends on "anything" (`… + *`, `… > :not(:last-child)`)
// makes that list "every element under it", and then each press and each
// menu restyles the whole page. Two such rules cost a phone 1.4 s for a press
// on the tour's board (22 000 elements), measured on 2026-12-23; without them,
// 0.15 s.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const css = new URL("../css/", import.meta.url);

/** Parts of a selector outside any bracket. */
function split(text, at) {
  const out = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && at.test(c)) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  out.push(text.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Does the compound name what it is on? `:not(.a)` alone is still "anything"; a choice (`:is(.a, .b)`) names it when each of its parts does. */
function named(compound) {
  let own = "";
  let from = 0;
  for (const m of compound.matchAll(/:(is|where|not|has|nth-[a-z-]+)\(/g)) {
    if (m.index < from) continue; // inside the one before
    let end = m.index + m[0].length;
    for (let depth = 1; depth > 0 && end < compound.length; end++) depth += compound[end] === "(" ? 1 : compound[end] === ")" ? -1 : 0;
    const choice = m[1] === "is" || m[1] === "where";
    if (choice && split(compound.slice(m.index + m[0].length, end - 1), /,/).every((s) => named(split(s, /[\s>+~]/).at(-1)))) return true;
    own += compound.slice(from, m.index);
    from = end;
  }
  own += compound.slice(from);
  return /[.#[]/.test(own) || /^[a-z]/i.test(own);
}

function loose(text) {
  const out = [];
  for (const rule of text.replace(/\/\*[\s\S]*?\*\//g, " ").matchAll(/([^{}]+)\{/g))
    for (const one of split(rule[1].trim(), /,/)) if (one.includes(":has(") && !named(split(one, /[\s>+~]/).at(-1))) out.push(one.replace(/\s+/g, " "));
  return out;
}

test("the reading finds a rule that ends on anything, and lets the named ones be", () => {
  assert.deepEqual(loose(".a:has(> .b) .c + * { margin: 0; }"), [".a:has(> .b) .c + *"]);
  assert.deepEqual(loose("@media print { .a:has(.b) > .c > :not(:last-child) { x: y; } }"), [".a:has(.b) > .c > :not(:last-child)"]);
  assert.deepEqual(loose(".a :has(.b) { x: y; }"), [".a :has(.b)"]);
  assert.deepEqual(loose(".a:has(.b) :is(.c, :not(.d)) { x: y; }"), [".a:has(.b) :is(.c, :not(.d))"]);
  assert.deepEqual(loose(".a:has(.b), .a:has(> p) > ul, .a:has(.b) :is(.c, .d .e):not(:last-child), .a:has(i) [hidden], .c + * { x: y; }"), []);
});

test("no rule of the window with :has() ends on anything", () => {
  const found = [];
  let seen = 0;
  for (const name of readdirSync(css).filter((n) => n.endsWith(".css"))) {
    const text = readFileSync(new URL(name, css), "utf8");
    seen += text.split(":has(").length - 1;
    for (const one of loose(text)) found.push(`${name}: ${one}`);
  }
  assert.ok(seen > 100, `only ${seen} read`);
  assert.deepEqual(found, []);
});
