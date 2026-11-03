import type { Box } from "./ocr";
import type { ContentType } from "./rules/types";

export interface Detected {
  contentType: ContentType;
  role?: string;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function distance(a: Rgb, b: Rgb): number {
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
}

function medianColour(samples: Rgb[]): Rgb {
  const pick = (key: keyof Rgb) => {
    const sorted = samples.map((s) => s[key]).sort((x, y) => x - y);
    return sorted[Math.floor(sorted.length / 2)] ?? 255;
  };
  return { r: pick("r"), g: pick("g"), b: pick("b") };
}

function read(data: ImageData, x: number, y: number): Rgb | null {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= data.width || py >= data.height) return null;
  const i = (py * data.width + px) * 4;
  return { r: data.data[i], g: data.data[i + 1], b: data.data[i + 2] };
}

/** Samples a ring around the text at a given distance out. */
function ring(data: ImageData, box: Box, pad: number): Rgb[] {
  const samples: Rgb[] = [];
  for (let t = 0; t <= 1; t += 0.05) {
    const x = box.x0 + (box.x1 - box.x0) * t;
    for (const y of [box.y0 - pad, box.y1 + pad]) {
      const px = read(data, x, y);
      if (px) samples.push(px);
    }
  }
  for (let t = 0; t <= 1; t += 0.1) {
    const y = box.y0 + (box.y1 - box.y0) * t;
    for (const x of [box.x0 - pad, box.x1 + pad]) {
      const px = read(data, x, y);
      if (px) samples.push(px);
    }
  }
  return samples;
}

/** A filled button is a solid block that differs from whatever sits around it.
 *  Comparing a near ring to a far ring finds that edge; comparing to one global
 *  page colour does not, because cards and tinted headers aren't the page. */
function looksFilled(data: ImageData, box: Box): boolean {
  const height = box.y1 - box.y0;
  const near = ring(data, box, Math.max(3, height * 0.4));
  const far = ring(data, box, Math.max(10, height * 1.5));
  if (near.length < 8 || far.length < 8) return false;

  const nearColour = medianColour(near);
  const farColour = medianColour(far);

  const nearUniform = near.filter((s) => distance(s, nearColour) > 70).length / near.length < 0.2;
  return nearUniform && distance(nearColour, farColour) > 120;
}

/**
 * Works out what each string is from the picture alone — no model, no network.
 *
 * A filled button is a solid block of colour behind the text that differs from
 * the page. Headings are simply the largest type. Both are reliable; outline
 * buttons and text links are not detectable this way and come back as labels.
 */
export function detectRoles(
  image: HTMLImageElement,
  boxes: Box[],
): (Detected & { confident: boolean })[] {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return boxes.map(() => ({ contentType: "generic", confident: false }));

  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const heights = boxes.map((b) => b.y1 - b.y0).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 1;

  return boxes.map((box) => {
    const height = box.y1 - box.y0;

    if (looksFilled(data, box)) {
      return { contentType: "cta" as ContentType, role: "button", confident: true };
    }
    if (height > medianHeight * 1.45) {
      return { contentType: "heading" as ContentType, role: "heading", confident: true };
    }
    if (height < medianHeight * 0.8) {
      return { contentType: "generic" as ContentType, role: "label", confident: false };
    }
    return { contentType: "generic" as ContentType, role: undefined, confident: false };
  });
}
