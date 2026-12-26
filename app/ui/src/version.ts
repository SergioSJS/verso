// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** The version stamp the page loaded this script with (`main.js?v=…`,
 *  build-index.mjs): a file the window asks for by a fixed name carries
 *  it too, so a new version never gets the previous one's copy from the
 *  web view's cache (ADR 0056, decided 2026-10-07). Empty in a chunk or
 *  in the harness, where it changes nothing. */
const stamp = (() => {
  try {
    return new URL(import.meta.url).search;
  } catch {
    return "";
  }
})();

/** The window's own file `path` (a directory when it ends in `/`), from
 *  the root of the site that served the page, never relative to the page:
 *  the server answers the same window at `/v/<token>` and `/r/<token>`,
 *  where `excalidraw/index.css` named `/v/excalidraw/index.css` and was
 *  answered with the page itself (the real-server round of 2026-11-18). The
 *  desktop's page, the harness's and the server's are all at their site's
 *  root. Relative, as before, where there is no page (a test in Node). */
export function fromRoot(path: string): string {
  try {
    return new URL(path, new URL("/", document.baseURI)).href;
  } catch {
    return path;
  }
}

/** The window's own file `path` with the version stamp ([`fromRoot`]). */
export function asset(path: string): string {
  return fromRoot(`${path}${stamp}`);
}
