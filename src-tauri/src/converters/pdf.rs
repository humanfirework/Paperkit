//! PDF tools — merge/split/compress via `lopdf`, image-to-PDF via `printpdf`.
//!
//! PDF→image is NOT implemented (`pdfium-render` was omitted due to its binary
//! dependency); `pdf_to_images` returns an error with a TODO.
//!
//! ## Limitations
//!
//! - `merge_pdfs`: copies all objects from each source document and rebuilds a
//!   flat page tree. Works for the common case (text + images + fonts). Complex
//!   PDFs with deeply nested page trees, encrypted streams, or shared resources
//!   across page tree nodes may produce suboptimal results. For production use,
//!   consider `pdfium-render` or `mupdf`.
//! - `split_pdf`: clones the whole document and deletes all other pages via
//!   `lopdf::Document::delete_pages`. Orphaned resource objects from deleted
//!   pages are retained (harmless but increases file size).
//! - `compress_pdf`: `lopdf::Document::compress()` re-compresses uncompressed
//!   streams using FlateDecode. It does NOT recompress or downsample images, so
//!   size reductions are limited to uncompressed content streams.

use std::collections::HashMap;
use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use lopdf::{Dictionary, Document, Object, ObjectId};
use printpdf::{ColorBits, ColorSpace, Image, ImageTransform, ImageXObject, Mm, PdfDocument, Px};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct PdfResult {
    pub output: String,
    pub page_count: usize,
}

/// Recursively remap `Object::Reference` IDs in `obj` using `id_map`.
fn remap_references(obj: &mut Object, id_map: &HashMap<ObjectId, ObjectId>) {
    match obj {
        Object::Reference(ref mut id) => {
            if let Some(&new_id) = id_map.get(id) {
                *id = new_id;
            }
        }
        Object::Array(ref mut arr) => {
            for item in arr.iter_mut() {
                remap_references(item, id_map);
            }
        }
        Object::Dictionary(ref mut dict) => {
            for (_, v) in dict.iter_mut() {
                remap_references(v, id_map);
            }
        }
        Object::Stream(ref mut stream) => {
            for (_, v) in stream.dict.iter_mut() {
                remap_references(v, id_map);
            }
        }
        _ => {}
    }
}

/// Copy all objects from `src` into `dest`, remapping indirect references.
///
/// Returns a map from source `ObjectId` to the newly allocated `ObjectId` in
/// `dest`. The source document is left unchanged.
fn copy_all_objects(dest: &mut Document, src: &Document) -> HashMap<ObjectId, ObjectId> {
    let mut id_map: HashMap<ObjectId, ObjectId> = HashMap::new();

    // Pass 1: allocate new IDs in `dest` (without inserting objects yet) so we
    // can build the full mapping before remapping any references.
    for &src_id in src.objects.keys() {
        let new_id = dest.new_object_id();
        id_map.insert(src_id, new_id);
    }

    // Pass 2: clone each object, remap all references, then insert into `dest`.
    for (&src_id, obj) in &src.objects {
        let new_id = id_map[&src_id];
        let mut cloned = obj.clone();
        remap_references(&mut cloned, &id_map);
        dest.set_object(new_id, cloned);
    }

    id_map
}

/// Merge multiple PDFs into one.
///
/// Loads each input PDF, deep-copies all of its objects (with reference
/// remapping) into a fresh document, and rebuilds a flat `Pages` tree whose
/// `Kids` list every page in input order.
pub fn merge_pdfs(inputs: &[PathBuf], output: &Path) -> anyhow::Result<PdfResult> {
    if inputs.is_empty() {
        anyhow::bail!("no input PDFs to merge");
    }

    let mut merged = Document::with_version("1.5");
    // Reserve the Pages root ID; the dictionary is filled in after all pages
    // have been collected.
    let pages_id = merged.new_object_id();
    let mut page_ids: Vec<ObjectId> = Vec::new();

    for input in inputs {
        let doc = Document::load(input)
            .map_err(|e| anyhow::anyhow!("failed to load {}: {}", input.display(), e))?;

        let id_map = copy_all_objects(&mut merged, &doc);

        // `get_pages()` returns a `BTreeMap<u32, ObjectId>` keyed by 1-indexed
        // page number, so iteration order matches document order.
        let src_pages = doc.get_pages();
        for (_, &page_id) in &src_pages {
            if let Some(&new_page_id) = id_map.get(&page_id) {
                page_ids.push(new_page_id);
                // Re-parent the page to the merged Pages tree.
                if let Ok(page) = merged
                    .get_object_mut(new_page_id)
                    .and_then(Object::as_dict_mut)
                {
                    page.set("Parent", pages_id);
                }
            }
        }
    }

    if page_ids.is_empty() {
        anyhow::bail!("no pages found in input PDFs");
    }

    // Build the Pages root dictionary.
    let mut pages_dict = Dictionary::new();
    pages_dict.set("Type", Object::Name(b"Pages".to_vec()));
    pages_dict.set("Count", Object::Integer(page_ids.len() as i64));
    let kids: Vec<Object> = page_ids.into_iter().map(Object::Reference).collect();
    pages_dict.set("Kids", Object::Array(kids));
    merged.set_object(pages_id, Object::Dictionary(pages_dict));

    // Build the document catalog pointing at the new Pages tree.
    let mut catalog_dict = Dictionary::new();
    catalog_dict.set("Type", Object::Name(b"Catalog".to_vec()));
    catalog_dict.set("Pages", Object::Reference(pages_id));
    let catalog_id = merged.add_object(Object::Dictionary(catalog_dict));
    merged.trailer.set("Root", Object::Reference(catalog_id));

    let page_count = merged.get_pages().len();
    merged
        .save(output)
        .map_err(|e| anyhow::anyhow!("failed to save merged PDF: {}", e))?;

    Ok(PdfResult {
        output: output.to_string_lossy().to_string(),
        page_count,
    })
}

