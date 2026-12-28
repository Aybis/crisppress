use std::io::Cursor;
use std::path::Path;
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use image::codecs::gif::GifEncoder;
use image::codecs::ico::{IcoEncoder, IcoFrame};
use image::imageops::FilterType;
use image::{
    DynamicImage, ExtendedColorType, Frame, GenericImageView, ImageDecoder, ImageFormat,
    ImageReader, RgbImage,
};
use jpeg_encoder::{ColorType as JpegColorType, Density, Encoder as JpegEncoder, SamplingFactor};
use serde::{Deserialize, Serialize};

use crate::photo::{crop_rect, set_png_dpi};
use crate::pdf_writer::{build_pdf_from_jpegs, PdfJpegPage};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionOptions {
    pub format: String,
    pub preset: String,
    pub quality: u8,
    pub target_size_kb: Option<f64>,
    #[serde(default = "default_true")]
    pub allow_auto_scale_for_target: bool,
    #[serde(default = "default_resize_mode")]
    pub resize_mode: String,
    #[serde(default = "default_100")]
    pub scale_percent: u32,
    pub max_width: Option<u32>,
    pub max_height: Option<u32>,
    #[serde(default = "default_true")]
    pub sharpen_on_resize: bool,
    #[serde(default = "default_true")]
    pub png_palette: bool,
    #[serde(default = "default_256")]
    pub png_colors: u32,
    #[serde(default = "default_8")]
    pub png_effort: u8,
    #[serde(default = "default_true")]
    pub use_mozjpeg: bool,
    #[serde(default = "default_true")]
    pub progressive: bool,
    #[serde(default = "default_chroma")]
    pub chroma_subsampling: String,
    #[serde(default)]
    pub webp_lossless: bool,
    #[serde(default = "default_5")]
    pub webp_effort: u8,
    #[serde(default = "default_4")]
    pub avif_effort: u8,
    #[serde(default = "default_white")]
    pub background_color: String,
    #[serde(default = "default_true")]
    pub strip_metadata: bool,
    // Pas foto mode: exact output pixels plus the crop frame
    #[serde(default)]
    pub photo_width: f64,
    #[serde(default)]
    pub photo_height: f64,
    #[serde(default = "default_cm")]
    pub photo_unit: String,
    #[serde(default = "default_dpi")]
    pub dpi: u32,
    #[serde(default = "default_one")]
    pub crop_zoom: f64,
    #[serde(default = "default_half")]
    pub crop_x: f64,
    #[serde(default = "default_half")]
    pub crop_y: f64,
}

fn default_cm() -> String {
    "cm".to_string()
}
fn default_dpi() -> u32 {
    300
}
fn default_one() -> f64 {
    1.0
}
fn default_half() -> f64 {
    0.5
}

impl CompressionOptions {
    fn is_photo(&self) -> bool {
        self.resize_mode == "photo"
    }

    fn print_dpi(&self) -> Option<u32> {
        self.is_photo().then(|| self.dpi.clamp(72, 1200))
    }

    fn photo_px(&self) -> (u32, u32) {
        let dpi = self.dpi.clamp(72, 1200) as f64;
        let px = |v: f64| {
            let raw = if self.photo_unit == "px" { v } else { v / 2.54 * dpi };
            raw.round().clamp(16.0, 12000.0) as u32
        };
        (px(self.photo_width), px(self.photo_height))
    }
}

fn default_true() -> bool {
    true
}
fn default_resize_mode() -> String {
    "original".to_string()
}
fn default_100() -> u32 {
    100
}
fn default_256() -> u32 {
    256
}
fn default_8() -> u8 {
    8
}
fn default_5() -> u8 {
    5
}
fn default_4() -> u8 {
    4
}
fn default_chroma() -> String {
    "4:2:0".to_string()
}
fn default_white() -> String {
    "#FFFFFF".to_string()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionMeta {
    pub original_size: usize,
    pub compressed_size: usize,
    pub saved_bytes: i64,
    pub saved_percent: f64,
    pub original_width: u32,
    pub original_height: u32,
    pub width: u32,
    pub height: u32,
    pub format: String,
    pub extension: String,
    pub mime_type: String,
    pub resolved_quality: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub auto_scaled_percent: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_met: Option<bool>,
    pub duration_ms: u64,
}

pub struct CompressOutput {
    pub bytes: Vec<u8>,
    pub meta: CompressionMeta,
}

fn format_ext_and_mime(fmt: &str) -> Result<(&'static str, &'static str), String> {
    match fmt {
        "png" => Ok(("png", "image/png")),
        "jpeg" => Ok(("jpeg", "image/jpeg")),
        "jpg" => Ok(("jpg", "image/jpeg")),
        "webp" => Ok(("webp", "image/webp")),
        "avif" => Ok(("avif", "image/avif")),
        "tiff" => Ok(("tiff", "image/tiff")),
        "bmp" => Ok(("bmp", "image/bmp")),
        "gif" => Ok(("gif", "image/gif")),
        "ico" => Ok(("ico", "image/x-icon")),
        "pdf" => Ok(("pdf", "application/pdf")),
        other => Err(format!("Unsupported output format: {other}")),
    }
}

fn parse_hex_rgb(hex: &str) -> [u8; 3] {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&clean[0..2], 16),
            u8::from_str_radix(&clean[2..4], 16),
            u8::from_str_radix(&clean[4..6], 16),
        ) {
            return [r, g, b];
        }
    }
    [255, 255, 255]
}

