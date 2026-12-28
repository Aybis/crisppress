mod compressor;
mod donut;
mod pdf_writer;
mod photo;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::Serialize;

use compressor::{
    build_combined_pdf, compress_image_bytes, CompressionMeta, CompressionOptions,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CompressCommandResponse {
    data_base64: String,
    meta: CompressionMeta,
}

#[tauri::command]
async fn compress_image(
    data_base64: String,
    filename: String,
    options: CompressionOptions,
    original_size_override: Option<usize>,
) -> Result<CompressCommandResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let raw_bytes = BASE64
            .decode(data_base64.as_bytes())
            .map_err(|e| format!("Failed to decode input bytes: {e}"))?;
        let out = compress_image_bytes(&raw_bytes, &filename, &options, original_size_override)?;
        Ok(CompressCommandResponse {
            data_base64: BASE64.encode(&out.bytes),
            meta: out.meta,
        })
    })
    .await
    .map_err(|e| format!("Worker task error: {e}"))?
}

#[tauri::command]
async fn export_combined_pdf(images_base64: Vec<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut raw_images = Vec::with_capacity(images_base64.len());
        for b64 in images_base64 {
            let bytes = BASE64
                .decode(b64.as_bytes())
                .map_err(|e| format!("Invalid image data: {e}"))?;
            raw_images.push(bytes);
        }
        let pdf_bytes = build_combined_pdf(&raw_images)?;
        Ok(BASE64.encode(&pdf_bytes))
    })
    .await
    .map_err(|e| format!("PDF task error: {e}"))?
}

#[tauri::command]
async fn save_file_bytes(path: String, data_base64: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = BASE64
            .decode(data_base64.as_bytes())
            .map_err(|e| format!("Failed to decode file bytes: {e}"))?;
        std::fs::write(&path, bytes).map_err(|e| format!("Failed to write file: {e}"))
    })
    .await
    .map_err(|e| format!("Save task error: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_nspanel::init());

    builder
        .setup(|app| {
            donut::setup(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            compress_image,
            export_combined_pdf,
            save_file_bytes,
            donut::donut_hide,
            donut::donut_process_file
        ])
        .build(tauri::generate_context!())
        .expect("error while running CrispPress desktop application")
        .run(|_app, _event| {
            // Clicking the Dock icon brings the hidden window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                donut::tray::show_main(_app);
            }
        });
}
