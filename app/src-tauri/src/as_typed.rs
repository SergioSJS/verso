// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What is typed stays as typed, on the Mac.
//!
//! With *Use smart quotes and dashes* on in the system's keyboard settings
//! (as a Mac comes), the web view replaces what was typed with the next
//! key: `"porta"` read `“porta"` and `---` read `—`, which is no longer a
//! note's properties, a rule or a table's line (the maintainer,
//! 2026-12-22: "selecionei um texto, e cliquei em aspas duplas esperando "
//! mas ele inseriu “"). A note is Markdown, whose signs are those keys.
//!
//! The web view keeps the choice under two keys of the app's own defaults,
//! and asks the system only where they are not set: they are set to off
//! once, before the first web view is made. The person who wants them turns
//! them on in the text's context menu (*Substitutions*), which writes the
//! same keys, and they are not touched again.

use objc2_foundation::{NSString, NSUserDefaults};

const KEYS: [&str; 2] = [
    "WebAutomaticQuoteSubstitutionEnabled",
    "WebAutomaticDashSubstitutionEnabled",
];

/// Called before any window is made.
pub(crate) fn settle() {
    off_unless_chosen(&NSUserDefaults::standardUserDefaults());
}

fn off_unless_chosen(defaults: &NSUserDefaults) {
    for key in KEYS {
        let key = NSString::from_str(key);
        if defaults.objectForKey(&key).is_none() {
            defaults.setBool_forKey(false, &key);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use objc2::AnyThread;

    #[test]
    fn the_substitutions_are_off_until_the_person_turns_one_on() {
        let suite = NSString::from_str("com.versomd.test.as-typed");
        let defaults =
            NSUserDefaults::initWithSuiteName(NSUserDefaults::alloc(), Some(&suite)).unwrap();
        defaults.removePersistentDomainForName(&suite);
        let [quotes, dashes] = KEYS.map(NSString::from_str);
        assert!(defaults.objectForKey(&quotes).is_none());
        off_unless_chosen(&defaults);
        assert!(defaults.objectForKey(&quotes).is_some());
        assert!(!defaults.boolForKey(&quotes) && !defaults.boolForKey(&dashes));
        // Turned on from the text's menu: kept at the next start.
        defaults.setBool_forKey(true, &quotes);
        off_unless_chosen(&defaults);
        assert!(defaults.boolForKey(&quotes) && !defaults.boolForKey(&dashes));
        defaults.removePersistentDomainForName(&suite);
    }
}
