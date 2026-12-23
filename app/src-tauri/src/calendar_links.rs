// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Calendars of other services, read by their secret `.ics` address (ADR
//! 0127 item 8): Google's, Outlook's, or any that answers an iCalendar
//! file. The address is a password — whoever has it reads the calendar —,
//! so it goes to the system's keychain when the person gives it, and comes
//! out only here, to be asked: never to the window, the folder, the
//! configuration or the log. Nothing is ever written to the calendar.
//!
//! The window asks for a calendar when one is on screen and what it has is
//! old; nothing is read while none is.

use std::io::Read;
use std::path::Path;
use std::time::Duration;

use verso_contract::{CalendarAnswer, CalendarLink, CalendarProblem};
use verso_core::calendars::{self, Calendar};

use super::*;
use crate::dns::SendRetrying;
use crate::secrets::{LONGEST, Secrets};

/// The most of a calendar that is read: years of a full one take one or
/// two.
const MOST: u64 = 16 * 1024 * 1024;
/// How long one reading may take: Google takes some seconds to make a
/// large one.
const WITHIN: Duration = Duration::from_secs(40);

fn account(id: &str) -> String {
    format!("calendar:{id}")
}

fn link_of(c: Calendar) -> CalendarLink {
    CalendarLink {
        id: c.id,
        name: c.name,
        host: c.host,
    }
}

fn no(problem: CalendarProblem) -> CalendarAnswer {
    CalendarAnswer {
        problem: Some(problem),
        ..CalendarAnswer::default()
    }
}

/// Whether an address may be asked: `https` alone, since what goes with it
/// is a password. (The tests' server is this computer.)
fn may_ask(url: &reqwest::Url) -> bool {
    url.scheme() == "https" || (cfg!(test) && url.host_str() == Some("127.0.0.1"))
}

/// The address the person typed: `webcal` is how some services write
/// `https`.
fn address_of(typed: &str) -> Option<reqwest::Url> {
    let typed = typed.trim();
    let lower = typed.to_ascii_lowercase();
    let https = ["webcals://", "webcal://"]
        .iter()
        .find(|s| lower.starts_with(**s))
        .map(|s| format!("https://{}", &typed[s.len()..]));
    let url = reqwest::Url::parse(https.as_deref().unwrap_or(typed)).ok()?;
    (may_ask(&url) && url.host_str().is_some() && url.as_str().len() <= LONGEST).then_some(url)
}

/// The calendar at `url`, as text. Why not goes to the log by the host
/// alone: the address is the password.
fn fetch(url: &reqwest::Url) -> Result<String, CalendarProblem> {
    let host = url.host_str().unwrap_or_default().to_owned();
    let said = |problem: CalendarProblem, why: &str| {
        log::write(
            "WARN",
            "host",
            &format!("the calendar of {host} was not read: {why}"),
        );
        problem
    };
    let response = remote::builder_within(WITHIN)
        // The address is the password: no host it is sent on to hears it.
        .referer(false)
        .redirect(reqwest::redirect::Policy::custom(|to| {
            if to.previous().len() > 5 || !may_ask(to.url()) {
                to.stop()
            } else {
                to.follow()
            }
        }))
        .build()
        .and_then(|client| {
            client
                .get(url.clone())
                .header("Accept", "text/calendar, */*;q=0.5")
                .send_retrying()
        })
        .map_err(|e| said(CalendarProblem::Unreachable, &e.without_url().to_string()))?;
    let status = response.status();
    match status.as_u16() {
        200..=299 => {}
        // Reset, unpublished, or never right.
        300..=499 if status.as_u16() != 429 => {
            return Err(said(CalendarProblem::Gone, &status.to_string()));
        }
        _ => return Err(said(CalendarProblem::Unreachable, &status.to_string())),
    }
    let mut bytes = Vec::new();
    response
        .take(MOST + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| said(CalendarProblem::Unreachable, &e.kind().to_string()))?;
    if bytes.len() as u64 > MOST {
        return Err(said(CalendarProblem::TooBig, "it is too big"));
    }
    let bytes = unfolded(&bytes);
    let text = String::from_utf8_lossy(&bytes);
    let text = text.trim_start_matches('\u{feff}').trim_start();
    if !text
        .get(..15)
        .is_some_and(|b| b.eq_ignore_ascii_case("BEGIN:VCALENDAR"))
    {
        return Err(said(CalendarProblem::NotACalendar, "no calendar answered"));
    }
    Ok(text.to_owned())
}