fn flatten_to_rgb(img: &DynamicImage, bg: [u8; 3]) -> RgbImage {
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    let mut out = RgbImage::new(w, h);
    let bg_r = bg[0] as f32;
    let bg_g = bg[1] as f32;
    let bg_b = bg[2] as f32;

    for (x, y, px) in rgba.enumerate_pixels() {
        let a = px[3] as f32 / 255.0;
        let inv = 1.0 - a;
        let r = (px[0] as f32 * a + bg_r * inv).round().clamp(0.0, 255.0) as u8;
        let g = (px[1] as f32 * a + bg_g * inv).round().clamp(0.0, 255.0) as u8;
        let b = (px[2] as f32 * a + bg_b * inv).round().clamp(0.0, 255.0) as u8;
        out.put_pixel(x, y, image::Rgb([r, g, b]));
    }
    out
}

fn decode_svg(bytes: &[u8]) -> Result<DynamicImage, String> {
    let opt = resvg::usvg::Options::default();
    let tree = resvg::usvg::Tree::from_data(bytes, &opt)
        .map_err(|e| format!("Failed to parse SVG: {e}"))?;
    let size = tree.size();
    let base_w = size.width().max(1.0);
    let base_h = size.height().max(1.0);
    // Render crisp high-resolution raster (2x up to 2400px)
    let scale = (2400.0 / base_w.max(base_h)).min(3.0).max(1.0);
    let w = (base_w * scale).round().max(1.0) as u32;
    let h = (base_h * scale).round().max(1.0) as u32;

    let mut pixmap = resvg::tiny_skia::Pixmap::new(w, h)
        .ok_or_else(|| "Failed to allocate SVG raster buffer".to_string())?;
    let transform = resvg::tiny_skia::Transform::from_scale(scale, scale);
    resvg::render(&tree, transform, &mut pixmap.as_mut());

    // Convert premultiplied RGBA from tiny-skia to straight RGBA
    let mut rgba = pixmap.take();
    for px in rgba.chunks_exact_mut(4) {
        let a = px[3];
        if a > 0 && a < 255 {
            let af = a as f32 / 255.0;
            px[0] = ((px[0] as f32 / af).round()).clamp(0.0, 255.0) as u8;
            px[1] = ((px[1] as f32 / af).round()).clamp(0.0, 255.0) as u8;
            px[2] = ((px[2] as f32 / af).round()).clamp(0.0, 255.0) as u8;
        }
    }

    let img_buf = image::RgbaImage::from_raw(w, h, rgba)
        .ok_or_else(|| "Failed to construct RGBA image from SVG".to_string())?;
    Ok(DynamicImage::ImageRgba8(img_buf))
}

#[cfg(target_os = "macos")]
fn convert_via_sips_to_png(bytes: &[u8], filename: &str) -> Result<Vec<u8>, String> {
    let ext = Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("img");
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let temp_dir = std::env::temp_dir().join(format!("crisppress-{nanos}"));
    std::fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;

    let in_path = temp_dir.join(format!("input.{ext}"));
    let out_path = temp_dir.join("output.png");

    let result = (|| {
        std::fs::write(&in_path, bytes).map_err(|e| e.to_string())?;
        let status = Command::new("/usr/bin/sips")
            .args([
                "-s",
                "format",
                "png",
                in_path.to_str().unwrap_or(""),
                "--out",
                out_path.to_str().unwrap_or(""),
            ])
            .output()
            .map_err(|e| format!("Failed to invoke sips: {e}"))?;

        if !status.status.success() {
            return Err(format!(
                "sips conversion failed: {}",
                String::from_utf8_lossy(&status.stderr)
            ));
        }
        std::fs::read(&out_path).map_err(|e| e.to_string())
    })();

    let _ = std::fs::remove_dir_all(&temp_dir);
    result
}

