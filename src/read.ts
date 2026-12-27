import { extract } from "./extract";
import { counter } from "./counter";
import { heading, visualLines } from "./grabTrip";
import type { Kind } from "./db";
import { createWorker } from "tesseract.js";
import exifr from "exifr";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
const ocrUrl = new URL("./ocr/", document.baseURI).href;
export async function read(
  blob: Blob,
  pdf: boolean,
  progress: (p: string) => void,
  signal: AbortSignal,
  kind: Kind = "Other",
) {
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let exif = "",
    text = "",
    stamp = "";
  const scores: number[] = [];
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d")!;
  signal.onabort = () => void worker?.terminate();
  async function scan() {
    signal.throwIfAborted();
    worker ??= await createWorker("eng+chi_sim", 1, {
      cacheMethod: "none",
      workerPath: ocrUrl + "worker.min.js",
      corePath: ocrUrl + "tesseract-core-lstm.wasm.js",
      langPath: ocrUrl,
      logger: (m) =>
        progress(m.status + " " + Math.round(m.progress * 100) + "%"),
    });
    signal.throwIfAborted();
    const { data } = await worker.recognize(canvas);
    scores.push(data.confidence);
    return data.text;
  }
  try {
    if (pdf) {
      const lib = await import("pdfjs-dist");
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      const file = await lib.getDocument({ data: await blob.arrayBuffer() })
        .promise;
      try {
        for (let i = 1; i <= file.numPages; i++) {
          signal.throwIfAborted();
          progress("Page " + i + " / " + file.numPages);
          const page = await file.getPage(i);
          const items = (await page.getTextContent()).items;
          let part = items
            .map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : " ") : ""))
            .join("");
          if (heading.test(part) || /your\s*trip\s*$/i.test(text)) {
            const layout = visualLines(items);
            if (heading.test(layout)) part = layout;
          }
          if (part.trim().length < 12) {
            const v = page.getViewport({
              scale: Math.min(
                2.5,
                3000 /
                  Math.max(
                    ...page.getViewport({ scale: 1 }).viewBox.map(Math.abs),
                  ),
              ),
            });
            canvas.width = v.width;
            canvas.height = v.height;
            await page.render({ canvas, viewport: v }).promise;
            part += "\n" + (await scan());
          }
          text += "\n[Page " + i + "]\n" + part;
          page.cleanup();
        }
      } finally {
        await file.destroy();
      }
    } else {
      try {
        const tags = await exifr.parse(blob, { reviveValues: false });
        exif = JSON.stringify(tags || {});
        stamp = String(tags?.DateTimeOriginal || "");
      } catch {}
      const img = await createImageBitmap(blob);
      const scale = Math.min(2, 2600 / Math.max(img.width, img.height));
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.filter = "grayscale(100%) contrast(125%)";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      text = await scan();
      if (
        ["Odometer", "Departure", "Return", "Other"].includes(kind) &&
        /\b(?:range|odo)\b/i.test(text) &&
        !extract(text, kind, "").f.reading
      ) {
        const ratio = Math.min(1, 2600 / Math.max(img.width, img.height));
        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const digits = counter(ctx);
        if (digits)
          text +=
            "\n[Digital display candidate - verify] ODO " + digits + " km";
      }
      img.close();
    }
    return {
      text,
      exif,
      stamp,
      confidence: scores.length ? Math.min(...scores) : null,
    };
  } finally {
    await worker?.terminate();
  }
}