/// The file with its long lines put together again (RFC 5545, 3.1): some
/// break one inside a letter, which is read only once it is whole.
fn unfolded(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while let Some(b) = bytes.get(i) {
        let rest = &bytes[i..];
        let fold = [&b"\r\n"[..], b"\n"]
            .into_iter()
            .find(|e| rest.starts_with(e))
            .filter(|e| matches!(rest.get(e.len()), Some(b' ' | b'\t')));
        match fold {
            Some(e) => i += e.len() + 1,
            None => {
                out.push(*b);
                i += 1;
            }
        }
    }
    out
}

/// The name a calendar gives itself (`X-WR-CALNAME`), if it does.
fn own_name(text: &str) -> Option<String> {
    let line = text
        .lines()
        .take_while(|l| !l.starts_with("BEGIN:VEVENT"))
        .find(|l| l.to_ascii_uppercase().starts_with("X-WR-CALNAME"))?;
    let name = line.split_once(':')?.1;
    calendars::clean_name(
        &name
            .replace("\\,", ",")
            .replace("\\;", ";")
            .replace("\\\\", "\\"),
    )
}

/// The keychain's no, as the window is told; why goes to the log.
fn keychain(e: &crate::secrets::SecretError) -> CalendarProblem {
    log::write(
        "WARN",
        "host",
        &format!("a calendar's address: {}", e.message()),
    );
    CalendarProblem::NoKeyring
}

/// Read the calendar at `address` and keep it under `name`, or its own.
/// Nothing is kept of one that does not read. An address this device has
/// already is that calendar, read again.
fn add(
    secrets: &dyn Secrets,
    config: Option<&Path>,
    address: &str,
    name: &str,
) -> Result<CalendarAnswer, ContractError> {
    let Some(url) = address_of(address) else {
        return Ok(no(CalendarProblem::NotAnAddress));
    };
    let host = url.host_str().unwrap_or_default().to_owned();
    if let Err(e) = secrets.available() {
        return Ok(no(keychain(&e)));
    }
    let text = match fetch(&url) {
        Ok(text) => text,
        Err(problem) => return Ok(no(problem)),
    };
    let kept = calendars::list(config).map_err(verso_service::convert)?;
    let same = kept.into_iter().find(|c| {
        c.host == host && matches!(secrets.get(&account(&c.id)), Ok(Some(a)) if a == url.as_str())
    });
    if let Some(same) = same {
        return Ok(CalendarAnswer {
            link: Some(link_of(same)),
            text: Some(text),
            problem: None,
        });
    }
    let since = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let calendar = Calendar {
        id: format!("{:x}", since.as_nanos()),
        name: calendars::clean_name(name)
            .or_else(|| own_name(&text))
            .unwrap_or_else(|| host.clone()),
        host,
    };
    if let Err(e) = secrets.set(&account(&calendar.id), url.as_str()) {
        return Ok(no(keychain(&e)));
    }
    if let Err(e) = calendars::keep(config, calendar.clone()) {
        // Not listed: its address stays nowhere.
        let _ = secrets.delete(&account(&calendar.id));
        return Err(verso_service::convert(e));
    }
    Ok(CalendarAnswer {
        link: Some(link_of(calendar)),
        text: Some(text),
        problem: None,
    })
}

/// One of the calendars, read now.
fn read(
    secrets: &dyn Secrets,
    config: Option<&Path>,
    id: &str,
) -> Result<CalendarAnswer, ContractError> {
    let link = calendars::list(config)
        .map_err(verso_service::convert)?
        .into_iter()
        .find(|c| c.id == id)
        .map(link_of);
    if link.is_none() {
        return Ok(no(CalendarProblem::Forgotten));
    }
    let answer = match secrets.get(&account(id)) {
        Err(e) => Err(keychain(&e)),
        Ok(address) => address
            .and_then(|a| address_of(&a))
            .ok_or(CalendarProblem::Forgotten)
            .and_then(|url| fetch(&url)),
    };
    Ok(match answer {
        Ok(text) => CalendarAnswer {
            link,
            text: Some(text),
            problem: None,
        },
        Err(problem) => CalendarAnswer {
            link,
            ..no(problem)
        },
    })
}

/// Another name, or — with none — forgotten, its address deleted from the
/// keychain first: one that stays there is said, and the calendar stays
/// listed so that it can be tried again.
fn change(
    secrets: &dyn Secrets,
    config: Option<&Path>,
    id: &str,
    name: Option<&str>,
) -> Result<(), ContractError> {
    match name {
        Some(name) => calendars::rename(config, id, name)
            .map(|_| ())
            .map_err(verso_service::convert),
        None => {
            secrets
                .delete(&account(id))
                .map_err(|e| refused(e.message()))?;
            calendars::forget(config, id).map_err(verso_service::convert)
        }
    }
}