pub fn decode_any_image(bytes: &[u8], filename: &str) -> Result<DynamicImage, String> {
    let ext = Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    if ext == "svg" {
        return decode_svg(bytes);
    }

    let decode_with_orientation = |buf: &[u8]| -> Result<DynamicImage, String> {
        let reader = ImageReader::new(Cursor::new(buf))
            .with_guessed_format()
            .map_err(|e| format!("Format detection failed: {e}"))?;
        let mut decoder = reader
            .into_decoder()
            .map_err(|e| format!("Decoder init failed: {e}"))?;
        let orientation = decoder.orientation().ok();
        let mut img = DynamicImage::from_decoder(decoder)
            .map_err(|e| format!("Image decode failed: {e}"))?;
        if let Some(orient) = orientation {
            img.apply_orientation(orient);
        }
        Ok(img)
    };

    match decode_with_orientation(bytes) {
        Ok(img) => Ok(img),
        Err(first_err) => {
            #[cfg(target_os = "macos")]
            {
                if let Ok(png_bytes) = convert_via_sips_to_png(bytes, filename) {
                    if let Ok(img) = decode_with_orientation(&png_bytes) {
                        return Ok(img);
                    }
                }
            }
            Err(first_err)
        }
    }
}

fn apply_resize(
    img: &DynamicImage,
    options: &CompressionOptions,
    extra_scale_percent: Option<u32>,
) -> DynamicImage {
    let (orig_w, orig_h) = img.dimensions();
    if options.is_photo() {
        // Exact size is the point here: auto-scale is never applied, upscaling is allowed.
        let (tw, th) = options.photo_px();
        let (x, y, w, h) = crop_rect(
            (orig_w, orig_h),
            (tw, th),
            options.crop_zoom,
            options.crop_x,
            options.crop_y,
        );
        let resized = img.crop_imm(x, y, w, h).resize_exact(tw, th, FilterType::Lanczos3);
        return if options.sharpen_on_resize {
            resized.unsharpen(0.55, 2)
        } else {
            resized
        };
    }
    let mut target_w = orig_w;
    let mut target_h = orig_h;
    let mut should_resize = false;

    match options.resize_mode.as_str() {
        "percentage" => {
            let pct = options.scale_percent.clamp(10, 100);
            if pct < 100 {
                target_w = ((orig_w as f64 * pct as f64) / 100.0).round().max(1.0) as u32;
                target_h = ((orig_h as f64 * pct as f64) / 100.0).round().max(1.0) as u32;
                should_resize = true;
            }
        }
        "maxDimensions" => {
            let max_w = options.max_width.unwrap_or(orig_w).clamp(16, 16000);
            let max_h = options.max_height.unwrap_or(orig_h).clamp(16, 16000);
            if orig_w > max_w || orig_h > max_h {
                let ratio = (max_w as f64 / orig_w as f64).min(max_h as f64 / orig_h as f64);
                target_w = (orig_w as f64 * ratio).round().max(1.0) as u32;
                target_h = (orig_h as f64 * ratio).round().max(1.0) as u32;
                should_resize = true;
            }
        }
        _ => {}
    }

    if let Some(pct) = extra_scale_percent {
        if pct < 100 {
            let pct = pct.clamp(10, 100);
            target_w = ((target_w as f64 * pct as f64) / 100.0).round().max(16.0) as u32;
            target_h = ((target_h as f64 * pct as f64) / 100.0).round().max(16.0) as u32;
            should_resize = true;
        }
    }

    if !should_resize || (target_w >= orig_w && target_h >= orig_h) {
        return img.clone();
    }

    let resized = img.resize_exact(target_w, target_h, FilterType::Lanczos3);
    if options.sharpen_on_resize {
        resized.unsharpen(0.55, 2)
    } else {
        resized
    }
}

pub fn encode_jpeg_rgb(
    rgb: &RgbImage,
    quality: u8,
    progressive: bool,
    chroma_444: bool,
    optimize_huffman: bool,
    dpi: Option<u32>,
) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut encoder = JpegEncoder::new(&mut out, quality.clamp(1, 100));
    if let Some(dpi) = dpi {
        let dpi = dpi as u16;
        encoder.set_density(Density::Inch { x: dpi, y: dpi });
    }
    encoder.set_progressive(progressive);
    encoder.set_optimized_huffman_tables(optimize_huffman);
    encoder.set_sampling_factor(if chroma_444 {
        SamplingFactor::F_1_1
    } else {
        SamplingFactor::F_2_2
    });
    encoder
        .encode(
            rgb.as_raw(),
            rgb.width() as u16,
            rgb.height() as u16,
            JpegColorType::Rgb,
        )
        .map_err(|e| format!("JPEG encode failed: {e}"))?;
    Ok(out)
}

