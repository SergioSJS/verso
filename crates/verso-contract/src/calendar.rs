// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A calendar of another service, read by its secret `.ics` address (ADR
//! 0127 item 8, the maintainer's yes of 2026-12-23): Google's *secret
//! address in iCal format*, Outlook's published calendar, or any other that
//! answers an iCalendar file (RFC 5545). Only read, and only by the app
//! (`Can::CalendarLinks`): a page has no way to ask another site for it, and
//! a server that asked for addresses it is given would reach for its own
//! network's.

use serde::{Deserialize, Serialize};
use specta::Type;

/// A calendar this device reads. Its address is a password to it: it stays
/// in the system's keychain and never comes back to the window.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct CalendarLink {
    pub id: String,
    /// The person's name for it, or the one the calendar gives itself.
    pub name: String,
    /// Where it is read from (`calendar.google.com`), never the address.
    pub host: String,
}

/// Why a calendar was not added or not read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum CalendarProblem {
    /// Not an `https` or `webcal` address.
    NotAnAddress,
    /// Something answered, and it is no calendar: the page of one, most
    /// often.
    NotACalendar,
    /// More than the app reads.
    TooBig,
    /// The address no longer opens it: it was reset, or typed wrong.
    Gone,
    /// No answer, or the service out of order.
    Unreachable,
    /// The system's keychain could not keep the address, or give it back.
    NoKeyring,
    /// This device no longer has its address.
    Forgotten,
}

/// What came of adding or reading one: the calendar and its text, or why
/// not.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct CalendarAnswer {
    pub link: Option<CalendarLink>,
    /// The iCalendar file as it came; the window reads it.
    pub text: Option<String>,
    pub problem: Option<CalendarProblem>,
}
