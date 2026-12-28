pub mod drag_watch;
pub mod naming;
pub mod window;

use std::sync::atomic::AtomicBool;

/// Toggled from the menu bar.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub static ENABLED: AtomicBool = AtomicBool::new(true);

#[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        window::create(app)?;
        drag_watch::start(app.handle().clone());
    }
    Ok(())
}

#[tauri::command]
#[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
pub async fn donut_hide(app: tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || window::hide(&handle));
    }
}