fn encode_png_smart(
    img: &DynamicImage,
    quality: u8,
    use_palette: bool,
    max_colors: u32,
    effort: u8,
    strip_metadata: bool,
) -> Result<Vec<u8>, String> {
    let raw_png = if use_palette {
        let rgba = img.to_rgba8();
        let (w, h) = rgba.dimensions();
        let pixels: Vec<imagequant::RGBA> = rgba
            .as_raw()
            .chunks_exact(4)
            .map(|c| imagequant::RGBA::new(c[0], c[1], c[2], c[3]))
            .collect();

        let mut liq = imagequant::new();
        let max_q = quality.clamp(15, 100);
        let min_q = max_q.saturating_sub(35);
        liq.set_quality(min_q, max_q)
            .map_err(|e| format!("imagequant quality error: {e}"))?;
        liq.set_max_colors(max_colors.clamp(16, 256))
            .map_err(|e| format!("imagequant colors error: {e}"))?;
        let speed = (11 - effort.clamp(1, 10) as i32).clamp(1, 10);
        liq.set_speed(speed)
            .map_err(|e| format!("imagequant speed error: {e}"))?;

        let mut iq_img = liq
            .new_image(pixels, w as usize, h as usize, 0.0)
            .map_err(|e| format!("imagequant image error: {e}"))?;
        let mut res = liq
            .quantize(&mut iq_img)
            .map_err(|e| format!("imagequant quantize error: {e}"))?;
        res.set_dithering_level(0.65)
            .map_err(|e| format!("imagequant dither error: {e}"))?;
        let (palette, indices) = res
            .remapped(&mut iq_img)
            .map_err(|e| format!("imagequant remap error: {e}"))?;

        let mut buf = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut buf, w, h);
            encoder.set_color(png::ColorType::Indexed);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.set_compression(png::Compression::Best);

            let mut plte = Vec::with_capacity(palette.len() * 3);
            let mut trns = Vec::with_capacity(palette.len());
            let mut has_alpha = false;
            for p in &palette {
                plte.push(p.r);
                plte.push(p.g);
                plte.push(p.b);
                trns.push(p.a);
                if p.a < 255 {
                    has_alpha = true;
                }
            }
            encoder.set_palette(plte);
            if has_alpha {
                encoder.set_trns(trns);
            }
            let mut writer = encoder
                .write_header()
                .map_err(|e| format!("PNG header error: {e}"))?;
            writer
                .write_image_data(&indices)
                .map_err(|e| format!("PNG data error: {e}"))?;
        }
        buf
    } else {
        let mut buf = Vec::new();
        img.write_to(&mut Cursor::new(&mut buf), ImageFormat::Png)
            .map_err(|e| format!("PNG encode failed: {e}"))?;
        buf
    };

    // Run oxipng for optimal deflate compression
    let preset = match effort {
        0..=3 => 1,
        4..=6 => 2,
        7..=8 => 3,
        _ => 4,
    };
    let mut oxi_opts = oxipng::Options::from_preset(preset);
    if strip_metadata {
        oxi_opts.strip = oxipng::StripChunks::Safe;
    }
    if use_palette {
        oxi_opts.optimize_alpha = false;
    }

    match oxipng::optimize_from_memory(&raw_png, &oxi_opts) {
        Ok(opt) if opt.len() < raw_png.len() => Ok(opt),
        _ => Ok(raw_png),
    }
}

fn has_transparency(img: &DynamicImage) -> bool {
    img.color().has_alpha() && img.to_rgba8().pixels().any(|p| p[3] < 255)
}

/// TIFF with lossless Adobe-Deflate compression (the `image` crate writes TIFF uncompressed).
fn encode_tiff_deflate(img: &DynamicImage) -> Result<Vec<u8>, String> {
    use tiff::encoder::{colortype, Compression, DeflateLevel, TiffEncoder as RawTiffEncoder};
    use tiff::tags::Predictor;

    let (w, h) = img.dimensions();
    let mut out = Cursor::new(Vec::new());
    {
        let mut enc = RawTiffEncoder::new(&mut out)
            .map_err(|e| format!("TIFF encoder init failed: {e}"))?
            .with_compression(Compression::Deflate(DeflateLevel::Best))
            .with_predictor(Predictor::Horizontal);
        if has_transparency(img) {
            let rgba = img.to_rgba8();
            enc.write_image::<colortype::RGBA8>(w, h, rgba.as_raw())
                .map_err(|e| format!("TIFF encode failed: {e}"))?;
        } else {
            let rgb = img.to_rgb8();
            enc.write_image::<colortype::RGB8>(w, h, rgb.as_raw())
                .map_err(|e| format!("TIFF encode failed: {e}"))?;
        }
    }
    Ok(out.into_inner())
}

