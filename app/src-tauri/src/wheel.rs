// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Which device turned the last wheel, as the Mac's system tells it.
//!
//! The board's wheel is Figma's (decided 2026-11-18 by the maintainer,
//! "como Figma"): a trackpad's two fingers pan, a mouse's wheel zooms. The
//! page guesses the device from the DOM's wheel fields, and in the Mac's
//! web view the guess cannot be made: WebKit gives a mouse's notch and a
//! trackpad's stroke the same shape (`wheelDeltaY` is −3 × `deltaY` for
//! both; a notch of 3 lines came as `deltaY` −120, `wheelDeltaY` 360, and
//! the wheel panned; the maintainer, 2026-11-19: "a roda do mouse deveria
//! dar zoom"). AppKit knows: `NSEvent.hasPreciseScrollingDeltas` is true
//! for a trackpad or a Magic Mouse and false for a notched wheel.
//!
//! No event monitor (`addLocalMonitorForEventsMatchingMask:handler:` is
//! `unsafe`, and ADR 0029 allows `unsafe` only in the declared files): the
//! page asks when a wheel gesture starts, and the answer is the app's
//! current event — the last one AppKit took from the queue, still the
//! scroll when the page's question arrives (seen with a WKWebView probe,
//! 2026-11-19: every notch, line and pixel wheel read back right). A
//! command without `async` runs on the main thread, where AppKit is read;
//! when the last event is not a scroll (the pointer moved since), or off
//! the Mac, the answer is "cannot tell" and the page keeps its own guess.

#[cfg(target_os = "macos")]
use std::sync::atomic::{AtomicU8, Ordering};

/// The last answer told the log: 0 none yet, 1 a trackpad's, 2 a wheel's,
/// 3 asked off the main thread.
#[cfg(target_os = "macos")]
static TOLD: AtomicU8 = AtomicU8::new(0);

/// Whether the last wheel came with precise deltas: `true` for a trackpad
/// or a Magic Mouse (two fingers pan), `false` for a mouse's notched wheel
/// (it zooms), `null` when the system cannot tell (the last event was not
/// a scroll, or this is not a Mac).
#[tauri::command]
#[specta::specta]
pub(crate) fn wheel_precise() -> Option<bool> {
    precise()
}

#[cfg(target_os = "macos")]
fn precise() -> Option<bool> {
    use objc2_app_kit::{NSApplication, NSEventType};
    let Some(main) = objc2::MainThreadMarker::new() else {
        tell(
            3,
            "wheel: asked off the main thread; the page keeps its own guess",
        );
        return None;
    };
    let event = NSApplication::sharedApplication(main).currentEvent()?;
    if event.r#type() != NSEventType::ScrollWheel {
        return None;
    }
    let precise = event.hasPreciseScrollingDeltas();
    if precise {
        tell(
            1,
            "wheel: the system says a trackpad's or a Magic Mouse's precise deltas (two fingers pan)",
        );
    } else {
        tell(
            2,
            "wheel: the system says a mouse's notched wheel (it zooms)",
        );
    }
    Some(precise)
}

/// One line in the app's log when the device changes, not one a wheel.
#[cfg(target_os = "macos")]
fn tell(kind: u8, message: &str) {
    if TOLD.swap(kind, Ordering::Relaxed) != kind {
        crate::log::write("INFO", "host", message);
    }
}

#[cfg(not(target_os = "macos"))]
fn precise() -> Option<bool> {
    None
}

#[cfg(test)]
mod tests {
    /// Off the main thread (a test's own), as off the Mac, the system
    /// cannot be read: "cannot tell", and the page keeps its own guess.
    #[test]
    fn off_the_main_thread_it_cannot_tell() {
        assert_eq!(super::wheel_precise(), None);
    }
}
