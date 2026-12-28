//! The donut panel: creation and placement.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

/// Top-left of a `size` box centred on `cursor`, kept inside `area` (x, y, width, height).
pub fn clamp_origin(cursor: (f64, f64), size: (f64, f64), area: (f64, f64, f64, f64)) -> (f64, f64) {
    let fit = |c: f64, s: f64, start: f64, len: f64| (c - s / 2.0).min(start + len - s).max(start);
    (
        fit(cursor.0, size.0, area.0, area.2),
        fit(cursor.1, size.1, area.1, area.3),
    )
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2_app_kit::{NSEvent, NSScreen};
    use objc2_foundation::{MainThreadMarker, NSPoint};
    use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};
    use tauri_nspanel::{CollectionBehavior, ManagerExt, PanelLevel, StyleMask, WebviewWindowExt};

    use super::{clamp_origin, LABEL};

    // The macro imports AppKit names, so it gets its own module.
    mod panel {
        tauri_nspanel::tauri_panel! {
            panel!(DonutPanel {
                config: {
                    can_become_key_window: false,
                    can_become_main_window: false,
                    is_floating_panel: true
                }
            })
        }
    }

    const SIZE: f64 = 320.0;

    pub fn create(app: &tauri::App) -> tauri::Result<()> {
        let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("donut.html".into()))
            .inner_size(SIZE, SIZE)
            .transparent(true)
            .decorations(false)
            .always_on_top(true)
            .focused(false)
            .focusable(false)
            .shadow(false)
            .resizable(false)
            .skip_taskbar(true)
            .accept_first_mouse(true)
            .visible_on_all_workspaces(true)
            .visible(false)
            .build()?;

        let panel = window.to_panel::<panel::DonutPanel>()?;
        panel.set_level(PanelLevel::Status.value());
        if let Err(e) = panel.set_style_mask(StyleMask::empty().nonactivating_panel().into()) {
            eprintln!("donut: style mask rejected: {e}");
        }
        // Lets the panel appear over full-screen apps.
        panel.set_collection_behavior(
            CollectionBehavior::new()
                .can_join_all_spaces()
                .full_screen_auxiliary()
                .into(),
        );
        Ok(())
    }

    /// Main thread only. Works in AppKit points so mixed-scale screens agree.
    pub fn show_at_cursor(app: &AppHandle) {
        let (Ok(panel), Some(mtm)) = (app.get_webview_panel(LABEL), MainThreadMarker::new()) else {
            return;
        };
        let cursor = NSEvent::mouseLocation();
        let screen = NSScreen::screens(mtm).iter().map(|s| s.frame()).find(|f| {
            cursor.x >= f.origin.x
                && cursor.x <= f.origin.x + f.size.width
                && cursor.y >= f.origin.y
                && cursor.y <= f.origin.y + f.size.height
        });
        if let Some(f) = screen {
            let size = panel.as_panel().frame().size;
            let (x, y) = clamp_origin(
                (cursor.x, cursor.y),
                (size.width, size.height),
                (f.origin.x, f.origin.y, f.size.width, f.size.height),
            );
            panel.as_panel().setFrameOrigin(NSPoint::new(x, y));
        }
        panel.show();
    }

    pub fn hide(app: &AppHandle) {
        if let Ok(panel) = app.get_webview_panel(LABEL) {
            panel.hide();
        }
    }
}

#[cfg(target_os = "macos")]
pub use macos::{create, hide, show_at_cursor};

pub const LABEL: &str = "donut";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_is_centred_then_kept_on_screen() {
        let area = (1440.0, 0.0, 1920.0, 1080.0);
        assert_eq!(clamp_origin((2000.0, 500.0), (320.0, 320.0), area), (1840.0, 340.0));
        assert_eq!(clamp_origin((1441.0, 1079.0), (320.0, 320.0), area), (1440.0, 760.0));
    }
}