/// GIF via the image crate's NeuQuant quantizer. `quality` 1..=100 maps to speed 30..=1
/// (lower speed = better palette). GIF is capped at 256 colors by the format.
fn encode_gif(img: &DynamicImage, quality: u8) -> Result<Vec<u8>, String> {
    let speed = (31 - (quality.clamp(1, 100) as i32 * 30) / 100).clamp(1, 30);
    let mut out = Vec::new();
    {
        let mut enc = GifEncoder::new_with_speed(&mut out, speed);
        enc.encode_frame(Frame::new(img.to_rgba8()))
            .map_err(|e| format!("GIF encode failed: {e}"))?;
    }
    Ok(out)
}

/// Lossless RGBA PNG: ICO readers require 8-bit RGBA inside the container, so palette
/// quantization and oxipng's color-type reductions are switched off here.
fn encode_png_rgba_locked(
    img: &DynamicImage,
    effort: u8,
    strip_metadata: bool,
) -> Result<Vec<u8>, String> {
    let mut raw = Vec::new();
    DynamicImage::ImageRgba8(img.to_rgba8())
        .write_to(&mut Cursor::new(&mut raw), ImageFormat::Png)
        .map_err(|e| format!("PNG encode failed: {e}"))?;

    let preset = match effort {
        0..=3 => 1,
        4..=6 => 2,
        7..=8 => 3,
        _ => 4,
    };
    let mut opts = oxipng::Options::from_preset(preset);
    opts.bit_depth_reduction = false;
    opts.color_type_reduction = false;
    opts.palette_reduction = false;
    opts.grayscale_reduction = false;
    if strip_metadata {
        opts.strip = oxipng::StripChunks::Safe;
    }
    match oxipng::optimize_from_memory(&raw, &opts) {
        Ok(opt) if opt.len() < raw.len() => Ok(opt),
        _ => Ok(raw),
    }
}

/// Single-image ICO holding a lossless PNG frame. ICO frames max out at 256x256, so
/// larger images are scaled down to fit (aspect ratio preserved).
fn encode_ico(
    img: &DynamicImage,
    effort: u8,
    strip_metadata: bool,
) -> Result<(Vec<u8>, u32, u32), String> {
    let (w, h) = img.dimensions();
    let fitted = if w > 256 || h > 256 {
        let ratio = 256.0 / w.max(h) as f64;
        let nw = ((w as f64 * ratio).round() as u32).clamp(1, 256);
        let nh = ((h as f64 * ratio).round() as u32).clamp(1, 256);
        img.resize_exact(nw, nh, FilterType::Lanczos3)
    } else {
        img.clone()
    };
    let (fw, fh) = fitted.dimensions();
    let png = encode_png_rgba_locked(&fitted, effort, strip_metadata)?;
    let frame = IcoFrame::with_encoded(png, fw, fh, ExtendedColorType::Rgba8)
        .map_err(|e| format!("ICO frame failed: {e}"))?;
    let mut out = Vec::new();
    IcoEncoder::new(&mut out)
        .encode_images(&[frame])
        .map_err(|e| format!("ICO encode failed: {e}"))?;
    Ok((out, fw, fh))
}

