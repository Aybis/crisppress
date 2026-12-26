/// Minimal, standards-compliant PDF 1.4 generator that embeds one or more
/// JPEG byte streams (DCTDecode) with exact pixel aspect ratios.
pub struct PdfJpegPage {
    pub jpeg_bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
    /// Print resolution; when set the page is the exact physical size.
    pub dpi: Option<u32>,
}

pub fn build_pdf_from_jpegs(pages: &[PdfJpegPage]) -> Result<Vec<u8>, String> {
    if pages.is_empty() {
        return Err("Cannot build PDF with zero pages.".to_string());
    }

    let mut out: Vec<u8> = Vec::with_capacity(
        pages.iter().map(|p| p.jpeg_bytes.len() + 512).sum::<usize>() + 1024,
    );
    // Binary header marker
    out.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    // Object numbering:
    // 1: Catalog
    // 2: Pages
    // For each page i (0..n):
    //   page_obj   = 3 + i * 3
    //   img_obj    = 4 + i * 3
    //   content_obj = 5 + i * 3
    let num_pages = pages.len();
    let total_objects = 2 + num_pages * 3;
    let mut offsets: Vec<usize> = vec![0; total_objects + 1];

    // 1 0 obj: Catalog
    offsets[1] = out.len();
    out.extend_from_slice(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // 2 0 obj: Pages
    offsets[2] = out.len();
    let kids: String = (0..num_pages)
        .map(|i| format!("{} 0 R", 3 + i * 3))
        .collect::<Vec<_>>()
        .join(" ");
    let pages_obj = format!(
        "2 0 obj\n<< /Type /Pages /Kids [{}] /Count {} >>\nendobj\n",
        kids, num_pages
    );
    out.extend_from_slice(pages_obj.as_bytes());

    for (i, page) in pages.iter().enumerate() {
        let page_id = 3 + i * 3;
        let img_id = 4 + i * 3;
        let content_id = 5 + i * 3;

        let img_w = page.width.max(1) as f64;
        let img_h = page.height.max(1) as f64;
        let max_pt = 842.0_f64;
        let scale = (max_pt / img_w.max(img_h)).min(1.0);
        let (page_w, page_h) = match page.dpi {
            Some(dpi) => (img_w * 72.0 / dpi as f64, img_h * 72.0 / dpi as f64),
            None => ((img_w * scale).max(72.0), (img_h * scale).max(72.0)),
        };

        // Page object
        offsets[page_id] = out.len();
        let page_dict = format!(
            "{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {page_w:.2} {page_h:.2}] \
/Resources << /XObject << /Im0 {img_id} 0 R >> >> /Contents {content_id} 0 R >>\nendobj\n"
        );
        out.extend_from_slice(page_dict.as_bytes());

        // Image XObject
        offsets[img_id] = out.len();
        let img_header = format!(
            "{img_id} 0 obj\n<< /Type /XObject /Subtype /Image /Width {} /Height {} \
/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {} >>\nstream\n",
            page.width,
            page.height,
            page.jpeg_bytes.len()
        );
        out.extend_from_slice(img_header.as_bytes());
        out.extend_from_slice(&page.jpeg_bytes);
        out.extend_from_slice(b"\nendstream\nendobj\n");

        // Content stream drawing image full-bleed on page
        let content_stream = format!("q\n{page_w:.2} 0 0 {page_h:.2} 0 0 cm\n/Im0 Do\nQ\n");
        offsets[content_id] = out.len();
        let content_obj = format!(
            "{content_id} 0 obj\n<< /Length {} >>\nstream\n{}endstream\nendobj\n",
            content_stream.len(),
            content_stream
        );
        out.extend_from_slice(content_obj.as_bytes());
    }

    // XRef table
    let xref_offset = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n", total_objects + 1).as_bytes());
    out.extend_from_slice(b"0000000000 65535 f \n");
    for obj_id in 1..=total_objects {
        out.extend_from_slice(format!("{:010} 00000 n \n", offsets[obj_id]).as_bytes());
    }

    // Trailer
    let trailer = format!(
        "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
        total_objects + 1,
        xref_offset
    );
    out.extend_from_slice(trailer.as_bytes());

    Ok(out)
}