type Held = (Arc<dyn Secrets>, Option<PathBuf>);
async fn off_the_loop<T: Send + 'static, R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    run: impl FnOnce(Held) -> Result<T, ContractError> + Send + 'static,
) -> Result<T, ContractError> {
    let state = app.state::<App>();
    let held = (
        Arc::clone(&state.secrets),
        state.service.config().map(Path::to_path_buf),
    );
    tauri::async_runtime::spawn_blocking(move || run(held))
        .await
        .map_err(|e| failed(e.to_string()))?
}

/// The calendars of other services this device reads, in the order they
/// were added.
#[tauri::command]
#[specta::specta]
pub(crate) fn calendar_links(state: State<'_, App>) -> Result<Vec<CalendarLink>, ContractError> {
    let all = calendars::list(state.service.config()).map_err(verso_service::convert)?;
    Ok(all.into_iter().map(link_of).collect())
}

/// Read the calendar at an address and go on reading it. The address goes
/// to the system's keychain and is never answered back.
#[tauri::command]
#[specta::specta]
pub(crate) async fn calendar_link_add<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    address: String,
    name: String,
) -> Result<CalendarAnswer, ContractError> {
    off_the_loop(&app, move |(secrets, config)| {
        add(&*secrets, config.as_deref(), &address, &name)
    })
    .await
}

/// What a calendar has now, asked of its service.
#[tauri::command]
#[specta::specta]
pub(crate) async fn calendar_link_read<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    id: String,
) -> Result<CalendarAnswer, ContractError> {
    off_the_loop(&app, move |(secrets, config)| {
        read(&*secrets, config.as_deref(), &id)
    })
    .await
}

/// Give a calendar another name, or stop reading it (`name` null): its
/// address leaves the keychain. Nothing changes at its service.
#[tauri::command]
#[specta::specta]
pub(crate) async fn calendar_link_change<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    id: String,
    name: Option<String>,
) -> Result<(), ContractError> {
    off_the_loop(&app, move |(secrets, config)| {
        change(&*secrets, config.as_deref(), &id, name.as_deref())
    })
    .await
}

#[cfg(test)]
mod tests {
    use std::io::Write;
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::*;
    use crate::secrets::Memory;

    const FILE: &str = "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Fam\u{ed}lia\\, casa\r\nBEGIN:VEVENT\r\nSUMMARY:Dentista\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