fn encode_single(
    base_img: &DynamicImage,
    options: &CompressionOptions,
    quality_override: Option<u8>,
    extra_scale_percent: Option<u32>,
    png_colors_override: Option<u32>,
) -> Result<(Vec<u8>, u32, u32), String> {
    let quality = quality_override.unwrap_or(options.quality).clamp(1, 100);
    let working = apply_resize(base_img, options, extra_scale_percent);
    let (w, h) = working.dimensions();
    let bg = parse_hex_rgb(&options.background_color);

    match options.format.as_str() {
        "jpeg" | "jpg" => {
            let rgb = flatten_to_rgb(&working, bg);
            let bytes = encode_jpeg_rgb(
                &rgb,
                quality,
                options.progressive,
                options.chroma_subsampling == "4:4:4",
                options.use_mozjpeg,
                options.print_dpi(),
            )?;
            Ok((bytes, w, h))
        }
        "png" => {
            let colors = png_colors_override.unwrap_or(options.png_colors);
            let bytes = encode_png_smart(
                &working,
                quality,
                options.png_palette,
                colors,
                options.png_effort,
                options.strip_metadata,
            )?;
            let bytes = match options.print_dpi() {
                Some(dpi) => set_png_dpi(bytes, dpi),
                None => bytes,
            };
            Ok((bytes, w, h))
        }
        "webp" => {
            let encoder = webp::Encoder::from_image(&working)
                .map_err(|e| format!("WebP encoder init failed: {e}"))?;
            let mut config = webp::WebPConfig::new()
                .map_err(|_| "WebP config init failed".to_string())?;
            config.quality = quality as f32;
            config.method = options.webp_effort.clamp(0, 6) as i32;
            config.lossless = if options.webp_lossless { 1 } else { 0 };
            let mem = encoder
                .encode_advanced(&config)
                .map_err(|e| format!("WebP encode failed: {e:?}"))?;
            Ok((mem.to_vec(), w, h))
        }
        "avif" => {
            let rgba = working.to_rgba8();
            let pixels: Vec<rgb::RGBA8> = rgba
                .as_raw()
                .chunks_exact(4)
                .map(|c| rgb::RGBA8::new(c[0], c[1], c[2], c[3]))
                .collect();
            let img_ref = ravif::Img::new(&pixels[..], w as usize, h as usize);
            // Map effort 2..=6 -> speed 8..=4 (higher speed = faster, lower = smaller)
            let speed = (10u8.saturating_sub(options.avif_effort.clamp(2, 6))).clamp(4, 8);
            let encoded = ravif::Encoder::new()
                .with_quality(quality as f32)
                .with_alpha_quality(quality as f32)
                .with_speed(speed)
                .encode_rgba(img_ref)
                .map_err(|e| format!("AVIF encode failed: {e}"))?;
            Ok((encoded.avif_file, w, h))
        }
        "tiff" => Ok((encode_tiff_deflate(&working)?, w, h)),
        "bmp" => {
            // BMP is uncompressed by design; alpha support is patchy, so flatten to 24-bit.
            let rgb = flatten_to_rgb(&working, bg);
            let mut out = Vec::new();
            DynamicImage::ImageRgb8(rgb)
                .write_to(&mut Cursor::new(&mut out), ImageFormat::Bmp)
                .map_err(|e| format!("BMP encode failed: {e}"))?;
            Ok((out, w, h))
        }
        "gif" => Ok((encode_gif(&working, quality)?, w, h)),
        "ico" => encode_ico(&working, options.png_effort, options.strip_metadata),
        "pdf" => {
            let rgb = flatten_to_rgb(&working, bg);
            let jpeg_bytes = encode_jpeg_rgb(
                &rgb,
                quality,
                false,
                options.chroma_subsampling == "4:4:4",
                true,
                options.print_dpi(),
            )?;
            let pdf = build_pdf_from_jpegs(&[PdfJpegPage {
                jpeg_bytes,
                width: w,
                height: h,
                dpi: options.print_dpi(),
            }])?;
            Ok((pdf, w, h))
        }
        other => Err(format!("Unsupported output format: {other}")),
    }
}

