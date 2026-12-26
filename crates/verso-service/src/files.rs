// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A file of the open folder that is not a note, served to the window —
//! an image an embed names, a PDF, an HTML page shown without scripts —
//! read through the core, so the only door to the disk stays `verso-fs`
//! (ADR 0026 rule 5) and every path is confined. The desktop serves it as
//! `verso://`, the server under `/f/`; what each answers is decided here,
//! apart from the transport, so the rules are tested directly.

use verso_contract::ContractError;
use verso_contract::ErrorKind;
use verso_core::Workspace;

/// What one request is answered: the status, the headers, the body.
pub struct Served {
    pub status: u16,
    pub headers: Vec<(&'static str, String)>,
    pub body: Vec<u8>,
}

/// `%XX` sequences of a URL path back to bytes, then to text. Works on
/// bytes only: a stray `%` before a multi-byte character is kept as it is.
#[must_use]
pub fn percent_decode(s: &str) -> String {
    fn hex(b: u8) -> Option<u8> {
        char::from(b)
            .to_digit(16)
            .and_then(|d| u8::try_from(d).ok())
    }
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && let (Some(h), Some(l)) = (
                bytes.get(i + 1).copied().and_then(hex),
                bytes.get(i + 2).copied().and_then(hex),
            )
        {
            out.push(h * 16 + l);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The media type of a file, by its extension.
#[must_use]
pub fn mime_of(path: &str) -> &'static str {
    match path
        .rsplit('.')
        .next()
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        Some("avif") => "image/avif",
        // The HTML-file viewer's page (review phase-2, reading 1, finding
        // 1): as a document, under the policy's sandbox. Served as bytes,
        // `nosniff` kept the frame from showing it at all.
        Some("html" | "htm") => "text/html; charset=utf-8",
        Some("pdf") => "application/pdf",
        Some("mp3") => "audio/mpeg",
        Some("m4a") => "audio/mp4",
        Some("ogg") => "audio/ogg",
        Some("wav") => "audio/wav",
        Some("mp4") => "video/mp4",
        Some("webm") => "video/webm",
        // A video map may be these too (`video_map::VIDEO_EXTENSIONS`): as
        // bytes, WebKit's media player had no type to play them by.
        Some("m4v") => "video/x-m4v",
        Some("mov") => "video/quicktime",
        _ => "application/octet-stream",
    }
}

/// How a host serves the folder's files.
pub struct Policy<'a> {
    /// The policy every response carries: whatever the file is, a document
    /// made of it runs no script, submits no form and reaches nothing but
    /// the folder's own files (SVG and HTML are active content; review
    /// `docs/review/phase-2.md`, B1).
    pub csp: &'a str,
    /// The origin allowed to read a response from script (the PDF reader),
    /// when the request comes from it.
    pub cors_origin: Option<&'a str>,
}

