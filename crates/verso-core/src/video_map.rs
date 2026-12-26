// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene's map that is a video (ADR 0121 item 9, "As built (a video
//! map)"). A video cannot be masked a tile at a time, so while its scene
//! hides anything from a player (painted fog that covers a square, or
//! vision on) she is served neither the video nor its path: her window is
//! served the scene's **poster** — one still frame of it, a picture file
//! beside the video, cut by the game master's window — as the masked tiles
//! of any picture map. Where nothing is hidden the video is served as any
//! card's file. The rule is the server's; this module only names the files.

/// The extensions of the video files a map may be: what the web views play
/// (MP4 with H.264 on every platform, WebM where the view has VP8/VP9).
pub const VIDEO_EXTENSIONS: [&str; 4] = ["mp4", "m4v", "webm", "mov"];

/// What a video's poster is named after: the video's whole name and this
/// (`Mapas/caverna.mp4` → `Mapas/caverna.mp4.poster.jpg`), so that two
/// videos of one stem (`caverna.mp4`, `caverna.webm`) never share one
/// (Fable 2026-11-21 board-ui M12). A poster made before, named after the
/// stem (`Mapas/caverna.poster.jpg`, [`old_poster_of`]), is still read
/// when the new one is not there, and withheld with it; no file is ever
/// renamed on disk. `[PROPOSED]` *chosen in the code*: JPEG, which every
/// web view encodes.
pub const POSTER_SUFFIX: &str = ".poster.jpg";

/// The extension of `path`, lowercased; none for a name with no dot.
fn extension(path: &str) -> Option<String> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let dot = name.rfind('.')?;
    (dot > 0).then(|| name[dot + 1..].to_ascii_lowercase())
}

/// Whether `path` names a video file a map may be.
#[must_use]
pub fn is_video(path: &str) -> bool {
    extension(path).is_some_and(|e| VIDEO_EXTENSIONS.contains(&e.as_str()))
}

/// The poster of the video at `video`: beside it, its whole name and
/// [`POSTER_SUFFIX`].
#[must_use]
pub fn poster_of(video: &str) -> String {
    format!("{video}{POSTER_SUFFIX}")
}

/// The name a poster was made with before (its video's stem and
/// [`POSTER_SUFFIX`]): read when [`poster_of`]'s is not there.
#[must_use]
pub fn old_poster_of(video: &str) -> String {
    let (dir, name) = match video.rfind('/') {
        Some(i) => (&video[..=i], &video[i + 1..]),
        None => ("", video),
    };
    let stem = match name.rfind('.') {
        Some(dot) if dot > 0 => &name[..dot],
        _ => name,
    };
    format!("{dir}{stem}{POSTER_SUFFIX}")
}

/// Both names a video's poster may have (withheld together).
#[must_use]
pub fn posters_of(video: &str) -> [String; 2] {
    [poster_of(video), old_poster_of(video)]
}

/// Whether `path` may be a video map or its poster: the only paths the
/// server's video rule reads the boards for (every other path costs
/// nothing).
#[must_use]
pub fn may_be_withheld(path: &str) -> bool {
    is_video(path) || path.to_ascii_lowercase().ends_with(POSTER_SUFFIX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn videos_and_their_posters_are_named() {
        for v in ["a.mp4", "Mapas/Caverna.WEBM", "x/y.m4v", "z.mov"] {
            assert!(is_video(v), "{v}");
            assert!(may_be_withheld(v), "{v}");
        }
        for p in ["a.png", "mp4", ".mp4", "Mapas/mp4/x.md", "a.mp4.png"] {
            assert!(!is_video(p), "{p}");
        }
        // Two videos of one stem, two posters (board-ui M12).
        assert_eq!(
            poster_of("Mapas/caverna.mp4"),
            "Mapas/caverna.mp4.poster.jpg"
        );
        assert_eq!(poster_of("caverna.webm"), "caverna.webm.poster.jpg");
        assert_eq!(
            old_poster_of("Mapas/caverna.mp4"),
            "Mapas/caverna.poster.jpg"
        );
        assert_eq!(old_poster_of("caverna.webm"), "caverna.poster.jpg");
        assert_eq!(old_poster_of("a.b/c"), "a.b/c.poster.jpg");
        assert!(may_be_withheld("Mapas/caverna.poster.jpg"));
        assert!(may_be_withheld("Mapas/caverna.mp4.poster.jpg"));
        assert!(!may_be_withheld("Mapas/caverna.jpg"));
    }
}
