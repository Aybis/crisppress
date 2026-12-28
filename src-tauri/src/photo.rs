/// Largest rectangle with the target's aspect ratio inside the source, shrunk by
/// `zoom`, centred on (`cx`, `cy`) (fractions of the source) and kept inside it.
/// Returns (x, y, width, height) in source pixels. Mirrors `shared/photo.ts`.
pub fn crop_rect(src: (u32, u32), target: (u32, u32), zoom: f64, cx: f64, cy: f64) -> (u32, u32, u32, u32) {
    let (sw, sh) = (src.0 as f64, src.1 as f64);
    let ratio = target.0.max(1) as f64 / target.1.max(1) as f64;
    let zoom = if zoom.is_finite() { zoom.clamp(1.0, 8.0) } else { 1.0 };
    let w = (sw.min(sh * ratio) / zoom).round().clamp(1.0, sw);
    let h = (sh.min(sw / ratio) / zoom).round().clamp(1.0, sh);
    let x = (cx * sw - w / 2.0).round().clamp(0.0, sw - w);
    let y = (cy * sh - h / 2.0).round().clamp(0.0, sh - h);
    (x as u32, y as u32, w as u32, h as u32)
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &byte in data {
        crc ^= byte as u32;
        for _ in 0..8 {
            crc = (crc >> 1) ^ (0xEDB8_8320 & (crc & 1).wrapping_neg());
        }
    }
    !crc
}

/// Records the print resolution by inserting a pHYs chunk right after IHDR.
pub fn set_png_dpi(png: Vec<u8>, dpi: u32) -> Vec<u8> {
    // 8-byte signature + 25-byte IHDR chunk
    const AFTER_IHDR: usize = 33;
    if png.len() < AFTER_IHDR || png.windows(4).any(|w| w == b"pHYs") {
        return png;
    }
    let per_metre = (dpi as f64 / 0.0254).round() as u32;
    let mut body = b"pHYs".to_vec();
    body.extend_from_slice(&per_metre.to_be_bytes());
    body.extend_from_slice(&per_metre.to_be_bytes());
    body.push(1); // unit: metre

    let mut out = Vec::with_capacity(png.len() + 21);
    out.extend_from_slice(&png[..AFTER_IHDR]);
    out.extend_from_slice(&9u32.to_be_bytes());
    out.extend_from_slice(&body);
    out.extend_from_slice(&crc32(&body).to_be_bytes());
    out.extend_from_slice(&png[AFTER_IHDR..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn centred_crop_keeps_target_ratio() {
        // 1000x1000 source, 3x4 target
        assert_eq!(crop_rect((1000, 1000), (354, 472), 1.0, 0.5, 0.5), (125, 0, 750, 1000));
    }

    #[test]
    fn zoom_shrinks_and_edges_clamp() {
        assert_eq!(crop_rect((1000, 1000), (354, 472), 2.0, 0.0, 1.0), (0, 500, 375, 500));
        assert_eq!(crop_rect((1000, 1000), (100, 100), 0.0, 9.0, -9.0), (0, 0, 1000, 1000));
    }

    #[test]
    fn png_gets_one_valid_phys_chunk() {
        let mut png = Vec::new();
        image::DynamicImage::new_rgb8(4, 4)
            .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .unwrap();
        let out = set_png_dpi(png, 300);
        let at = out.windows(4).position(|w| w == b"pHYs").unwrap();
        assert_eq!(u32::from_be_bytes(out[at + 4..at + 8].try_into().unwrap()), 11811);
        // the png crate verifies chunk CRCs
        let reader = png::Decoder::new(std::io::Cursor::new(&out)).read_info().unwrap();
        assert_eq!(reader.info().pixel_dims.unwrap().xppu, 11811);
    }
}