/// An answer's headers, by name.
pub type Headers = Vec<(&'static str, String)>;

/// The header a page's script may read of a ranged answer besides the plain
/// ones: which bytes came and the file's length. The PDF reader asks a large
/// file a piece at a time and needs both.
pub const EXPOSED_TO_SCRIPT: &str = "Content-Range";

/// The headers every answer carries, whatever it is.
fn base_headers(policy: &Policy<'_>) -> Headers {
    let mut headers = vec![
        ("Content-Security-Policy", policy.csp.to_owned()),
        ("X-Content-Type-Options", "nosniff".to_owned()),
        ("Cache-Control", "no-store".to_owned()),
    ];
    if let Some(o) = policy.cors_origin {
        headers.push(("Access-Control-Allow-Origin", o.to_owned()));
        headers.push(("Vary", "Origin".to_owned()));
        headers.push((
            "Access-Control-Expose-Headers",
            EXPOSED_TO_SCRIPT.to_owned(),
        ));
    }
    headers
}

/// A refusal: its status and why, as plain text.
fn refuse(status: u16, why: &str, mut headers: Headers) -> Served {
    headers.push(("Content-Type", "text/plain; charset=utf-8".to_owned()));
    Served {
        status,
        headers,
        body: why.as_bytes().to_vec(),
    }
}

/// The refusal a failed read is answered with.
fn refused_read(e: verso_core::CoreError, headers: Headers) -> Served {
    let e = crate::convert(e);
    let status = match e.kind {
        ErrorKind::NotFound | ErrorKind::Refused | ErrorKind::NoFolder => 404,
        _ => 500,
    };
    refuse(status, &e.message, headers)
}

/// Whether `relative` may be served from `ws` at all: the requester
/// allowed, the path not a note's, a folder open. The answer's headers
/// when it may; the refusal when it may not.
fn admitted<'w>(
    ws: Option<&'w mut Workspace>,
    allowed: bool,
    relative: &str,
    policy: &Policy<'_>,
) -> Result<(&'w mut Workspace, Headers), Served> {
    let headers = base_headers(policy);
    if !allowed {
        return Err(refuse(403, "not a view of this app", headers));
    }
    // A note's text crosses through `read_note`, with its revision; never
    // as a bare file.
    if relative.to_lowercase().ends_with(".md") {
        return Err(refuse(403, "a note is read through read_note", headers));
    }
    let Some(ws) = ws else {
        return Err(refuse(404, "no folder is open", headers));
    };
    // And judged again on the path as confinement reads it: `Nota.md/` and
    // `./Nota.md` name the note too.
    if ws
        .confined(relative)
        .is_ok_and(|key| key.to_lowercase().ends_with(".md"))
    {
        return Err(refuse(403, "a note is read through read_note", headers));
    }
    Ok((ws, headers))
}

/// Serve `relative` from `ws`. `allowed` is the host's judgement of the
/// requester — an app view on the desktop, a member with read access on
/// the server; refused otherwise, whatever it asks for. The file whole in
/// the answer: a host that sends it in pieces asks [`open`] instead.
pub fn serve(
    ws: Option<&mut Workspace>,
    allowed: bool,
    relative: &str,
    policy: &Policy<'_>,
) -> Served {
    let (ws, mut headers) = match admitted(ws, allowed, relative, policy) {
        Ok(admitted) => admitted,
        Err(refused) => return refused,
    };
    match ws.read_file(relative) {
        Ok(bytes) => {
            headers.push(("Content-Type", mime_of(relative).to_owned()));
            Served {
                status: 200,
                headers,
                body: bytes,
            }
        }
        Err(e) => refused_read(e, headers),
    }
}

/// The most bytes one answer to a `Range` carries on a host that answers
/// each request whole in memory (the desktop's `verso://`): a `<video>`
/// asks open-ended ranges (`bytes=0-`), and an answer may hold fewer bytes
/// than asked — `Content-Range` says which — so the media player asks for
/// the next piece itself.
pub const RANGE_MOST: u64 = 4 * 1024 * 1024;

/// The one range of `bytes=` asked (`asked`, the `Range` header's value),
/// as `[start, end)` of a file of `len` bytes: `None` for none, or one not
/// taken (another unit, several ranges) — the whole file is sent then, as
/// RFC 9110 allows; `Err` for a range past the end (416).
pub fn byte_range(asked: Option<&str>, len: u64) -> Result<Option<(u64, u64)>, PastTheEnd> {
    let Some(asked) = asked.and_then(|v| v.trim().strip_prefix("bytes=")) else {
        return Ok(None);
    };
    if asked.contains(',') {
        return Ok(None);
    }
    let Some((from, to)) = asked.split_once('-') else {
        return Ok(None);
    };
    let (from, to) = (from.trim(), to.trim());
    let number = |s: &str| s.parse::<u64>().ok();
    let (start, last) = match (from.is_empty(), to.is_empty()) {
        // The last `to` bytes.
        (true, false) => {
            let Some(n) = number(to) else { return Ok(None) };
            if n == 0 {
                return Err(PastTheEnd);
            }
            (len.saturating_sub(n), len.saturating_sub(1))
        }
        (false, _) => {
            let Some(start) = number(from) else {
                return Ok(None);
            };
            let last = if to.is_empty() {
                len.saturating_sub(1)
            } else {
                match number(to) {
                    Some(last) if last >= start => last.min(len.saturating_sub(1)),
                    _ => return Ok(None),
                }
            };
            (start, last)
        }
        (true, true) => return Ok(None),
    };
    if start >= len {
        return Err(PastTheEnd);
    }
    Ok(Some((start, last + 1)))
}

