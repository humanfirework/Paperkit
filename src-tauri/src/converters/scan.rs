//! Lightweight filesystem helpers for the frontend:
//! - `collect_image_files`: expand dropped/picked paths (files or whole
//!   folders, recursively) into a flat, de-duplicated, deterministically
//!   ordered list of supported images with real file sizes.
//! - `stat_file_sizes`: fill in real sizes for files the frontend only knows
//!   by path (e.g. files added through a drag-and-drop or a dialog).
//!
//! Doing the walk in Rust avoids relying on the fs-plugin's scope rules,
//! which do not cover arbitrary user folders on Windows.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;

/// Extensions accepted by the image converter / compressor (must stay in sync
/// with `IMAGE_EXT_RE` on the frontend).
pub const IMAGE_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "bmp", "gif", "ico", "tif", "tiff", "avif",
];

/// Hard limits so dropping `C:\` by accident can never freeze the app.
pub const MAX_SCANNED_FILES: usize = 5000;
const MAX_DEPTH: usize = 12;

/// One file discovered by [`collect_image_files`].
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ScannedFile {
    pub path: String,
    pub name: String,
    pub size: u64,
}

/// True when `path` has one of [`IMAGE_EXTENSIONS`] (case-insensitive).
pub fn is_image_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    let lower = ext.to_ascii_lowercase();
    IMAGE_EXTENSIONS.iter().any(|e| *e == lower)
}

/// Expand the given inputs into supported image files.
///
/// - A file is kept when its extension is a supported image type.
/// - A directory is walked recursively (sorted by name, hidden entries and
///   symlinked directories skipped, depth / count capped).
/// - Non-existent paths are ignored; duplicates are removed.
pub fn collect_image_files(inputs: &[PathBuf]) -> Vec<ScannedFile> {
    let mut out: Vec<ScannedFile> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for input in inputs {
        collect_one(input, 0, &mut out, &mut seen);
        if out.len() >= MAX_SCANNED_FILES {
            break;
        }
    }
    out.truncate(MAX_SCANNED_FILES);
    out
}

fn push_file(path: &Path, out: &mut Vec<ScannedFile>, seen: &mut HashSet<String>) {
    if out.len() >= MAX_SCANNED_FILES {
        return;
    }
    let key = path.to_string_lossy().to_ascii_lowercase();
    if !seen.insert(key) {
        return;
    }
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let size = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    out.push(ScannedFile {
        path: path.to_string_lossy().into_owned(),
        name,
        size,
    });
}

fn collect_one(
    path: &Path,
    depth: usize,
    out: &mut Vec<ScannedFile>,
    seen: &mut HashSet<String>,
) {
    if out.len() >= MAX_SCANNED_FILES || depth > MAX_DEPTH {
        return;
    }
    let Ok(meta) = std::fs::metadata(path) else {
        return;
    };
    if meta.is_file() {
        if is_image_path(path) {
            push_file(path, out, seen);
        }
        return;
    }
    if !meta.is_dir() {
        return;
    }
    let Ok(read_dir) = std::fs::read_dir(path) else {
        return;
    };
    let mut entries: Vec<PathBuf> = read_dir
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .map(|n| {
                    let name = n.to_string_lossy();
                    !name.starts_with('.')
                })
                .unwrap_or(false)
        })
        .collect();
    entries.sort_by(|a, b| {
        a.file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_ascii_lowercase()
            .cmp(
                &b.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_ascii_lowercase(),
            )
    });
    for entry in entries {
        if out.len() >= MAX_SCANNED_FILES {
            return;
        }
        // `symlink_metadata` avoids following symlinks (no cycles).
        let Ok(link_meta) = std::fs::symlink_metadata(&entry) else {
            continue;
        };
        if link_meta.file_type().is_symlink() {
            continue;
        }
        if link_meta.is_dir() {
            collect_one(&entry, depth + 1, out, seen);
        } else if link_meta.is_file() && is_image_path(&entry) {
            push_file(&entry, out, seen);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tempdir(tag: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("paperkit-scan-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn expands_folders_recursively_and_filters_extensions() {
        let dir = tempdir("walk");
        std::fs::write(dir.join("b.PNG"), vec![0u8; 10]).unwrap();
        std::fs::write(dir.join("a.txt"), b"not an image").unwrap();
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::write(dir.join("sub").join("c.JpEg"), vec![0u8; 7]).unwrap();
        std::fs::create_dir_all(dir.join("sub").join("deep")).unwrap();
        std::fs::write(dir.join("sub").join("deep").join("d.webp"), vec![0u8; 3]).unwrap();
        std::fs::write(dir.join(".hidden.png"), vec![0u8; 1]).unwrap();

        let files = collect_image_files(&[dir.clone()]);
        let names: Vec<&str> = files.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, vec!["b.PNG", "c.JpEg", "d.webp"]);
        assert_eq!(files[0].size, 10);
        assert_eq!(files[1].size, 7);
        assert_eq!(files[2].size, 3);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_plain_files_dedupes_and_skips_missing() {
        let dir = tempdir("files");
        let a = dir.join("a.png");
        let b = dir.join("b.gif");
        let txt = dir.join("c.txt");
        std::fs::write(&a, vec![0u8; 4]).unwrap();
        std::fs::write(&b, vec![0u8; 5]).unwrap();
        std::fs::write(&txt, b"x").unwrap();

        let missing = dir.join("missing.png");
        let files = collect_image_files(&[a.clone(), txt, missing, a.clone(), b.clone()]);
        let names: Vec<&str> = files.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, vec!["a.png", "b.gif"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn detects_supported_extensions_case_insensitively() {
        assert!(is_image_path(Path::new("x/y/Photo.JPG")));
        assert!(is_image_path(Path::new("a.avif")));
        assert!(!is_image_path(Path::new("a.ncm")));
        assert!(!is_image_path(Path::new("noext")));
    }
}