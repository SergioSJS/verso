// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The dated notes, asked by an agent (ADR 0066, 2026-12-23): what the
//! calendar shows of the folder between two days (ADR 0127 items 1 and 2).
//! A note's date is a property that holds one; which property starts it,
//! ends it and brings it back is read by the same names as the window reads
//! them (`app/ui/src/calendar/model.ts`, `itemsOf`). The rule of a thing
//! that comes back is given as written, never worked out here: the window
//! has the one reading of it (`calendar/repeat.ts`).

use verso_dialect::Value;

use crate::{CoreError, Workspace};

/// One date of a note.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Dated {
    pub path: String,
    /// The property that holds it.
    pub property: String,
    /// As written: `2026-12-26`, or with its hour.
    pub start: String,
    pub end: Option<String>,
    /// How it comes back, as written (`weekly`, `a cada 2 semanas`); its
    /// `start` is then the first time, which may be before the days asked.
    pub repeat: Option<String>,
    pub until: Option<String>,
    /// The days it does not happen.
    pub except: Vec<String>,
}

/// The names a start has, the surest first.
const STARTS: [&str; 10] = [
    "start",
    "startdate",
    "datestart",
    "inicio",
    "datainicio",
    "comeco",
    "date",
    "data",
    "when",
    "quando",
];
const ENDS: [&str; 6] = ["end", "enddate", "dateend", "fim", "datafim", "termino"];
const REPEATS: [&str; 6] = [
    "repeat",
    "repete",
    "repetir",
    "repeticao",
    "recurrence",
    "recorrencia",
];
const UNTILS: [&str; 4] = ["until", "repeatuntil", "repeteate", "ate"];
const EXCEPTS: [&str; 2] = ["except", "exceto"];
/// Dates a tool keeps of the file, not days anybody waits for.
const KEPT: [&str; 23] = [
    "created",
    "createdat",
    "createdon",
    "datecreated",
    "ctime",
    "criado",
    "criada",
    "criadoem",
    "criadaem",
    "datadecriacao",
    "modified",
    "modifiedat",
    "datemodified",
    "mtime",
    "updated",
    "updatedat",
    "lastmodified",
    "lastupdated",
    "modificado",
    "modificadoem",
    "atualizado",
    "atualizadoem",
    "ultimaatualizacao",
];

/// A property's name as these lists compare it: no accent, no case, no
/// space, `_` or `-` (`model.ts` `plain`).
fn plain(name: &str) -> String {
    name.to_lowercase()
        .chars()
        .filter_map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => Some('a'),
            'é' | 'è' | 'ê' | 'ë' => Some('e'),
            'í' | 'ì' | 'î' | 'ï' => Some('i'),
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => Some('o'),
            'ú' | 'ù' | 'û' | 'ü' => Some('u'),
            'ç' => Some('c'),
            // An accent written apart from its letter.
            '\u{300}'..='\u{36f}' | '_' | '-' => None,
            c if c.is_whitespace() => None,
            c => Some(c),
        })
        .collect()
}

/// Whether `text` is a day there is, `YYYY-MM-DD`.
#[must_use]
pub fn is_day(text: &str) -> bool {
    let b = text.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let part = |r: std::ops::Range<usize>| {
        text.get(r)
            .filter(|s| s.bytes().all(|c| c.is_ascii_digit()))
            .and_then(|s| s.parse::<u32>().ok())
    };
    let (Some(y), Some(m), Some(d)) = (part(0..4), part(5..7), part(8..10)) else {
        return false;
    };
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let last = match m {
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        _ => return false,
    };
    (1..=last).contains(&d)
}

/// The date a value holds, as written: a day, alone or with its hour.
fn date_of(value: &Value) -> Option<&str> {
    let Value::String(s) = value else { return None };
    let s = s.trim();
    let rest = s.get(..10).filter(|d| is_day(d)).map(|_| &s[10..])?;
    let hour = rest.is_empty()
        || (rest.starts_with(['T', ' ']) && {
            let b = &rest.as_bytes()[1..];
            b.len() >= 5
                && b[2] == b':'
                && [0, 1, 3, 4].iter().all(|i| b[*i].is_ascii_digit())
                && b[..2] <= b"23"[..]
                && b[3..5] <= b"59"[..]
        });
    hour.then_some(s)
}

fn day_of(date: &str) -> &str {
    &date[..10]
}

fn named<'a>(props: &'a [(String, Value)], names: &[&str]) -> Option<&'a (String, Value)> {
    props
        .iter()
        .find(|(k, _)| names.contains(&plain(k).as_str()))
}