/// A range that starts past the file's end: answered `416`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PastTheEnd;

/// A single range (`bytes=N-`, or `bytes=N-M` wider than a piece) closed
/// at [`RANGE_MOST`] bytes, as a host forwards it to a server: the answer
/// stays one piece, not the rest of a large file (Fable 2026-11-22 server
/// M2: a closed range too). Any other value is forwarded as it is.
#[must_use]
pub fn capped_range(asked: &str) -> String {
    let t = asked.trim();
    let Some((from, to)) = t.strip_prefix("bytes=").and_then(|r| r.split_once('-')) else {
        return t.to_owned();
    };
    let Ok(from) = from.trim().parse::<u64>() else {
        return t.to_owned();
    };
    let most = from.saturating_add(RANGE_MOST - 1);
    let to = to.trim();
    if to.is_empty() {
        return format!("bytes={from}-{most}");
    }
    match to.parse::<u64>() {
        Ok(last) if last > most => format!("bytes={from}-{most}"),
        _ => t.to_owned(),
    }
}

/// [`serve`] for a request that asks a `Range` (`asked`): a single range
/// is answered `206 Partial Content` with at most [`RANGE_MOST`] bytes read
/// from the disk, never the whole file; a range past the end is `416`; no
/// range, or one not taken, is the whole file (RFC 9110). WebKit's media
/// player (AVFoundation) plays a `<video>` from a custom scheme only when
/// its byte ranges are answered so (the real-app test of 2026-11-21, I3).
pub fn serve_range(
    ws: Option<&mut Workspace>,
    allowed: bool,
    relative: &str,
    policy: &Policy<'_>,
    asked: Option<&str>,
) -> Served {
    let (ws, mut headers) = match admitted(ws, allowed, relative, policy) {
        Ok(admitted) => admitted,
        Err(refused) => return refused,
    };
    let mark = match ws.read_piece(relative, 0, 0) {
        Ok((_, mark)) => mark,
        Err(e) => return refused_read(e, headers),
    };
    let len = mark.len;
    headers.push(("Content-Type", mime_of(relative).to_owned()));
    headers.push(("Accept-Ranges", "bytes".to_owned()));
    let (start, end) = match byte_range(asked, len) {
        Err(PastTheEnd) => {
            headers.push(("Content-Range", format!("bytes */{len}")));
            return Served {
                status: 416,
                headers,
                body: Vec::new(),
            };
        }
        Ok(None) => {
            return match ws.read_file(relative) {
                Ok(body) => Served {
                    status: 200,
                    headers,
                    body,
                },
                Err(e) => refused_read(e, headers),
            };
        }
        Ok(Some(r)) => r,
    };
    let want = usize::try_from(end.min(start.saturating_add(RANGE_MOST)) - start).unwrap_or(0);
    match ws.read_piece(relative, start, want) {
        Ok((body, now)) if now == mark && !body.is_empty() => {
            let last = start + body.len() as u64 - 1;
            headers.push(("Content-Range", format!("bytes {start}-{last}/{len}")));
            Served {
                status: 206,
                headers,
                body,
            }
        }
        Ok(_) => refuse(500, "the file changed while it was read", headers),
        Err(e) => refused_read(e, headers),
    }
}

