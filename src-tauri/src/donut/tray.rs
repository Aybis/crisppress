//! Menu bar icon and the remembered "Donut enabled" switch.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::path::Path;

const FILE: &str = "donut.json";

/// On unless the user switched it off; an unreadable file counts as on.
pub fn load_enabled(dir: &Path) -> bool {
    std::fs::read(dir.join(FILE))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .and_then(|json| json["enabled"].as_bool())
        .unwrap_or(true)
}

pub fn save_enabled(dir: &Path, on: bool) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    std::fs::write(dir.join(FILE), serde_json::json!({ "enabled": on }).to_string())
}

#[cfg(target_os = "macos")]
mod macos {
    use std::sync::atomic::Ordering;

    use tauri::menu::{CheckMenuItem, Menu, MenuItem};
    use tauri::tray::TrayIconBuilder;
    use tauri::{AppHandle, Manager, WindowEvent};

    use super::{load_enabled, save_enabled};
    use crate::donut::ENABLED;

    pub fn show_main(app: &AppHandle) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }

    pub fn create(app: &tauri::App) -> tauri::Result<()> {
        let config_dir = app.path().app_config_dir()?;
        ENABLED.store(load_enabled(&config_dir), Ordering::Relaxed);

        let open = MenuItem::with_id(app, "open", "Open CrispPress", true, None::<&str>)?;
        let enabled = CheckMenuItem::with_id(
            app,
            "enabled",
            "Donut enabled",
            true,
            ENABLED.load(Ordering::Relaxed),
            None::<&str>,
        )?;
        let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&open, &enabled, &quit])?;

        let mut tray = TrayIconBuilder::new()
            .menu(&menu)
            .tooltip("CrispPress")
            .on_menu_event(move |app, event| match event.id().as_ref() {
                "open" => show_main(app),
                "enabled" => {
                    let on = enabled.is_checked().unwrap_or(true);
                    ENABLED.store(on, Ordering::Relaxed);
                    if let Err(e) = save_enabled(&config_dir, on) {
                        eprintln!("donut: could not save the setting: {e}");
                    }
                }
                "quit" => app.exit(0),
                _ => {}
            });
        if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
        tray.build(app)?;

        // Closing the main window hides it, so the donut keeps working.
        if let Some(window) = app.get_webview_window("main") {
            let handle = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = handle.hide();
                }
            });
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
pub use macos::{create, show_main};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enabled_flag_is_remembered_and_defaults_to_on() {
        let dir = std::env::temp_dir().join(format!("crisppress-tray-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert!(load_enabled(&dir));
        save_enabled(&dir, false).unwrap(); // also creates the folder
        assert!(!load_enabled(&dir));
        std::fs::write(dir.join("donut.json"), "not json").unwrap();
        assert!(load_enabled(&dir));
    }
}