pub fn compress_image_bytes(
    raw_bytes: &[u8],
    filename: &str,
    options: &CompressionOptions,
    original_size_override: Option<usize>,
) -> Result<CompressOutput, String> {
    let start = Instant::now();
    let original_size = original_size_override
        .filter(|&s| s > 0)
        .unwrap_or(raw_bytes.len());

    let (ext, mime) = format_ext_and_mime(&options.format)?;
    let base_img = decode_any_image(raw_bytes, filename)?;
    let (orig_w, orig_h) = base_img.dimensions();

    let mut final_bytes: Vec<u8> = Vec::new();
    let mut final_w = orig_w;
    let mut final_h = orig_h;
    let mut resolved_quality = options.quality.clamp(1, 100);
    let mut auto_scaled_percent: Option<u32> = None;
    let mut target_met: Option<bool> = None;

    if options.preset == "target" && options.target_size_kb.unwrap_or(0.0) > 0.0 {
        let target_bytes = ((options.target_size_kb.unwrap_or(250.0) * 1024.0).round() as usize)
            .max(4 * 1024);

        let mut eff = options.clone();
        if eff.format == "png" {
            eff.png_palette = true;
            eff.png_effort = eff.png_effort.min(7); // keep binary search snappy
        }
        if eff.format == "webp" {
            eff.webp_lossless = false;
        }

        let search_at_scale = |scale_pct: Option<u32>| -> Result<
            (
                Option<(Vec<u8>, u32, u32, u8)>,
                Option<(Vec<u8>, u32, u32, u8)>,
            ),
            String,
        > {
            let mut low: i32 = 12;
            let mut high: i32 = 96;
            let mut best: Option<(Vec<u8>, u32, u32, u8)> = None;
            let mut smallest: Option<(Vec<u8>, u32, u32, u8)> = None;

            for _ in 0..7 {
                if low > high {
                    break;
                }
                let mid = ((low + high) / 2) as u8;
                let png_cols = if eff.format == "png" {
                    Some(if mid < 45 {
                        64
                    } else if mid < 70 {
                        128
                    } else {
                        256
                    })
                } else {
                    None
                };

                let (buf, w, h) = encode_single(&base_img, &eff, Some(mid), scale_pct, png_cols)?;
                let len = buf.len();

                let is_smaller = smallest
                    .as_ref()
                    .map(|(s, _, _, _)| len < s.len())
                    .unwrap_or(true);
                if is_smaller {
                    smallest = Some((buf.clone(), w, h, mid));
                }

                if len <= target_bytes {
                    best = Some((buf, w, h, mid));
                    low = mid as i32 + 1;
                } else {
                    high = mid as i32 - 1;
                }
            }
            Ok((best, smallest))
        };

        let (best_full, smallest_full) = search_at_scale(None)?;
        if let Some((buf, w, h, q)) = best_full {
            final_bytes = buf;
            final_w = w;
            final_h = h;
            resolved_quality = q;
            target_met = Some(true);
        } else if options.allow_auto_scale_for_target && !options.is_photo() {
            let mut found = false;
            let mut last_smallest = smallest_full;
            for pct in [85u32, 72, 60, 48, 36, 25] {
                let (best_s, small_s) = search_at_scale(Some(pct))?;
                if small_s.is_some() {
                    last_smallest = small_s;
                }
                if let Some((buf, w, h, q)) = best_s {
                    final_bytes = buf;
                    final_w = w;
                    final_h = h;
                    resolved_quality = q;
                    auto_scaled_percent = Some(pct);
                    target_met = Some(true);
                    found = true;
                    break;
                }
            }
            if !found {
                if let Some((buf, w, h, q)) = last_smallest {
                    let met = buf.len() <= target_bytes;
                    final_bytes = buf;
                    final_w = w;
                    final_h = h;
                    resolved_quality = q;
                    auto_scaled_percent = Some(25);
                    target_met = Some(met);
                }
            }
        } else if let Some((buf, w, h, q)) = smallest_full {
            let met = buf.len() <= target_bytes;
            final_bytes = buf;
            final_w = w;
            final_h = h;
            resolved_quality = q;
            target_met = Some(met);
        }
    } else {
        let (buf, w, h) = encode_single(&base_img, options, None, None, None)?;
        final_bytes = buf;
        final_w = w;
        final_h = h;
    }

    let compressed_size = final_bytes.len();
    let saved_bytes = original_size as i64 - compressed_size as i64;
    let saved_percent = if original_size > 0 {
        ((saved_bytes as f64 / original_size as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    Ok(CompressOutput {
        bytes: final_bytes,
        meta: CompressionMeta {
            original_size,
            compressed_size,
            saved_bytes,
            saved_percent,
            original_width: orig_w,
            original_height: orig_h,
            width: final_w,
            height: final_h,
            format: options.format.clone(),
            extension: ext.to_string(),
            mime_type: mime.to_string(),
            resolved_quality,
            auto_scaled_percent,
            target_met,
            duration_ms: start.elapsed().as_millis() as u64,
        },
    })
}

pub fn build_combined_pdf(raw_images: &[Vec<u8>]) -> Result<Vec<u8>, String> {
    let mut pages = Vec::with_capacity(raw_images.len());
    for (idx, bytes) in raw_images.iter().enumerate() {
        let img = decode_any_image(bytes, &format!("page-{idx}.png"))?;
        let (w, h) = img.dimensions();
        let rgb = flatten_to_rgb(&img, [255, 255, 255]);
        let jpeg_bytes = encode_jpeg_rgb(&rgb, 88, false, false, true, None)?;
        pages.push(PdfJpegPage {
            jpeg_bytes,
            width: w,
            height: h,
            dpi: None,
        });
    }
    build_pdf_from_jpegs(&pages)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_png_bytes() -> Vec<u8> {
        let mut img = image::RgbaImage::new(640, 400);
        for (x, y, px) in img.enumerate_pixels_mut() {
            let r = ((x * 255) / 640) as u8;
            let g = ((y * 255) / 400) as u8;
            let b = (((x + y) * 127) / 1040) as u8;
            *px = image::Rgba([r, g, b, 255]);
        }
        let mut buf = Vec::new();
        DynamicImage::ImageRgba8(img)
            .write_to(&mut Cursor::new(&mut buf), ImageFormat::Png)
            .unwrap();
        buf
    }

    fn base_opts(format: &str) -> CompressionOptions {
        CompressionOptions {
            format: format.to_string(),
            preset: "balanced".to_string(),
            quality: 82,
            target_size_kb: Some(25.0),
            allow_auto_scale_for_target: true,
            resize_mode: "original".to_string(),
            scale_percent: 100,
            max_width: None,
            max_height: None,
            sharpen_on_resize: true,
            png_palette: true,
            png_colors: 256,
            png_effort: 6,
            use_mozjpeg: true,
            progressive: true,
            chroma_subsampling: "4:2:0".to_string(),
            webp_lossless: false,
            webp_effort: 4,
            avif_effort: 4,
            background_color: "#FFFFFF".to_string(),
            strip_metadata: true,
            photo_width: 3.0,
            photo_height: 4.0,
            photo_unit: "cm".to_string(),
            dpi: 300,
            crop_zoom: 1.0,
            crop_x: 0.5,
            crop_y: 0.5,
        }
    }

    #[test]
    fn test_all_formats_and_target_size() {
        let raw = sample_png_bytes();
        for fmt in ["png", "jpeg", "jpg", "webp", "avif", "tiff", "bmp", "gif", "ico", "pdf"] {
            let out = compress_image_bytes(&raw, "sample.png", &base_opts(fmt), None)
                .unwrap_or_else(|e| panic!("Format {fmt} failed: {e}"));
            assert!(!out.bytes.is_empty(), "{fmt} produced empty output");
            if fmt == "ico" {
                // ICO frames are capped at 256px; 640x400 scales to 256x160.
                assert_eq!((out.meta.width, out.meta.height), (256, 160));
            } else {
                assert_eq!(out.meta.width, 640, "{fmt} width");
                assert_eq!(out.meta.height, 400, "{fmt} height");
            }
            assert_eq!(out.meta.extension, fmt);
        }
    }

    #[test]
    fn test_new_formats_roundtrip_decode() {
        let raw = sample_png_bytes();
        for fmt in ["tiff", "bmp", "gif", "ico"] {
            let out = compress_image_bytes(&raw, "sample.png", &base_opts(fmt), None).unwrap();
            let decoded = image::load_from_memory(&out.bytes)
                .unwrap_or_else(|e| panic!("{fmt} output is not a valid image: {e}"));
            assert_eq!(
                decoded.dimensions(),
                (out.meta.width, out.meta.height),
                "{fmt} decoded size mismatch"
            );
        }
    }

    #[test]
    fn test_tiff_is_actually_compressed() {
        let raw = sample_png_bytes();
        let out = compress_image_bytes(&raw, "sample.png", &base_opts("tiff"), None).unwrap();
        let uncompressed = 640 * 400 * 3;
        assert!(
            out.bytes.len() < uncompressed / 2,
            "TIFF not compressed: {} bytes vs {} raw",
            out.bytes.len(),
            uncompressed
        );
    }

    #[test]
    fn test_photo_mode_gives_exact_print_size() {
        let raw = sample_png_bytes();
        for fmt in ["png", "jpeg", "pdf"] {
            let mut opts = base_opts(fmt);
            opts.resize_mode = "photo".to_string();
            let out = compress_image_bytes(&raw, "sample.png", &opts, None).unwrap();
            // 3x4 cm at 300 DPI, upscaled from a 400px-high source
            assert_eq!((out.meta.width, out.meta.height), (354, 472), "{fmt}");
            match fmt {
                "jpeg" => assert_eq!(&out.bytes[13..18], &[1, 1, 44, 1, 44], "JFIF density"),
                "png" => assert!(out.bytes.windows(4).any(|w| w == b"pHYs")),
                _ => assert!(String::from_utf8_lossy(&out.bytes).contains("/MediaBox [0 0 84.96 113.28]")),
            }
        }
    }

    #[test]
    fn test_photo_size_survives_target_mode() {
        let raw = sample_png_bytes();
        let mut opts = base_opts("jpeg");
        opts.resize_mode = "photo".to_string();
        opts.preset = "target".to_string();
        opts.target_size_kb = Some(4.0);
        let out = compress_image_bytes(&raw, "sample.png", &opts, None).unwrap();
        assert_eq!((out.meta.width, out.meta.height), (354, 472));
    }

    #[test]
    fn test_target_size_mode() {
        let raw = sample_png_bytes();
        let mut target_opts = base_opts("jpeg");
        target_opts.preset = "target".to_string();
        target_opts.target_size_kb = Some(15.0);
        let out = compress_image_bytes(&raw, "sample.png", &target_opts, None).unwrap();
        assert!(out.bytes.len() <= 15 * 1024, "Expected <= 15KB, got {}", out.bytes.len());
        assert_eq!(out.meta.target_met, Some(true));
    }
}
