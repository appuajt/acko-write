import { createWorker } from "tesseract.js";

export type OcrProgress = (percent: number, status: string) => void;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrLine {
  text: string;
  box: Box;
}

export interface OcrResult {
  text: string;
  lines: OcrLine[];
  width: number;
  height: number;
}

export async function imageSize(url: string): Promise<{ width: number; height: number }> {
  const img = await loadImage(url);
  return { width: img.naturalWidth, height: img.naturalHeight };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/** Tesseract reads small UI type badly. Scaling up first is the single biggest
 *  accuracy win on a 1x mobile screenshot. */
const TARGET_WIDTH = 1500;
const MAX_SCALE = 4;

async function upscale(img: HTMLImageElement): Promise<{ blob: Blob; scale: number }> {
  const scale = Math.min(MAX_SCALE, Math.max(1, Math.round(TARGET_WIDTH / img.naturalWidth)));
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth * scale;
  canvas.height = img.naturalHeight * scale;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("could not rasterise");
  return { blob, scale };
}

interface OcrWord {
  text: string;
  bbox: Box;
}

/** OCR reads a row of side-by-side UI as one line. Split where the gap between
 *  words is far wider than the type is tall — that's a layout gap, not a space. */
function splitByGaps(words: OcrWord[]): OcrWord[][] {
  const real = words.filter((w) => w.text.trim().length > 0);
  if (real.length === 0) return [];

  const heights = real.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
  const threshold = heights[Math.floor(heights.length / 2)] * 1.8;

  const groups: OcrWord[][] = [[real[0]]];
  for (let i = 1; i < real.length; i += 1) {
    const gap = real[i].bbox.x0 - real[i - 1].bbox.x1;
    if (gap > threshold) groups.push([real[i]]);
    else groups[groups.length - 1].push(real[i]);
  }
  return groups;
}

function unionBox(words: OcrWord[]): Box {
  return {
    x0: Math.min(...words.map((w) => w.bbox.x0)),
    y0: Math.min(...words.map((w) => w.bbox.y0)),
    x1: Math.max(...words.map((w) => w.bbox.x1)),
    y1: Math.max(...words.map((w) => w.bbox.y1)),
  };
}

/** A string that wraps onto two visual lines is reported as two OCR lines, which
 *  would flag half a sentence. Stitch a line back onto the previous one only when
 *  it really looks like a continuation: same left edge, same type size, tight gap,
 *  and the previous line didn't end on a full stop. */
function mergeWrapped(lines: OcrLine[], imageWidth: number): OcrLine[] {
  const out: OcrLine[] = [];

  for (const line of lines) {
    const height = line.box.y1 - line.box.y0;

    // Side-by-side elements interleave once sorted by y, so the continuation of
    // a string may be several entries back. Search for the nearest line in the
    // same column rather than only checking the previous one.
    let target: OcrLine | undefined;
    for (let i = out.length - 1; i >= 0 && i >= out.length - 4; i -= 1) {
      const candidate = out[i];
      const candidateHeight = candidate.box.y1 - candidate.box.y0;
      const gap = line.box.y0 - candidate.box.y1;

      // Box height swings with ascenders and descenders — "my passport" measures
      // shorter than "What should i do if i lose" at the same type size — so this
      // tolerance has to be generous or real continuations get rejected.
      const sameSize =
        Math.abs(candidateHeight - height) <= Math.max(candidateHeight, height) * 0.45;
      const sameLeft = Math.abs(candidate.box.x0 - line.box.x0) < imageWidth * 0.04;
      const tightGap = gap > -candidateHeight * 0.3 && gap < candidateHeight * 0.75;
      const unfinished = !/[.!?]$/.test(candidate.text);

      if (sameSize && sameLeft && tightGap && unfinished) {
        target = candidate;
        break;
      }
    }

    if (target) {
      target.text = `${target.text} ${line.text}`;
      target.box = {
        x0: Math.min(target.box.x0, line.box.x0),
        y0: Math.min(target.box.y0, line.box.y0),
        x1: Math.max(target.box.x1, line.box.x1),
        y1: Math.max(target.box.y1, line.box.y1),
      };
      continue;
    }

    out.push({ text: line.text, box: { ...line.box } });
  }

  return out;
}

/** Icons and chrome come back as nonsense like "[a] [w] © [2]" — keep only
 *  lines that actually read as words. */
function looksLikeCopy(text: string, confidence: number): boolean {
  if (confidence < 60) return false;
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  if (letters < 4) return false;
  return letters / text.replace(/\s/g, "").length > 0.6;
}

/** Reads a screenshot and returns each line of copy with where it sits in the image. */
export async function readImage(url: string, onProgress?: OcrProgress): Promise<OcrResult> {
  const worker = await createWorker("eng", 1, {
    logger: (m) => onProgress?.(Math.round((m.progress ?? 0) * 100), m.status ?? ""),
    errorHandler: (e) => console.error("[ocr] worker error", e),
  });

  try {
    const img = await loadImage(url);
    const { blob, scale } = await upscale(img);

    // blocks are off by default, and they're what carry the bounding boxes.
    const { data } = await worker.recognize(blob, {}, { text: true, blocks: true });

    const lines: OcrLine[] = (data.blocks ?? []).flatMap((block) =>
      block.paragraphs.flatMap((paragraph) =>
        paragraph.lines.flatMap((line) =>
          splitByGaps(line.words).flatMap((group) => {
            const text = group
              .map((w) => w.text)
              .join(" ")
              .trim();
            if (!looksLikeCopy(text, line.confidence)) return [];
            // boxes come back in upscaled space, so bring them back to the original
            const box = unionBox(group);
            return [
              {
                text,
                box: {
                  x0: box.x0 / scale,
                  y0: box.y0 / scale,
                  x1: box.x1 / scale,
                  y1: box.y1 / scale,
                },
              },
            ];
          }),
        ),
      ),
    );

    const merged = mergeWrapped(
      [...lines].sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0),
      img.naturalWidth,
    );

    return {
      text: merged.map((l) => l.text).join("\n"),
      lines: merged,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } finally {
    await worker.terminate();
  }
}

export function imageFromClipboard(items: DataTransferItemList | null): File | null {
  if (!items) return null;
  for (const item of Array.from(items)) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}
