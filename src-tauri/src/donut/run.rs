//! Processes one file dropped on the donut.

use std::path::Path;

use serde::Serialize;

use crate::compressor::{compress_image_bytes, CompressionOptions};

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum FileResult {
    Saved { output: String, saved_bytes: i64 },
    NotSmaller,
}

pub fn process_file(
    path: &Path,
    options: &CompressionOptions,
    skip_if_not_smaller: bool,
) -> Result<FileResult, String> {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let fail = |e: String| format!("{name}: {e}");
    let bytes = std::fs::read(path).map_err(|e| fail(e.to_string()))?;
    let out = compress_image_bytes(&bytes, name, options, None).map_err(fail)?;
    if skip_if_not_smaller && out.bytes.len() >= bytes.len() {
        return Ok(FileResult::NotSmaller);
    }
    let written = super::naming::write_new(path, &out.meta.extension, &out.bytes)
        .map_err(|e| fail(e.to_string()))?;
    Ok(FileResult::Saved {
        output: written.display().to_string(),
        saved_bytes: out.meta.saved_bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("crisppress-run-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn png(dir: &std::path::Path, side: u32) -> PathBuf {
        let path = dir.join("x.png");
        image::RgbImage::from_fn(side, side, |x, y| image::Rgb([x as u8, y as u8, 7]))
            .save(&path)
            .unwrap();
        path
    }

    fn options(format: &str) -> CompressionOptions {
        serde_json::from_value(serde_json::json!({
            "format": format, "preset": "balanced", "quality": 82
        }))
        .unwrap()
    }

    #[test]
    fn converts_next_to_source() {
        let dir = temp_dir("convert");
        let src = png(&dir, 64);
        let before = std::fs::read(&src).unwrap();
        let result = process_file(&src, &options("webp"), false).unwrap();
        assert!(matches!(result, FileResult::Saved { .. }));
        assert!(dir.join("x-crisp.webp").exists());
        assert_eq!(std::fs::read(&src).unwrap(), before);
    }

    #[test]
    fn not_smaller_writes_nothing() {
        let dir = temp_dir("small");
        let src = png(&dir, 1);
        let result = process_file(&src, &options("png"), true).unwrap();
        assert_eq!(result, FileResult::NotSmaller);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
    }

    #[test]
    fn folder_and_missing_file_fail() {
        let dir = temp_dir("fail");
        let folder = dir.join("album.png");
        std::fs::create_dir(&folder).unwrap();
        let err = process_file(&folder, &options("png"), false).unwrap_err();
        assert!(err.contains("album.png"), "{err}");
        let err = process_file(&dir.join("gone.png"), &options("png"), false).unwrap_err();
        assert!(err.contains("gone.png"), "{err}");
    }
}
