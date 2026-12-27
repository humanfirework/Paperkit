# Watermark Font

Drop a TTF font here (e.g. DejaVuSans.ttf from https://dejavu-fonts.github.io)
for watermark text rendering. Without a font, watermarks are silently skipped.

The font is embedded at compile time via `include_bytes!` in
`src-tauri/src/converters/image.rs`. An empty or invalid file causes
`load_font()` to return `None`, and `add_watermark` will log a warning and
return the image unchanged.