/// Serve bytes read elsewhere — an attachment beside a file opened without
/// a folder (ADR 0114 item 14) — under the same policy as [`serve`]: a
/// note's name is refused, a failed read answered as a refusal.
pub fn serve_bytes(
    bytes: Result<Vec<u8>, ContractError>,
    allowed: bool,
    relative: &str,
    policy: &Policy<'_>,
) -> Served {
    let mut headers = base_headers(policy);
    if !allowed {
        return refuse(403, "not a view of this app", headers);
    }
    if relative.to_lowercase().ends_with(".md") {
        return refuse(403, "a note is read through read_note", headers);
    }
    match bytes {
        Ok(body) => {
            headers.push(("Content-Type", mime_of(relative).to_owned()));
            Served {
                status: 200,
                headers,
                body,
            }
        }
        Err(e) => {
            let status = match e.kind {
                ErrorKind::NotFound | ErrorKind::Refused | ErrorKind::NoFolder => 404,
                _ => 500,
            };
            refuse(status, &e.message, headers)
        }
    }
}

/// A file a host sends in pieces, admitted as [`serve`] admits it: the
/// answer's headers, its type among them, and the file's length and time
/// before a byte of it is read, which each piece is read against
/// ([`Workspace::read_piece`]): a file that changes while it is sent is
/// seen to change.
pub struct Opened {
    pub headers: Headers,
    pub mark: verso_core::Mark,
}

/// The refusal of a file that is a note under another name, to one who may
/// only read: the note's own (`read_note`).
#[must_use]
pub fn refuse_note(policy: &Policy<'_>) -> Served {
    refuse(
        403,
        "a note is read through read_note",
        base_headers(policy),
    )
}

/// [`serve`]'s checks, and the file's [`Opened`] — nothing of its bytes
/// read — or the refusal.
pub fn open(
    ws: Option<&mut Workspace>,
    allowed: bool,
    relative: &str,
    policy: &Policy<'_>,
) -> Result<Opened, Served> {
    let (ws, mut headers) = admitted(ws, allowed, relative, policy)?;
    match ws.read_piece(relative, 0, 0) {
        Ok((_, mark)) => {
            headers.push(("Content-Type", mime_of(relative).to_owned()));
            Ok(Opened { headers, mark })
        }
        Err(e) => Err(refused_read(e, headers)),
    }
}

/// A file of the folder only in the cloud, which a request for it brings
/// down first (ADR 0043, amended on 2026-09-30); never a note.
pub fn placeholder_of(ws: &mut Workspace, relative: &str) -> Option<verso_core::Placeholder> {
    if relative.to_lowercase().ends_with(".md")
        || ws
            .confined(relative)
            .is_ok_and(|key| key.to_lowercase().ends_with(".md"))
    {
        return None;
    }
    ws.placeholder(relative).ok().flatten()
}

#[cfg(test)]
mod percent_tests {
    use super::percent_decode;

    #[test]
    fn a_stray_percent_before_a_multibyte_character_does_not_panic() {
        assert_eq!(percent_decode("100%aç.md"), "100%aç.md");
        assert_eq!(percent_decode("%ç"), "%ç");
        assert_eq!(percent_decode("a%2"), "a%2");
        assert_eq!(percent_decode("a%41%c3%a7"), "aAç");
        assert_eq!(percent_decode("%é%"), "%é%");
    }

    #[test]
    fn every_short_string_of_a_hostile_alphabet_decodes() {
        let alphabet = ["%", "a", "4", "ç", "é", "\u{1F600}", "F", "g"];
        let mut stack = vec![String::new()];
        while let Some(s) = stack.pop() {
            let _ = percent_decode(&s);
            if s.chars().count() < 5 {
                for a in alphabet {
                    stack.push(format!("{s}{a}"));
                }
            }
        }
    }
}

#[cfg(test)]
mod range_tests {
    use super::*;

