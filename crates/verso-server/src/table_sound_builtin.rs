// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Verso's own sounds (ADR 0124 item 11, the built-in pack the maintainer
//! approved on 2026-11-21; their authors and licence, all CC0:
//! `docs/reference/built-in-sounds.md`). A scene's sound or a source's names
//! one as `verso:sound/<id>` — no extension, so never a file of the folder
//! (`table_sound::track_path` wants an audio file's name). Each window
//! fetches it from its own files (`app/ui/sounds/`); the server keeps the
//! name only and lets through only the ids of this list, the window's own
//! (`app/ui/src/table/sound/builtinSounds.json`, mirrored by the test
//! below). Nothing of the folder is behind one, so nobody is veiled from it:
//! everyone at the table who is told the scene's sound hears it.

/// What a built-in sound's name starts with.
pub const PREFIX: &str = "verso:sound/";

/// The ids of Verso's own sounds: the ambiences, then the effects.
pub const IDS: [&str; 58] = [
    "fogueira",
    "chuva-leve",
    "chuva-forte",
    "floresta-dia",
    "floresta-noite",
    "masmorra",
    "goteira",
    "cripta",
    "zumbido-magico",
    "rio",
    "tempestade",
    "vento-1",
    "vento-2",
    "vento-3",
    "chuva-longa",
    "caverna",
    "cripta-2",
    "cripta-4",
    "mar",
    "taverna",
    "mercado",
    "mar-ondas",
    "porta-abre-1",
    "porta-abre-2",
    "porta-fecha-1",
    "porta-fecha-3",
    "rangido-1",
    "rangido-2",
    "trancada",
    "destrancar",
    "trancar",
    "pedra-1",
    "pedra-2",
    "pedra-3",
    "teleporte",
    "passo-1",
    "passo-2",
    "passo-3",
    "espadas-1",
    "espadas-2",
    "golpe",
    "sacar",
    "bola-fogo",
    "magia-fogo",
    "magia-1",
    "magia-2",
    "magia-3",
    "trovao",
    "rugido-1",
    "rugido-2",
    "moedas-1",
    "moedas-2",
    "bau",
    "vidro",
    "sino",
    "sino-torre",
    "corrente",
    "trinco",
];

/// Whether `path` names one of Verso's own sounds.
#[must_use]
pub fn is_builtin(path: &str) -> bool {
    path.strip_prefix(PREFIX)
        .is_some_and(|id| IDS.contains(&id))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_mirrors_the_windows() {
        let json = include_str!("../../../app/ui/src/table/sound/builtinSounds.json");
        let list: Vec<serde_json::Value> = serde_json::from_str(json).unwrap();
        let ids: Vec<&str> = list.iter().map(|s| s["id"].as_str().unwrap()).collect();
        assert_eq!(ids, IDS.to_vec());
    }

    #[test]
    fn only_a_name_of_the_list_is_one() {
        assert!(is_builtin("verso:sound/fogueira"));
        assert!(is_builtin("verso:sound/trinco"));
        for no in [
            "fogueira",
            "verso:sound/",
            "verso:sound/nada",
            "verso:sound/../web.html",
            "verso:sound/fogueira.mp3",
            "Sons/fogueira.mp3",
            "verso:sounds/fogueira",
        ] {
            assert!(!is_builtin(no), "{no}");
        }
    }
}
