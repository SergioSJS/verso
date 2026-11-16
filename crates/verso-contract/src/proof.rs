// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! How the desktop app proves to a server that it is the person (ADR
//! 0112, ADR 0083 item 6): with the system's own check and this device's
//! key where it can, with the account's password always. The key never
//! crosses the contract: the host signs, the window only asks.

use serde::{Deserialize, Serialize};
use specta::Type;

/// How the window's server can be proved to from here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct ServerProofWay {
    /// `device`: the system's check, then this device's key; `password`:
    /// the account's password only (no key for that server, no system
    /// check here). The password is offered either way.
    pub way: String,
    /// Which system check, for the dialog to name it: `mac` (Touch ID or
    /// the Mac's password) or `windows` (Windows Hello); empty with the
    /// password.
    pub system: String,
}

/// How a proof by this device's key ended.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct DeviceProof {
    /// `proved`: the server took it. `cancelled`: the person cancelled the
    /// system's check. `unconfirmed`: the system's check did not confirm
    /// the person, or could not be shown. `refused`: the server refused
    /// the key's answer. `no_key`: the server has no key for this device
    /// (it is forgotten here). Every end but `proved` leaves the password.
    pub outcome: String,
}
