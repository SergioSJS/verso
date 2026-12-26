// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene's video map served a player by the scene's own address (ADR
//! 0121 item 9, "As built (a video map)"; the real-app test of 2026-11-21,
//! B1 and I1). `[PROPOSED]` *chosen in the code*: the video's path never
//! reaches a player — not in the board she is served (`Fogs::videos`), not
//! in her listings, her device's sync or the file route
//! (`campaign_videos`) — so where its scene hides nothing from her, her
//! window is told by `table_fog_map` a path of its own,
//! `.verso-scene/<token>`, read as any file of the folder is read (`/f/` in
//! a browser; on the desktop `verso://`, which asks the server's `/f/`).
//!
//! The token names (account, folder, table, board, scene) and nothing of
//! the video; one per account and scene for the server's life, so the
//! address stays the same while she plays. **Every request is judged
//! again** as `table_fog_map` judges the scene now
//! (`table_fog_tiles::scene_video`): the account the token was made for,
//! signed in on the window that asked for it, a board of the table she
//! sees, the scene's map a video, nothing of the scene hidden from her (no
//! fog that covers a square, no vision, no players' picture). Anything
//! else is answered "not found", as a file that does not exist; the video
//! is then sent as the file route sends a file, a piece at a time, with a
//! single `Range`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::response::Response;

use crate::auth::Who;
use crate::http::{ApiError, ApiResult, Ctx};
use crate::table_play::At;

/// The path a scene's video is read at, before its token. A path of the
/// folder may not begin with a dot (`At::full`), and the file route reads
/// no file under this one: it is this module's.
pub const PREFIX: &str = ".verso-scene/";

/// What a token stands for.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct Scene {
    account: String,
    folder: String,
    table: String,
    board: String,
    scene: String,
}

#[derive(Default)]
struct Tokens {
    by_scene: HashMap<Scene, String>,
    /// What each token stands for, the window that asked last, and when it
    /// was last made, asked for or played (a count): the oldest goes first.
    by_token: HashMap<String, (Scene, String, u64)>,
    made: u64,
}

impl Tokens {
    /// Keep `token` for `key`, asked from the window `client`; past
    /// [`MOST`], the oldest goes first.
    fn put(&mut self, key: Scene, token: &str, client: &str) {
        while self.by_token.len() >= MOST {
            let Some(oldest) = self
                .by_token
                .iter()
                .min_by_key(|(_, (_, _, made))| *made)
                .map(|(token, _)| token.clone())
            else {
                break;
            };
            if let Some((scene, _, _)) = self.by_token.remove(&oldest) {
                self.by_scene.remove(&scene);
            }
        }
        self.made += 1;
        self.by_scene.insert(key.clone(), token.to_owned());
        self.by_token
            .insert(token.to_owned(), (key, client.to_owned(), self.made));
    }
}

static TOKENS: Mutex<Option<Tokens>> = Mutex::new(None);
/// The most scenes kept; past it the one longest unused is forgotten, one at a time
/// (Fable 2026-11-22 server M6: never every video being played at once).
/// Its window, if it still plays it, asks `table_fog_map` again and is
/// given a new address.
const MOST: usize = 4096;

/// The address of the scene's video for the asker of `table_fog_map` at
/// `place`, from its window `client`: `.verso-scene/<token>`. Empty when
/// no token could be made (no randomness): the window draws no video.
pub(crate) fn address(place: &At, client: &str, (board, scene): (&str, &str)) -> String {
    let key = Scene {
        account: place.account.clone(),
        folder: place.folder.clone(),
        table: place.table_name(),
        board: board.to_owned(),
        scene: scene.to_owned(),
    };
    let mut kept = verso_service::lock(&TOKENS);
    let t = kept.get_or_insert_with(Tokens::default);
    if let Some(token) = t.by_scene.get(&key).cloned() {
        // The window that asked last is the one judged; asked again, it
        // is the newest.
        t.made += 1;
        let made = t.made;
        if let Some(e) = t.by_token.get_mut(&token) {
            e.1 = client.to_owned();
            e.2 = made;
        }
        return format!("{PREFIX}{token}");
    }
    let Ok(token) = crate::crypto::token() else {
        return String::new();
    };
    t.put(key, &token, client);
    format!("{PREFIX}{token}")
}

/// What `token` stands for, and the window it was last asked from; a
/// token played is the newest (the oldest goes first past [`MOST`]).
fn of(token: &str) -> Option<(Scene, String)> {
    let mut kept = verso_service::lock(&TOKENS);
    let t = kept.as_mut()?;
    t.made += 1;
    let made = t.made;
    let e = t.by_token.get_mut(token)?;
    e.2 = made;
    Some((e.0.clone(), e.1.clone()))
}

/// The video at the scene's address, judged now (see the module's words);
/// "not found" for anything refused, as a file that does not exist.
pub(crate) async fn serve(ctx: &Ctx, who: &Who, folder: &str, token: &str) -> ApiResult<Response> {
    let (scene, client) = of(token).ok_or_else(ApiError::not_found)?;
    if scene.account != who.account.id {
        return Err(ApiError::not_found());
    }
    let found = match crate::shares::opening(&ctx.server, who, folder)? {
        crate::shares::Opening::Folder(found, _) | crate::shares::Opening::Share(found, _, _) => {
            found
        }
    };
    if found.id != scene.folder {
        return Err(ApiError::not_found());
    }
    let (s, w) = (Arc::clone(&ctx.server), who.clone());
    let video = tokio::task::spawn_blocking(move || judged(&s, &w, &client, &scene))
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(ApiError::not_found)?;
    crate::files::send(&ctx.server, &ctx.headers, found, video, true).await
}

/// The scene's video when the window `client` of `who` is served it now.
fn judged(server: &crate::state::Server, who: &Who, client: &str, scene: &Scene) -> Option<String> {
    let named = (!scene.table.is_empty()).then_some(scene.table.as_str());
    let place = crate::table_play::at(server, who, client, named).ok()?;
    if place.folder != scene.folder || place.account != scene.account {
        return None;
    }
    crate::table_fog_tiles::scene_video(server, &place, (&scene.board, &scene.scene)).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene(n: usize) -> Scene {
        Scene {
            account: "a".into(),
            folder: "zqm6".into(),
            table: String::new(),
            board: "B.canvas".into(),
            scene: format!("s{n}"),
        }
    }

    /// Fable 2026-11-22 server M6: past the most kept, the oldest token
    /// goes, never every video being played at once.
    #[test]
    fn past_the_most_kept_only_the_oldest_scene_is_forgotten() {
        let mut t = Tokens::default();
        for n in 0..=MOST {
            t.put(scene(n), &format!("t{n}"), "w");
        }
        assert_eq!((t.by_token.len(), t.by_scene.len()), (MOST, MOST));
        assert!(!t.by_token.contains_key("t0"), "the oldest stayed");
        assert!(!t.by_scene.contains_key(&scene(0)));
        assert!(t.by_token.contains_key("t1") && t.by_token.contains_key(&format!("t{MOST}")));
    }
}
