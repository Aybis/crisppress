import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compressImage, wrapImagesInPdf } from './compressor.js';
import type { CompressionOptions } from '../shared/types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 120 * 1024 * 1024, // 120 MB per file
    files: 50,
  },
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, engine: 'sharp+libvips+mozjpeg+pdf-lib' });
});

app.post('/api/compress', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided.' });
      return;
    }

    let options: Partial<CompressionOptions> = {};
    if (typeof req.body?.options === 'string') {
      try {
        options = JSON.parse(req.body.options);
      } catch {
        res.status(400).json({ error: 'Invalid JSON in options field.' });
        return;
      }
    }

    const originalSizeOverride = Number(req.body?.originalSize);
    const { buffer, meta } = await compressImage(
      req.file.buffer,
      req.file.originalname || 'image.png',
      options
    );

    // If caller supplied a pre-rasterized PDF page or source byte size, compute honest savings
    if (Number.isFinite(originalSizeOverride) && originalSizeOverride > 0) {
      meta.originalSize = originalSizeOverride;
      meta.savedBytes = originalSizeOverride - meta.compressedSize;
      meta.savedPercent = Number(((meta.savedBytes / originalSizeOverride) * 100).toFixed(1));
    }

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-Compression-Meta', JSON.stringify(meta));
    res.setHeader('Access-Control-Expose-Headers', 'X-Compression-Meta');
    res.send(buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Compression failed';
    console.error('[compress error]', err);
    res.status(500).json({ error: message });
  }
});

app.post('/api/export-pdf', upload.array('files', 50), async (req, res) => {
  try {
    const files = (req.files as Express.Multer.File[]) || [];
    if (!files.length) {
      res.status(400).json({ error: 'No images provided for PDF export.' });
      return;
    }

    const pdfBuffer = await wrapImagesInPdf(
      files.map((f) => ({ buffer: f.buffer, mime: f.mimetype || 'image/jpeg' }))
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader('Content-Disposition', 'attachment; filename="crisppress-export.pdf"');
    res.send(pdfBuffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'PDF export failed';
    console.error('[export-pdf error]', err);
    res.status(500).json({ error: message });
  }
});

// Serve built frontend in production
const distDir = resolve(__dirname, '../dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(resolve(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`CrispPress engine listening on http://localhost:${PORT}`);
});
