//! Writes donut output next to the source without ever overwriting a file.

use std::fs::OpenOptions;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// Saves as `name-crisp.ext`, then `name-crisp 2.ext` and so on.
pub fn write_new(source: &Path, ext: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    let stem = source
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "file has no name"))?;
    for n in 1u32.. {
        let suffix = if n == 1 { String::new() } else { format!(" {n}") };
        let path = source.with_file_name(format!("{stem}-crisp{suffix}.{ext}"));
        // create_new makes the existence check and the creation one step.
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if let Err(e) = file.write_all(bytes) {
                    let _ = std::fs::remove_file(&path);
                    return Err(e);
                }
                return Ok(path);
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    unreachable!("ran out of file numbers")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("crisppress-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn numbers_instead_of_overwriting() {
        let dir = temp_dir("numbers");
        let src = dir.join("foto.jpg");
        assert_eq!(write_new(&src, "jpg", b"a").unwrap(), dir.join("foto-crisp.jpg"));
        assert_eq!(write_new(&src, "jpg", b"b").unwrap(), dir.join("foto-crisp 2.jpg"));
        assert_eq!(std::fs::read(dir.join("foto-crisp.jpg")).unwrap(), b"a");
    }

    #[test]
    fn keeps_inner_dots() {
        let dir = temp_dir("dots");
        assert_eq!(
            write_new(&dir.join("a.b.png"), "webp", b"x").unwrap(),
            dir.join("a.b-crisp.webp")
        );
    }

    #[test]
    fn missing_folder_is_an_error() {
        assert!(write_new(Path::new("/no/such/dir/a.png"), "png", b"x").is_err());
    }
}