    /// A service on this computer that answers each path as told, and how
    /// many times it was asked.
    fn service(answer: fn(&str) -> (u16, String)) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}", listener.local_addr().unwrap());
        let asked = Arc::new(AtomicUsize::new(0));
        let count = Arc::clone(&asked);
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { return };
                let mut head = [0_u8; 4096];
                let n = stream.read(&mut head).unwrap_or(0);
                count.fetch_add(1, Ordering::SeqCst);
                let head = String::from_utf8_lossy(&head[..n]).into_owned();
                let path = head.split(' ').nth(1).unwrap_or("/").to_owned();
                // The address before a redirect is a password: never told.
                let told = head.to_ascii_lowercase().contains("\r\nreferer:");
                let (status, body) = if told {
                    (500, String::new())
                } else {
                    answer(&path)
                };
                let more = if status == 302 {
                    format!("Location: {body}\r\n")
                } else {
                    String::new()
                };
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} X\r\n{more}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
            }
        });
        (at, asked)
    }

    fn google(path: &str) -> (u16, String) {
        match path {
            "/private-zqsecret/basic.ics" => (200, FILE.to_owned()),
            "/page" => (200, "<!doctype html><title>Agenda</title>".to_owned()),
            "/down" => (503, String::new()),
            "/moved" => (302, "/private-zqsecret/basic.ics".to_owned()),
            "/clear" => (302, "http://calendar.example/basic.ics".to_owned()),
            _ => (404, "not found".to_owned()),
        }
    }

    #[test]
    fn a_long_line_is_one_again_even_broken_inside_a_letter() {
        assert_eq!(
            unfolded(b"SUMMARY:Reuni\xc3\r\n \xa3o\r\nX:a\n\tb\r\n\r\n c"),
            "SUMMARY:Reuni\u{e3}o\r\nX:ab\r\nc".as_bytes()
        );
        assert_eq!(unfolded(b"a\r\n"), b"a\r\n");
    }

    #[test]
    fn an_address_is_https_or_webcal_and_nothing_else() {
        let ok = |t: &str| address_of(t).map(|u| u.to_string());
        assert_eq!(
            ok("  webcal://p1.icloud.com/published/2/x ").as_deref(),
            Some("https://p1.icloud.com/published/2/x")
        );
        assert_eq!(
            ok("https://calendar.google.com/calendar/ical/a%40b/private-1/basic.ics").as_deref(),
            Some("https://calendar.google.com/calendar/ical/a%40b/private-1/basic.ics")
        );
        for bad in [
            "",
            "agenda",
            "http://calendar.google.com/basic.ics",
            "file:///etc/passwd",
            "ftp://a/b",
            "https://",
        ] {
            assert_eq!(ok(bad), None, "{bad}");
        }
        let long = format!("https://a.example/{}", "x".repeat(LONGEST));
        assert_eq!(ok(&long), None, "the keychain keeps no more");
    }

    #[test]
    fn a_calendar_is_read_kept_renamed_and_forgotten_and_its_address_stays_in_the_keychain() {
        let (at, asked) = service(google);
        let config = tempfile::tempdir().unwrap();
        let (secrets, dir) = (Memory::default(), Some(config.path()));
        let address = format!("{at}/private-zqsecret/basic.ics");
        let made = add(&secrets, dir, &address, "  ").unwrap();
        let link = made.link.clone().unwrap();
        assert_eq!(link.name, "Fam\u{ed}lia, casa", "its own name");
        assert_eq!(link.host, "127.0.0.1");
        assert_eq!(made.text.as_deref(), Some(FILE.trim_start()));
        assert_eq!(
            secrets.get(&account(&link.id)).unwrap().as_deref(),
            Some(address.as_str())
        );
        // Never in the configuration, nor in what the window is told.
        let kept = serde_json::to_string(&calendars::list(dir).unwrap()).unwrap();
        assert!(
            kept.contains(&link.id) && !kept.contains("zqsecret"),
            "{kept}"
        );
        assert!(
            !serde_json::to_string(&made.link)
                .unwrap()
                .contains("zqsecret")
        );

        // The same address again is the same calendar.
        let again = add(&secrets, dir, &address, "Outra").unwrap();
        assert_eq!(again.link.as_ref(), Some(&link));
        assert_eq!(calendars::list(dir).unwrap().len(), 1);

        assert!(change(&secrets, dir, &link.id, Some("Casa")).is_ok());
        let read_now = read(&secrets, dir, &link.id).unwrap();
        assert_eq!(read_now.link.unwrap().name, "Casa");
        assert_eq!(read_now.text.as_deref(), Some(FILE));
        assert_eq!(asked.load(Ordering::SeqCst), 3);

        change(&secrets, dir, &link.id, None).unwrap();
        assert_eq!(secrets.get(&account(&link.id)).unwrap(), None);
        assert_eq!(calendars::list(dir).unwrap(), []);
        let gone = read(&secrets, dir, &link.id).unwrap();
        assert_eq!(gone.problem, Some(CalendarProblem::Forgotten));
        assert_eq!(asked.load(Ordering::SeqCst), 3, "nobody was asked");
    }

    #[test]
    fn what_is_no_calendar_is_said_to_be_what_it_is_and_nothing_is_kept() {
        let (at, _) = service(google);
        let config = tempfile::tempdir().unwrap();
        let (secrets, dir) = (Memory::default(), Some(config.path()));
        let why = |path: &str| {
            add(&secrets, dir, &format!("{at}{path}"), "x")
                .unwrap()
                .problem
        };
        assert_eq!(why("/page"), Some(CalendarProblem::NotACalendar));
        assert_eq!(why("/reset"), Some(CalendarProblem::Gone));
        assert_eq!(why("/down"), Some(CalendarProblem::Unreachable));
        // Sent on to an address in the clear, it is not followed.
        assert_eq!(why("/clear"), Some(CalendarProblem::Gone));
        assert_eq!(
            add(&secrets, dir, "http://a.example/x.ics", "x")
                .unwrap()
                .problem,
            Some(CalendarProblem::NotAnAddress)
        );
        assert_eq!(calendars::list(dir).unwrap(), []);
        assert_eq!(why("/moved"), None, "sent on within https, it is");
        // No keyring: asked before anything is read.
        let (at, asked) = service(google);
        let none = Memory::without_keyring();
        let answer = add(&none, dir, &format!("{at}/private-zqsecret/basic.ics"), "").unwrap();
        assert_eq!(answer.problem, Some(CalendarProblem::NoKeyring));
        assert_eq!(asked.load(Ordering::SeqCst), 0);
    }
}
