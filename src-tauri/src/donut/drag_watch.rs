//! Detects an Option+file drag happening in any app.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

#[derive(Clone, Copy)]
pub struct Sample {
    pub button_down: bool,
    pub option: bool,
    /// Change count of the system drag pasteboard.
    pub change_count: isize,
}

#[derive(Debug, PartialEq)]
pub enum Signal {
    Start,
    End,
}

pub struct DragTracker {
    /// Pasteboard count while the button was last up; a new drag changes it.
    baseline: isize,
    started: bool,
}

impl DragTracker {
    pub fn new(change_count: isize) -> Self {
        Self { baseline: change_count, started: false }
    }

    pub fn step(&mut self, s: Sample) -> Option<Signal> {
        if !s.button_down {
            self.baseline = s.change_count;
            return std::mem::take(&mut self.started).then_some(Signal::End);
        }
        if !self.started && s.option && s.change_count != self.baseline {
            self.started = true;
            return Some(Signal::Start);
        }
        None
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::cell::RefCell;
    use std::sync::atomic::Ordering;
    use std::time::Duration;

    #[allow(deprecated)]
    use objc2_app_kit::NSFilenamesPboardType;
    use objc2_app_kit::{NSEvent, NSEventModifierFlags, NSPasteboard, NSPasteboardNameDrag};
    use objc2_foundation::{NSArray, NSString};
    use tauri::{AppHandle, Emitter};

    use super::{DragTracker, Sample, Signal};
    use crate::donut::{window, ENABLED};

    thread_local! {
        static TRACKER: RefCell<Option<DragTracker>> = const { RefCell::new(None) };
    }

    /// Plain-text and window drags have no file paths.
    #[allow(deprecated)]
    fn has_files(pasteboard: &NSPasteboard) -> bool {
        pasteboard
            .propertyListForType(unsafe { NSFilenamesPboardType })
            .and_then(|list| list.downcast::<NSArray>().ok())
            .is_some_and(|paths| paths.iter().any(|p| p.downcast::<NSString>().is_ok()))
    }

    fn tick(app: &AppHandle) {
        let pasteboard = NSPasteboard::pasteboardWithName(unsafe { NSPasteboardNameDrag });
        let sample = Sample {
            button_down: NSEvent::pressedMouseButtons() & 1 == 1,
            option: NSEvent::modifierFlags_class().contains(NSEventModifierFlags::Option),
            change_count: pasteboard.changeCount(),
        };
        let signal = TRACKER.with_borrow_mut(|tracker| {
            tracker
                .get_or_insert_with(|| DragTracker::new(sample.change_count))
                .step(sample)
        });
        match signal {
            Some(Signal::Start) => {
                if ENABLED.load(Ordering::Relaxed) && has_files(&pasteboard) {
                    window::show_at_cursor(app);
                    let _ = app.emit_to(window::LABEL, "donut:drag-started", ());
                }
            }
            Some(Signal::End) => {
                let _ = app.emit_to(window::LABEL, "donut:drag-ended", ());
            }
            None => {}
        }
    }

    pub fn start(app: AppHandle) {
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_millis(50));
            let handle = app.clone();
            // AppKit state is only read on the main thread.
            if app.run_on_main_thread(move || tick(&handle)).is_err() {
                break;
            }
        });
    }
}

#[cfg(target_os = "macos")]
pub use macos::start;

#[cfg(test)]
mod tests {
    use super::*;

    fn s(button_down: bool, option: bool, change_count: isize) -> Sample {
        Sample { button_down, option, change_count }
    }

    #[test]
    fn starts_once_and_survives_releasing_option() {
        let mut t = DragTracker::new(1);
        assert_eq!(t.step(s(true, true, 2)), Some(Signal::Start));
        assert_eq!(t.step(s(true, false, 2)), None);
        assert_eq!(t.step(s(false, false, 2)), Some(Signal::End));
    }

    #[test]
    fn option_pressed_mid_drag_starts() {
        let mut t = DragTracker::new(1);
        assert_eq!(t.step(s(true, false, 2)), None);
        assert_eq!(t.step(s(true, true, 2)), Some(Signal::Start));
    }

    #[test]
    fn option_drag_without_new_pasteboard_content_is_ignored() {
        let mut t = DragTracker::new(1);
        assert_eq!(t.step(s(true, true, 1)), None);
        // a finished drag must not count for the next one
        t.step(s(true, false, 2));
        t.step(s(false, false, 2));
        assert_eq!(t.step(s(true, true, 2)), None);
    }
}
