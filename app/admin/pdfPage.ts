import jbig2 from "pdfjs-dist/wasm/jbig2.wasm?url";
import openjpeg from "pdfjs-dist/wasm/openjpeg.wasm?url";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { MAX_CROP_PIXELS, MAX_PHOTO_PIXELS } from "./photoImport";

// Scanned PDFs often hold JBIG2 or JPEG 2000 images; Vite hashes file names, so pdf.js cannot build these URLs itself.
const decoders: Record<string, string> = { "jbig2.wasm": jbig2, "openjpeg.wasm": openjpeg };
class DecoderFactory {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = decoders[filename];
    const response = url ? await fetch(url) : null;
    if (!response?.ok) throw new Error(`Missing PDF decoder: ${filename}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

// Pixels per PDF point: at least 300 DPI, the scan's own resolution, and as sharp as still lets the whole page be one crop.
export function pdfScale(width: number, height: number, imagePixels: number): number {
  const area = width * height;
  return Math.min(Math.sqrt(MAX_PHOTO_PIXELS / area), Math.max(300 / 72, Math.sqrt(MAX_CROP_PIXELS / area), Math.sqrt(imagePixels / area)));
}

export async function renderPdfPage(file: File, pageNumber: number): Promise<{ image: Blob; pages: number }> {
  // Loaded only when an admin picks a PDF; the legacy build carries the polyfills older browsers need.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), BinaryDataFactory: DecoderFactory, useWorkerFetch: false });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(pageNumber);
    const { fnArray, argsArray } = await page.getOperatorList();
    let imagePixels = 0;
    fnArray.forEach((fn, i) => {
      if (fn === pdfjs.OPS.paintImageXObject) imagePixels += argsArray[i][1] * argsArray[i][2];
      else if (fn === pdfjs.OPS.paintImageMaskXObject) imagePixels += argsArray[i][0].width * argsArray[i][0].height;
    });
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: pdfScale(size.width, size.height, imagePixels) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!image) throw new Error("PDF page is too large for this browser");
    return { image, pages: pdf.numPages };
  } finally { await task.destroy(); }
}