/// The dates of a note that touch the days `from` to `to`, both counted.
/// `property`: that one alone, whatever its name.
fn dates_in(
    path: &str,
    props: &[(String, Value)],
    from: &str,
    to: &str,
    property: Option<&str>,
) -> Vec<Dated> {
    let one_of = |k: &str, names: &[&str]| names.contains(&plain(k).as_str());
    let dated: Vec<(&str, &str)> = props
        .iter()
        .filter(|(k, _)| !one_of(k, &UNTILS) && !one_of(k, &EXCEPTS))
        .filter_map(|(k, v)| Some((k.as_str(), date_of(v)?)))
        .collect();
    // The one the note starts on: named so, or the one date it has.
    let start = STARTS
        .iter()
        .find_map(|s| dated.iter().find(|(k, _)| plain(k) == *s))
        .or_else(|| {
            let mut left = dated
                .iter()
                .filter(|(k, _)| !one_of(k, &ENDS) && !one_of(k, &KEPT));
            left.next().filter(|_| left.next().is_none())
        })
        .map(|(k, _)| *k);
    let end = named(props, &ENDS).and_then(|(_, v)| date_of(v));
    let repeat = named(props, &REPEATS).and_then(|(_, v)| match v {
        Value::String(s) => Some(s.trim()).filter(|s| !s.is_empty()),
        _ => None,
    });
    let until = named(props, &UNTILS).and_then(|(_, v)| date_of(v));
    let except: Vec<String> = match named(props, &EXCEPTS).map(|(_, v)| v) {
        Some(Value::Sequence(days)) => days
            .iter()
            .filter_map(|d| date_of(d).map(str::to_owned))
            .collect(),
        Some(day) => date_of(day).map(str::to_owned).into_iter().collect(),
        None => Vec::new(),
    };
    dated
        .into_iter()
        .filter(|(k, _)| match property {
            Some(p) => plain(k) == plain(p),
            None => !one_of(k, &KEPT) && (start.is_none() || !one_of(k, &ENDS)),
        })
        .filter_map(|(k, at)| {
            // Only what a note starts with lasts and comes back.
            let own = start == Some(k);
            let end = end.filter(|e| own && day_of(e) >= day_of(at));
            let repeat = repeat.filter(|_| own);
            let until = until.filter(|_| repeat.is_some());
            let last = match repeat {
                Some(_) => until.map(day_of),
                None => Some(day_of(end.unwrap_or(at))),
            };
            (day_of(at) <= to && last.is_none_or(|l| l >= from)).then(|| Dated {
                path: path.to_owned(),
                property: k.to_owned(),
                start: at.to_owned(),
                end: end.map(str::to_owned),
                repeat: repeat.map(str::to_owned),
                until: until.map(str::to_owned),
                except: repeat.map_or_else(Vec::new, |_| except.clone()),
            })
        })
        .collect()
}

impl Workspace {
    /// The dates of the folder's notes that touch the days `from` to `to`
    /// (`YYYY-MM-DD`, both counted), by when each starts, from the index.
    /// A thing that comes back is there when its rule may reach those days:
    /// it began by `to` and has not ended before `from`.
    pub fn dates(
        &mut self,
        from: &str,
        to: &str,
        property: Option<&str>,
    ) -> Result<Vec<Dated>, CoreError> {
        self.refresh_base_facts()?;
        let property = property.map(str::trim).filter(|p| !p.is_empty());
        let mut out: Vec<Dated> = self
            .base_facts
            .iter()
            .filter(|(path, _)| path.ends_with(".md"))
            .flat_map(|(path, (_, facts))| dates_in(path, &facts.props, from, to, property))
            .collect();
        // A `T` and a space between day and hour are one thing here.
        out.sort_by_cached_key(|d| {
            (
                d.start.replace(' ', "T"),
                d.path.clone(),
                d.property.clone(),
            )
        });
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(props: &str, from: &str, to: &str, property: Option<&str>) -> Vec<Dated> {
        let facts = crate::bases::NoteFacts::of(&format!("---\n{props}\n---\n"));
        dates_in("a.md", &facts.props, from, to, property)
    }

    #[test]
    fn an_event_has_its_hours_its_rule_and_the_days_it_is_off() {
        let event = "date: 2026-12-26T19:30:00\nend: 2026-12-26T23:00:00\nrepeat: weekly\nuntil: 2027-06-30\nexcept:\n  - 2027-01-02";
        let d = found(event, "2027-02-01", "2027-02-07", None);
        assert_eq!(d.len(), 1, "it may come back in those days: {d:?}");
        assert_eq!(
            (d[0].property.as_str(), d[0].start.as_str()),
            ("date", "2026-12-26T19:30:00")
        );
        assert_eq!(d[0].end.as_deref(), Some("2026-12-26T23:00:00"));
        assert_eq!(d[0].repeat.as_deref(), Some("weekly"));
        assert_eq!(d[0].until.as_deref(), Some("2027-06-30"));
        assert_eq!(d[0].except, ["2027-01-02"]);
        assert!(found(event, "2027-07-01", "2027-07-31", None).is_empty());
        assert!(found(event, "2026-12-01", "2026-12-25", None).is_empty());
    }

    #[test]
    fn a_portuguese_note_and_a_deadline_beside_its_start() {
        let trip =
            "Início: 2026-07-10\nTérmino: 2026-07-20\nprazo: 2026-06-01\ncriado em: 2026-07-15";
        let d = found(trip, "2026-07-15", "2026-07-15", None);
        assert_eq!(
            d.iter().map(|d| d.property.as_str()).collect::<Vec<_>>(),
            ["Início"],
            "what lasts is on each of its days, and a date a tool keeps on none"
        );
        let d = found(trip, "2026-06-01", "2026-06-30", None);
        assert_eq!(
            (d[0].property.as_str(), d[0].end.as_deref()),
            ("prazo", None)
        );
        let d = found(trip, "2026-07-01", "2026-07-31", Some("criado em"));
        assert_eq!(d[0].start, "2026-07-15", "asked for by its name, it is");
    }

    #[test]
    fn what_is_no_date_is_left_out() {
        for no in [
            "2026-02-29",
            "2026-13-01",
            "amanhã",
            "2026-1-1",
            "2026-01-01x",
            "2026-01-01T25:00",
        ] {
            assert!(
                found(&format!("date: \"{no}\""), "0000-01-01", "9999-12-31", None).is_empty(),
                "{no}"
            );
        }
        assert!(is_day("2028-02-29") && !is_day("2100-02-29") && !is_day("ação-01-01"));
        assert_eq!(
            found("date: 2026-01-01 08:15", "2026-01-01", "2026-01-01", None).len(),
            1
        );
    }
}