/// Split a PDF into individual pages (one PDF per page).
///
/// For each page, clones the source document and deletes every other page via
/// `lopdf::Document::delete_pages`, which updates the `Pages` tree `Kids` and
/// `Count` entries. Output files are named `page_0001.pdf`, `page_0002.pdf`,
/// etc.
pub fn split_pdf(input: &Path, output_dir: &Path) -> anyhow::Result<Vec<PdfResult>> {
    let doc = Document::load(input)
        .map_err(|e| anyhow::anyhow!("failed to load {}: {}", input.display(), e))?;

    let pages = doc.get_pages();
    let total = pages.len() as u32;
    if total == 0 {
        anyhow::bail!("PDF has no pages");
    }

    std::fs::create_dir_all(output_dir)
        .map_err(|e| anyhow::anyhow!("failed to create output dir: {}", e))?;

    let mut results = Vec::with_capacity(pages.len());

    for (&page_num, _) in &pages {
        let mut new_doc = doc.clone();
        let to_delete: Vec<u32> = (1..=total).filter(|&p| p != page_num).collect();
        if !to_delete.is_empty() {
            new_doc.delete_pages(&to_delete);
        }

        let output = output_dir.join(format!("page_{:04}.pdf", page_num));
        new_doc
            .save(&output)
            .map_err(|e| anyhow::anyhow!("failed to save page {}: {}", page_num, e))?;

        results.push(PdfResult {
            output: output.to_string_lossy().to_string(),
            page_count: 1,
        });
    }

    Ok(results)
}

/// Compress a PDF by re-encoding stream objects (best-effort; uses `lopdf`).
///
/// `lopdf::Document::compress()` re-compresses uncompressed streams using
/// FlateDecode. It does not recompress images or downsample them, so size
/// reductions are limited to uncompressed content streams.
pub fn compress_pdf(input: &Path, output: &Path) -> anyhow::Result<PdfResult> {
    let mut doc = Document::load(input)
        .map_err(|e| anyhow::anyhow!("failed to load {}: {}", input.display(), e))?;

    doc.compress();

    let page_count = doc.get_pages().len();
    doc.save(output)
        .map_err(|e| anyhow::anyhow!("failed to save compressed PDF: {}", e))?;

    Ok(PdfResult {
        output: output.to_string_lossy().to_string(),
        page_count,
    })
}

/// Convert images (PNG/JPG) to a single PDF, one image per page.
///
/// Each image is loaded via the `image` crate (v0.25), converted to RGB8, and
/// placed on a fresh page. `ImageXObject` is constructed directly from raw
/// pixels to avoid the version mismatch between our `image` v0.25 and
/// `printpdf`'s internal `image` v0.24.
pub fn images_to_pdf(inputs: &[PathBuf], output: &Path) -> anyhow::Result<PdfResult> {
    if inputs.is_empty() {
        anyhow::bail!("no input images");
    }

    // A4 portrait.
    let page_w = Mm(210.0);
    let page_h = Mm(297.0);

    let (doc, first_page, first_layer) = PdfDocument::new("Images", page_w, page_h, "Layer 1");

    for (i, input) in inputs.iter().enumerate() {
        let (page_idx, layer_idx) = if i == 0 {
            (first_page, first_layer)
        } else {
            doc.add_page(page_w, page_h, "Layer 1")
        };

        let layer = doc.get_page(page_idx).get_layer(layer_idx);

        let img = image::open(input)
            .map_err(|e| anyhow::anyhow!("failed to open image {}: {}", input.display(), e))?;
        let rgb = img.to_rgb8();
        let (width, height) = (rgb.width(), rgb.height());

        let image_xobject = ImageXObject {
            width: Px(width as usize),
            height: Px(height as usize),
            color_space: ColorSpace::Rgb,
            bits_per_component: ColorBits::Bit8,
            interpolate: true,
            image_data: rgb.into_raw(),
            image_filter: None,
            smask: None,
            clipping_bbox: None,
        };
        let image = Image::from(image_xobject);

        // `ImageTransform::default()` places the image at the page origin
        // (bottom-left) at 300 DPI.
        image.add_to_layer(layer.clone(), ImageTransform::default());
    }

    let page_count = inputs.len();
    let mut writer = BufWriter::new(File::create(output)?);
    doc.save(&mut writer)?;

    Ok(PdfResult {
        output: output.to_string_lossy().to_string(),
        page_count,
    })
}