    const POLICY: Policy<'static> = Policy {
        csp: "sandbox",
        cors_origin: None,
    };

    fn header<'a>(s: &'a Served, name: &str) -> Option<&'a str> {
        s.headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }

    /// The real-app test of 2026-11-21, I3: the desktop's own scheme
    /// answered a `<video>`'s byte ranges with the whole file, and WebKit's
    /// media player never played it.
    #[test]
    fn a_range_is_answered_with_its_bytes_only() {
        let dir = tempfile::tempdir().unwrap();
        let config = tempfile::tempdir().unwrap();
        let mut ws = Workspace::open(dir.path(), Some(config.path())).unwrap();
        let bytes: Vec<u8> = (0..=255u8).cycle().take(10_000).collect();
        ws.create_file("Mapas/caverna.mp4", &bytes).unwrap();
        let got = serve_range(
            Some(&mut ws),
            true,
            "Mapas/caverna.mp4",
            &POLICY,
            Some("bytes=0-1"),
        );
        assert_eq!(got.status, 206);
        assert_eq!(got.body, vec![0, 1]);
        assert_eq!(header(&got, "Content-Range"), Some("bytes 0-1/10000"));
        assert_eq!(header(&got, "Accept-Ranges"), Some("bytes"));
        assert_eq!(header(&got, "Content-Type"), Some("video/mp4"));
        let rest = serve_range(
            Some(&mut ws),
            true,
            "Mapas/caverna.mp4",
            &POLICY,
            Some("bytes=9990-"),
        );
        assert_eq!(rest.status, 206);
        assert_eq!(rest.body.len(), 10);
        assert_eq!(
            header(&rest, "Content-Range"),
            Some("bytes 9990-9999/10000")
        );
        let past = serve_range(
            Some(&mut ws),
            true,
            "Mapas/caverna.mp4",
            &POLICY,
            Some("bytes=10000-"),
        );
        assert_eq!(past.status, 416);
        assert_eq!(header(&past, "Content-Range"), Some("bytes */10000"));
        let whole = serve_range(Some(&mut ws), true, "Mapas/caverna.mp4", &POLICY, None);
        assert_eq!((whole.status, whole.body.len()), (200, 10_000));
        // A note is never served, ranged or not.
        let note = serve_range(Some(&mut ws), true, "Nota.md", &POLICY, Some("bytes=0-1"));
        assert_eq!(note.status, 403);
        // A video map's other kinds carry their type.
        assert_eq!(mime_of("a.mov"), "video/quicktime");
        assert_eq!(mime_of("a.M4V"), "video/x-m4v");
    }

    #[test]
    fn an_open_ended_range_is_closed_at_one_piece_when_forwarded() {
        assert_eq!(
            capped_range("bytes=0-"),
            format!("bytes=0-{}", RANGE_MOST - 1)
        );
        assert_eq!(capped_range("bytes=10-20"), "bytes=10-20");
        assert_eq!(capped_range("bytes=-500"), "bytes=-500");
        assert_eq!(byte_range(Some("bytes=10-19"), 100), Ok(Some((10, 20))));
        assert_eq!(byte_range(Some("bytes=0-1,5-6"), 100), Ok(None));
    }

    /// Fable 2026-11-22 server M1: a start at the last number there is
    /// does not overflow (a panic in a debug build, a wrapped range in a
    /// release one); the range stays closed at the end of the numbers.
    #[test]
    fn an_open_ended_range_at_the_last_number_does_not_overflow() {
        assert_eq!(
            capped_range(&format!("bytes={}-", u64::MAX)),
            format!("bytes={}-{}", u64::MAX, u64::MAX)
        );
    }

    /// Fable 2026-11-22 server M2: a closed range wider than one piece is
    /// closed at one piece too, so a host never holds more than that of a
    /// server's answer; one within a piece is forwarded as it is.
    #[test]
    fn a_wide_closed_range_is_closed_at_one_piece_when_forwarded() {
        assert_eq!(
            capped_range("bytes=0-99999999999"),
            format!("bytes=0-{}", RANGE_MOST - 1)
        );
        assert_eq!(
            capped_range("bytes=100-99999999999"),
            format!("bytes=100-{}", 100 + RANGE_MOST - 1)
        );
        let exact = format!("bytes=0-{}", RANGE_MOST - 1);
        assert_eq!(capped_range(&exact), exact);
        assert_eq!(capped_range("bytes=10-20"), "bytes=10-20");
    }
}
