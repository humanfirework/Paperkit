//! Archive compression/extraction (ZIP AES-256, 7z, TAR).
//!
//! Implements Task 0.6. Backed by:
//! - `zip` (with `aes-crypto` feature) for ZIP with AES-256 encryption
//! - `sevenz-rust` (with `aes256` feature) for 7z with its own AES
//! - `tar` + `flate2` for TAR and `.tar.gz`
//!
//! API notes on AES encryption in the `zip` 2.x crate:
//! `SimpleFileOptions` is a type alias for `FileOptions<'static, ()>`. Calling
//! `with_aes_encryption(mode, password)` returns a `FileOptions<'_, ()>` that
//! *borrows* the password string, so encrypted options cannot be stored behind a
//! `&SimpleFileOptions` parameter. We therefore thread `Option<&str>` through the
//! ZIP helpers and rebuild the options per entry via `build_zip_options`.

use std::fs::File;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;
use zip::write::{FileOptions, SimpleFileOptions, ZipWriter};
use zip::CompressionMethod::Deflated;
use zip::AesMode;
use zip::result::ZipError;
use zip::ZipArchive;

/// Error code embedded in error messages when an archive password is wrong or
/// the archive is corrupted. The frontend matches this substring to render a
/// friendly, retryable error card (see 阶段 6 / Task 6.3).
pub const PASSWORD_WRONG_ERROR: &str = "PASSWORD_WRONG";