/// Convert PDF pages to images (NOT IMPLEMENTED — requires `pdfium-render`).
///
/// `pdfium-render` needs a prebuilt pdfium shared library at runtime, which is
/// not bundled in the sandbox build. See Task 0.7.2.
// TODO: enable `pdfium-render` (requires prebuilt pdfium binary at runtime) and
// implement per-page rasterization.
pub fn pdf_to_images(
    _input: &Path,
    _output_dir: &Path,
    _dpi: u32,
) -> anyhow::Result<Vec<PathBuf>> {
    anyhow::bail!("PDF 转图片需要 pdfium-render，暂未启用（请使用其他工具或安装 pdfium）");
}

/// Batch helper for merge: merge each group of inputs into a separate output.
pub fn merge_pdfs_batch(groups: &[(Vec<PathBuf>, PathBuf)]) -> anyhow::Result<Vec<PdfResult>> {
    let mut results = Vec::with_capacity(groups.len());
    for (inputs, output) in groups {
        results.push(merge_pdfs(inputs, output)?);
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Create a minimal single-page PDF at `path` for testing.
    fn make_blank_pdf(path: &Path) -> anyhow::Result<()> {
        use lopdf::dictionary;

        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
        });
        let pages = dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        };
        doc.objects.insert(pages_id, Object::Dictionary(pages));
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.compress();
        doc.save(path)?;
        Ok(())
    }

    /// Create a small solid-color PNG at `path` for testing.
    fn make_test_image(path: &Path) -> anyhow::Result<()> {
        let img = image::RgbImage::from_pixel(64, 64, image::Rgb([255, 64, 32]));
        img.save(path)?;
        Ok(())
    }

    #[test]
    fn merge_two_pdfs() {
        let dir = std::env::temp_dir().join("mediaforge_pdf_test_merge");
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.pdf");
        let b = dir.join("b.pdf");
        let out = dir.join("merged.pdf");
        make_blank_pdf(&a).unwrap();
        make_blank_pdf(&b).unwrap();

        let result = merge_pdfs(&[a.clone(), b.clone()], &out).unwrap();
        assert_eq!(result.page_count, 2);
        assert!(out.exists());
    }

    #[test]
    fn merge_empty_inputs_errors() {
        let out = PathBuf::from("/tmp/mediaforge_pdf_test_merge_empty.pdf");
        let err = merge_pdfs(&[], &out).unwrap_err();
        assert!(err.to_string().contains("no input PDFs"));
    }

    #[test]
    fn split_single_page_pdf() {
        let dir = std::env::temp_dir().join("mediaforge_pdf_test_split");
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("src.pdf");
        make_blank_pdf(&src).unwrap();

        let out_dir = dir.join("pages");
        let results = split_pdf(&src, &out_dir).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].page_count, 1);
        assert!(out_dir.join("page_0001.pdf").exists());
    }

    #[test]
    fn images_to_single_page_pdf() {
        let dir = std::env::temp_dir().join("mediaforge_pdf_test_img");
        std::fs::create_dir_all(&dir).unwrap();
        let img = dir.join("red.png");
        make_test_image(&img).unwrap();

        let out = dir.join("out.pdf");
        let result = images_to_pdf(&[img], &out).unwrap();
        assert_eq!(result.page_count, 1);
        assert!(out.exists());
    }

    #[test]
    fn images_to_pdf_empty_errors() {
        let out = PathBuf::from("/tmp/mediaforge_pdf_test_img_empty.pdf");
        let err = images_to_pdf(&[], &out).unwrap_err();
        assert!(err.to_string().contains("no input images"));
    }

    #[test]
    fn pdf_to_images_is_not_implemented() {
        let err = pdf_to_images(
            Path::new("nonexistent.pdf"),
            Path::new("/tmp"),
            300,
        )
        .unwrap_err();
        assert!(err.to_string().contains("pdfium-render"));
    }

    #[test]
    fn compress_blank_pdf() {
        let dir = std::env::temp_dir().join("mediaforge_pdf_test_compress");
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("src.pdf");
        make_blank_pdf(&src).unwrap();

        let out = dir.join("compressed.pdf");
        let result = compress_pdf(&src, &out).unwrap();
        assert_eq!(result.page_count, 1);
        assert!(out.exists());
    }
}
