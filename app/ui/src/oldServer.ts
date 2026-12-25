// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A server of a release before this app's (ADR 0073 item 2: apps update
// themselves, self-hosted servers do not): the app answers for it, in
// English, with the server's release in the message (`compat.rs`). Two
// answers: a command it does not know yet, and a scene it would serve whole
// to its players, which is not sent (2026-12-24). Pure: the words are the
// caller's.

/** What an older server's refusal was of, and the release it runs. */
export type OldServer = { of: "command" | "scene"; version: string };

export function oldServerOf(message: string): OldServer | null {
  const said = /^the server runs Verso (\S+), which (does not do this yet|would show its players what a scene hides): update the server$/.exec(message);
  if (!said) return null;
  return { of: said[2] === "does not do this yet" ? "command" : "scene", version: said[1]! };
}