#[derive(Debug, Clone, Deserialize)]
pub struct CompressOptions {
    /// `"zip"` | `"7z"` | `"tar"` | `"tar.gz"` (also accepts `"tgz"`).
    pub format: String,
    /// AES-256 for ZIP; 7z uses its own AES-256-SHA-256. Ignored for TAR.
    pub password: Option<String>,
    /// 0-9 compression level, default 6. Currently advisory (crate defaults).
    pub level: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ExtractOptions {
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CompressResult {
    pub output: String,
    pub file_count: usize,
    pub total_size: u64,
    pub compressed_size: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExtractResult {
    pub output_dir: String,
    pub file_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArchiveEntry {
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

/// Compress files/dirs into an archive. Dispatches on `opts.format`.
pub fn compress(
    inputs: &[PathBuf],
    output: &Path,
    opts: &CompressOptions,
) -> anyhow::Result<CompressResult> {
    if inputs.is_empty() {
        anyhow::bail!("no input paths provided for compression");
    }
    match opts.format.as_str() {
        "zip" => compress_zip(inputs, output, opts),
        "7z" => compress_7z(inputs, output, opts),
        "tar" => compress_tar(inputs, output, opts, false),
        "tar.gz" | "tgz" => compress_tar(inputs, output, opts, true),
        _ => anyhow::bail!("unsupported archive format: {}", opts.format),
    }
}

/// Extract an archive to a directory. Format is detected from the file
/// extension (`.zip`, `.7z`, `.tar`, `.tar.gz`/`.tgz`).
pub fn extract(
    archive_path: &Path,
    output_dir: &Path,
    opts: &ExtractOptions,
) -> anyhow::Result<ExtractResult> {
    match detect_format(archive_path) {
        Some(fmt) => match fmt.as_str() {
            "zip" => extract_zip(archive_path, output_dir, opts),
            "7z" => extract_7z(archive_path, output_dir, opts),
            "tar" => extract_tar(archive_path, output_dir, opts, false),
            "tar.gz" => extract_tar(archive_path, output_dir, opts, true),
            other => anyhow::bail!("unsupported archive format: {}", other),
        },
        None => anyhow::bail!(
            "cannot infer archive format from extension: {}",
            archive_path.display()
        ),
    }
}

/// List archive contents without extracting.
pub fn list_contents(
    archive_path: &Path,
    password: Option<&str>,
) -> anyhow::Result<Vec<ArchiveEntry>> {
    match detect_format(archive_path) {
        Some(fmt) => match fmt.as_str() {
            "zip" => list_zip(archive_path, password),
            "7z" => list_7z(archive_path, password),
            "tar" => list_tar(archive_path, false),
            "tar.gz" => list_tar(archive_path, true),
            other => anyhow::bail!("unsupported archive format: {}", other),
        },
        None => anyhow::bail!(
            "cannot infer archive format from extension: {}",
            archive_path.display()
        ),
    }
}

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------

fn compress_zip(
    inputs: &[PathBuf],
    output: &Path,
    opts: &CompressOptions,
) -> anyhow::Result<CompressResult> {
    let file = File::create(output)?;
    let mut zip = ZipWriter::new(file);
    let pwd = opts.password.as_deref().filter(|p| !p.is_empty());

    for input in inputs {
        if input.is_dir() {
            add_dir_to_zip(&mut zip, input, pwd)?;
        } else {
            let name = input
                .file_name()
                .ok_or_else(|| anyhow::anyhow!("invalid input path: {}", input.display()))?
                .to_string_lossy()
                .to_string();
            add_file_to_zip(&mut zip, input, &name, pwd)?;
        }
    }
    zip.finish()?;

    let (file_count, total_size) = count_inputs(inputs);
    let compressed_size = std::fs::metadata(output)?.len();
    Ok(CompressResult {
        output: output.to_string_lossy().to_string(),
        file_count,
        total_size,
        compressed_size,
    })
}

/// Build per-entry ZIP file options, optionally enabling AES-256 encryption.
///
/// `with_aes_encryption` borrows the password, so the returned options share the
/// lifetime of the `password` argument and must be rebuilt for each entry.
fn build_zip_options<'a>(password: Option<&'a str>) -> FileOptions<'a, ()> {
    let base = SimpleFileOptions::default()
        .compression_method(Deflated)
        .unix_permissions(0o644);
    match password {
        Some(pwd) => base.with_aes_encryption(AesMode::Aes256, pwd),
        None => base,
    }
}

fn add_dir_to_zip(
    zip: &mut ZipWriter<File>,
    dir: &Path,
    password: Option<&str>,
) -> anyhow::Result<()> {
    // Strip the directory's parent so the directory's own name becomes the
    // top-level folder inside the archive (mirrors `tar::append_dir_all`).
    let base = dir.parent().unwrap_or(dir);
    for entry in WalkDir::new(dir) {
        let entry = entry?;
        let path = entry.path();
        let name = path.strip_prefix(base)?;
        let name_str = name.to_string_lossy();
        if name_str.is_empty() {
            continue;
        }
        let options = build_zip_options(password);
        if path.is_dir() {
            zip.add_directory(format!("{}/", name_str), options)?;
        } else {
            zip.start_file(name_str.into_owned(), options)?;
            let mut f = File::open(path)?;
            std::io::copy(&mut f, zip)?;
        }
    }
    Ok(())
}

fn add_file_to_zip(
    zip: &mut ZipWriter<File>,
    file: &Path,
    name: &str,
    password: Option<&str>,
) -> anyhow::Result<()> {
    let options = build_zip_options(password);
    zip.start_file(name.to_string(), options)?;
    let mut f = File::open(file)?;
    std::io::copy(&mut f, zip)?;
    Ok(())
}

fn extract_zip(
    archive_path: &Path,
    output_dir: &Path,
    opts: &ExtractOptions,
) -> anyhow::Result<ExtractResult> {
    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file)?;
    let pwd = opts.password.as_deref().filter(|p| !p.is_empty());
    let pwd_bytes = pwd.map(|s| s.as_bytes());

    std::fs::create_dir_all(output_dir)?;
    let mut file_count = 0usize;

    for i in 0..archive.len() {
        let entry_result = match pwd_bytes {
            Some(pwd) => archive.by_index_decrypt(i, pwd),
            None => archive.by_index(i),
        };
        let mut entry = entry_result.map_err(map_zip_password_error)?;
        let name = entry.name().to_string();
        let rel = sanitize_archive_path(&name)?;
        let outpath = output_dir.join(&rel);
        if entry.is_dir() {
            std::fs::create_dir_all(&outpath)?;
        } else {
            if let Some(parent) = outpath.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut outfile = File::create(&outpath)?;
            std::io::copy(&mut entry, &mut outfile)?;
            file_count += 1;
        }
    }

    Ok(ExtractResult {
        output_dir: output_dir.to_string_lossy().to_string(),
        file_count,
    })
}

fn list_zip(archive_path: &Path, _password: Option<&str>) -> anyhow::Result<Vec<ArchiveEntry>> {
    // `by_index_raw` reads entry metadata without decrypting content; ZIP AES
    // does not encrypt names/sizes, so the password is not needed for listing.
    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file)?;
    let mut entries = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index_raw(i)?;
        entries.push(ArchiveEntry {
            name: entry.name().to_string(),
            size: entry.size(),
            is_dir: entry.is_dir(),
        });
    }
    Ok(entries)
}

/// Map ZIP decryption errors to our `PASSWORD_WRONG` code so the frontend can
/// render a retryable error card. Both a wrong password (`InvalidPassword`) and
/// a missing password on an encrypted entry (`PASSWORD_REQUIRED`) are treated as
/// password failures from the user's perspective.
fn map_zip_password_error(e: ZipError) -> anyhow::Error {
    match e {
        ZipError::InvalidPassword
        | ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => {
            anyhow::anyhow!("{}: 密码错误或文件损坏", PASSWORD_WRONG_ERROR)
        }
        other => anyhow::Error::from(other),
    }
}

// ---------------------------------------------------------------------------
// 7z (sevenz-rust)
// ---------------------------------------------------------------------------

fn compress_7z(
    inputs: &[PathBuf],
    output: &Path,
    opts: &CompressOptions,
) -> anyhow::Result<CompressResult> {
    let pwd = opts.password.as_deref().filter(|p| !p.is_empty());

    // `sevenz-rust`'s compress helpers take a single source path. For multiple
    // inputs we stage them into a unique temp dir, then compress that dir. The
    // staged dir is held at the outer scope so `single_src` can borrow it.
    let staged_dir: Option<PathBuf> = if inputs.len() == 1 {
        None
    } else {
        let tmp = std::env::temp_dir().join(format!("mediaforge-7z-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp)?;
        for input in inputs {
            let name = input.file_name().ok_or_else(|| {
                anyhow::anyhow!("invalid input path: {}", input.display())
            })?;
            copy_path(input, &tmp.join(name))?;
        }
        Some(tmp)
    };
    let single_src: &Path = match &staged_dir {
        Some(t) => t.as_path(),
        None => &inputs[0],
    };

    let result = match pwd {
        Some(pwd) => sevenz_rust::compress_to_path_encrypted(
            single_src,
            output,
            sevenz_rust::Password::from(pwd),
        ),
        None => sevenz_rust::compress_to_path(single_src, output),
    };
    result.map_err(map_7z_error)?;

    // Clean up the staging directory, if any (best-effort).
    if let Some(tmp) = &staged_dir {
        let _ = std::fs::remove_dir_all(tmp);
    }

    let (file_count, total_size) = count_inputs(inputs);
    let compressed_size = std::fs::metadata(output)?.len();
    Ok(CompressResult {
        output: output.to_string_lossy().to_string(),
        file_count,
        total_size,
        compressed_size,
    })
}

fn extract_7z(
    archive_path: &Path,
    output_dir: &Path,
    opts: &ExtractOptions,
) -> anyhow::Result<ExtractResult> {
    std::fs::create_dir_all(output_dir)?;
    let pwd = opts.password.as_deref().filter(|p| !p.is_empty());

    let result = match pwd {
        Some(pwd) => sevenz_rust::decompress_file_with_password(
            archive_path,
            output_dir,
            sevenz_rust::Password::from(pwd),
        ),
        None => sevenz_rust::decompress_file(archive_path, output_dir),
    };
    result.map_err(map_7z_error)?;

    let file_count = count_dir_files(output_dir);
    Ok(ExtractResult {
        output_dir: output_dir.to_string_lossy().to_string(),
        file_count,
    })
}

fn list_7z(archive_path: &Path, password: Option<&str>) -> anyhow::Result<Vec<ArchiveEntry>> {
    let pwd = password.filter(|p| !p.is_empty());
    let archive = match pwd {
        Some(pwd) => {
            let p = sevenz_rust::Password::from(pwd);
            sevenz_rust::Archive::open_with_password(archive_path, &p)
        }
        None => sevenz_rust::Archive::open(archive_path),
    }
    .map_err(map_7z_error)?;

    let mut entries = Vec::with_capacity(archive.files.len());
    for f in &archive.files {
        entries.push(ArchiveEntry {
            name: f.name().to_string(),
            size: f.size(),
            is_dir: f.is_directory(),
        });
    }
    Ok(entries)
}

/// Map sevenz-rust errors to our `PASSWORD_WRONG` code when they look like
/// password failures. sevenz-rust surfaces these as `PasswordRequired` (no
/// password given for an encrypted archive) or `MaybeBadPassword` (wrong
/// password during decryption).
fn map_7z_error(e: sevenz_rust::Error) -> anyhow::Error {
    use sevenz_rust::Error;
    match e {
        Error::PasswordRequired | Error::MaybeBadPassword(_) => {
            anyhow::anyhow!("{}: 密码错误或文件损坏", PASSWORD_WRONG_ERROR)
        }
        other => anyhow::Error::from(other),
    }
}

// ---------------------------------------------------------------------------
// TAR / TAR.GZ
// ---------------------------------------------------------------------------

fn compress_tar(
    inputs: &[PathBuf],
    output: &Path,
    _opts: &CompressOptions,
    gzipped: bool,
) -> anyhow::Result<CompressResult> {
    let file = File::create(output)?;
    if gzipped {
        let enc = flate2::write::GzEncoder::new(file, flate2::Compression::default());
        let mut builder = tar::Builder::new(enc);
        append_inputs_to_tar(&mut builder, inputs)?;
        builder.finish()?;
        let enc = builder.into_inner()?;
        enc.finish()?;
    } else {
        let mut builder = tar::Builder::new(file);
        append_inputs_to_tar(&mut builder, inputs)?;
        builder.finish()?;
        let _ = builder.into_inner()?;
    }

    let (file_count, total_size) = count_inputs(inputs);
    let compressed_size = std::fs::metadata(output)?.len();
    Ok(CompressResult {
        output: output.to_string_lossy().to_string(),
        file_count,
        total_size,
        compressed_size,
    })
}

fn append_inputs_to_tar<W: Write>(
    builder: &mut tar::Builder<W>,
    inputs: &[PathBuf],
) -> anyhow::Result<()> {
    for input in inputs {
        let name = input.file_name().ok_or_else(|| {
            anyhow::anyhow!("invalid input path: {}", input.display())
        })?;
        if input.is_dir() {
            builder.append_dir_all(name, input)?;
        } else {
            let mut f = File::open(input)?;
            builder.append_file(name, &mut f)?;
        }
    }
    Ok(())
}

fn extract_tar(
    archive_path: &Path,
    output_dir: &Path,
    _opts: &ExtractOptions,
    gzipped: bool,
) -> anyhow::Result<ExtractResult> {
    std::fs::create_dir_all(output_dir)?;
    let file = File::open(archive_path)?;
    if gzipped {
        let dec = flate2::read::GzDecoder::new(file);
        let mut archive = tar::Archive::new(dec);
        archive.unpack(output_dir)?;
    } else {
        let mut archive = tar::Archive::new(file);
        archive.unpack(output_dir)?;
    }

    let file_count = count_dir_files(output_dir);
    Ok(ExtractResult {
        output_dir: output_dir.to_string_lossy().to_string(),
        file_count,
    })
}

fn list_tar(archive_path: &Path, gzipped: bool) -> anyhow::Result<Vec<ArchiveEntry>> {
    let file = File::open(archive_path)?;
    let mut entries = Vec::new();

    if gzipped {
        let dec = flate2::read::GzDecoder::new(file);
        let mut archive = tar::Archive::new(dec);
        collect_tar_entries(&mut archive, &mut entries)?;
    } else {
        let mut archive = tar::Archive::new(file);
        collect_tar_entries(&mut archive, &mut entries)?;
    }

    Ok(entries)
}

fn collect_tar_entries<R: Read>(
    archive: &mut tar::Archive<R>,
    entries: &mut Vec<ArchiveEntry>,
) -> anyhow::Result<()> {
    for entry in archive.entries()? {
        let entry = entry?;
        let name = entry.path()?.to_string_lossy().to_string();
        let is_dir = entry.header().entry_type().is_dir();
        let size = entry.size();
        entries.push(ArchiveEntry { name, size, is_dir });
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Infer archive format from the file extension. Returns `"zip"` | `"7z"` |
/// `"tar"` | `"tar.gz"`.
fn detect_format(path: &Path) -> Option<String> {
    let name = path.file_name()?.to_string_lossy().to_lowercase();
    if name.ends_with(".tar.gz") || name.ends_with(".tgz") {
        Some("tar.gz".to_string())
    } else if name.ends_with(".zip") {
        Some("zip".to_string())
    } else if name.ends_with(".7z") {
        Some("7z".to_string())
    } else if name.ends_with(".tar") {
        Some("tar".to_string())
    } else {
        None
    }
}

/// Recursively count files and total uncompressed size across the inputs.
fn count_inputs(inputs: &[PathBuf]) -> (usize, u64) {
    let mut count = 0usize;
    let mut total = 0u64;
    for input in inputs {
        if input.is_dir() {
            for entry in WalkDir::new(input) {
                let entry = match entry {
                    Ok(e) => e,
                    Err(_) => continue,
                };
                if entry.path().is_file() {
                    count += 1;
                    if let Ok(m) = entry.metadata() {
                        total += m.len();
                    }
                }
            }
        } else if input.is_file() {
            count += 1;
            if let Ok(m) = std::fs::metadata(input) {
                total += m.len();
            }
        }
    }
    (count, total)
}

/// Count regular files present under a directory (used for extract results).
fn count_dir_files(dir: &Path) -> usize {
    let mut count = 0usize;
    if !dir.exists() {
        return 0;
    }
    for entry in WalkDir::new(dir) {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if entry.path().is_file() {
            count += 1;
        }
    }
    count
}

/// Recursively copy a file or directory tree. Used to stage multiple inputs
/// for 7z compression.
fn copy_path(src: &Path, dest: &Path) -> std::io::Result<()> {
    if src.is_dir() {
        std::fs::create_dir_all(dest)?;
        for entry in std::fs::read_dir(src)? {
            let entry = entry?;
            copy_path(&entry.path(), &dest.join(entry.file_name()))?;
        }
    } else {
        if let Some(parent) = dest.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::copy(src, dest)?;
    }
    Ok(())
}

/// Reject archive entry paths that escape the output directory (zip-slip /
/// tar-slip). Only normal relative components are kept.
fn sanitize_archive_path(name: &str) -> anyhow::Result<PathBuf> {
    let p = Path::new(name);
    let mut clean = PathBuf::new();
    for component in p.components() {
        match component {
            Component::Normal(s) => clean.push(s),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                anyhow::bail!("unsafe archive entry path: {}", name);
            }
        }
    }
    Ok(clean)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_file(dir: &Path, name: &str, contents: &[u8]) -> PathBuf {
        let p = dir.join(name);
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(&p, contents).unwrap();
        p
    }

    struct TempDir(PathBuf);
    impl TempDir {
        fn new(prefix: &str) -> Self {
            let p = std::env::temp_dir().join(format!(
                "mediaforge-test-{}-{}",
                prefix,
                uuid::Uuid::new_v4()
            ));
            std::fs::create_dir_all(&p).unwrap();
            TempDir(p)
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn zip_no_password_roundtrip() {
        let src = TempDir::new("zip-src");
        let out = TempDir::new("zip-out");
        write_file(&src.0, "a.txt", b"hello");
        write_file(&src.0, "sub/b.txt", b"world");

        let archive = out.0.join("res.zip");
        let inputs = vec![src.0.join("a.txt"), src.0.join("sub")];
        let res = compress(
            &inputs,
            &archive,
            &CompressOptions {
                format: "zip".into(),
                password: None,
                level: None,
            },
        )
        .unwrap();
        assert!(archive.exists());
        assert_eq!(res.file_count, 2);

        let dest = TempDir::new("zip-extract");
        let er = extract(
            &archive,
            &dest.0,
            &ExtractOptions { password: None },
        )
        .unwrap();
        assert_eq!(er.file_count, 2);
        assert_eq!(std::fs::read(dest.0.join("a.txt")).unwrap(), b"hello");
        assert_eq!(std::fs::read(dest.0.join("sub/b.txt")).unwrap(), b"world");
    }

    #[test]
    fn zip_aes256_roundtrip() {
        let src = TempDir::new("zip-aes-src");
        let out = TempDir::new("zip-aes-out");
        write_file(&src.0, "secret.txt", b"top secret payload");

        let archive = out.0.join("enc.zip");
        let inputs = vec![src.0.join("secret.txt")];
        let res = compress(
            &inputs,
            &archive,
            &CompressOptions {
                format: "zip".into(),
                password: Some("p@ssw0rd".into()),
                level: None,
            },
        )
        .unwrap();
        assert!(archive.exists());
        assert_eq!(res.file_count, 1);

        let dest = TempDir::new("zip-aes-extract");
        let er = extract(
            &archive,
            &dest.0,
            &ExtractOptions {
                password: Some("p@ssw0rd".into()),
            },
        )
        .unwrap();
        assert_eq!(er.file_count, 1);
        assert_eq!(
            std::fs::read(dest.0.join("secret.txt")).unwrap(),
            b"top secret payload"
        );
    }

    #[test]
    fn zip_aes256_wrong_password_returns_password_wrong() {
        let src = TempDir::new("zip-wp-src");
        let out = TempDir::new("zip-wp-out");
        write_file(&src.0, "secret.txt", b"top secret payload");

        let archive = out.0.join("enc.zip");
        let inputs = vec![src.0.join("secret.txt")];
        compress(
            &inputs,
            &archive,
            &CompressOptions {
                format: "zip".into(),
                password: Some("correct".into()),
                level: None,
            },
        )
        .unwrap();

        let dest = TempDir::new("zip-wp-extract");
        let err = extract(
            &archive,
            &dest.0,
            &ExtractOptions {
                password: Some("wrong".into()),
            },
        )
        .unwrap_err();
        let msg = err.to_string();
        assert!(
            msg.contains(PASSWORD_WRONG_ERROR),
            "expected PASSWORD_WRONG in error, got: {}",
            msg
        );
    }

    #[test]
    fn zip_list_contents() {
        let src = TempDir::new("zip-list-src");
        let out = TempDir::new("zip-list-out");
        write_file(&src.0, "a.txt", b"hello");
        write_file(&src.0, "sub/b.txt", b"world");

        let archive = out.0.join("res.zip");
        let inputs = vec![src.0.clone()];
        compress(
            &inputs,
            &archive,
            &CompressOptions {
                format: "zip".into(),
                password: None,
                level: None,
            },
        )
        .unwrap();

        let entries = list_contents(&archive, None).unwrap();
        let names: Vec<_> = entries.iter().map(|e| e.name.as_str()).collect();
        assert!(names.iter().any(|n| n.ends_with("a.txt")), "names: {:?}", names);
        assert!(names.iter().any(|n| n.ends_with("b.txt")), "names: {:?}", names);
    }

    #[test]
    fn tar_roundtrip() {
        let src = TempDir::new("tar-src");
        let out = TempDir::new("tar-out");
        write_file(&src.0, "a.txt", b"tar hello");
        write_file(&src.0, "sub/b.txt", b"tar world");

        for (fmt, ext) in [("tar", "tar"), ("tar.gz", "tar.gz")] {
            let archive = out.0.join(format!("res.{}", ext));
            let inputs = vec![src.0.clone()];
            let res = compress(
                &inputs,
                &archive,
                &CompressOptions {
                    format: fmt.into(),
                    password: None,
                    level: None,
                },
            )
            .unwrap();
            assert!(archive.exists());
            assert_eq!(res.file_count, 2);

            let dest = TempDir::new(&format!("{}-extract", fmt));
            let er = extract(
                &archive,
                &dest.0,
                &ExtractOptions { password: None },
            )
            .unwrap();
            assert_eq!(er.file_count, 2);

            let names = list_contents(&archive, None).unwrap();
            assert!(!names.is_empty());
        }
    }

    #[test]
    fn zip_slip_entry_is_rejected() {
        let out = TempDir::new("zip-slip-out");
        // Craft a minimal zip with a "../escape.txt" entry name via the writer.
        let archive = out.0.join("slip.zip");
        let mut zip = ZipWriter::new(File::create(&archive).unwrap());
        let opts = SimpleFileOptions::default();
        zip.start_file("../escape.txt", opts).unwrap();
        zip.write_all(b"evil").unwrap();
        zip.finish().unwrap();

        let dest = TempDir::new("zip-slip-extract");
        let err = extract(&archive, &dest.0, &ExtractOptions { password: None }).unwrap_err();
        assert!(err.to_string().contains("unsafe archive entry path"));
    }
}
