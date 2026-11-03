import type { Box } from "./ocr";
import type { ContentType } from "./rules/types";

const MODEL = "gemini-2.0-flash";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export const VISION_KEY: string | undefined = import.meta.env.VITE_GEMINI_API_KEY || undefined;

/** Roles the model is allowed to assign, mapped onto our own content types. */
const ROLE_TO_TYPE: Record<string, ContentType> = {
  cta: "cta",
  heading: "heading",
  body: "body",
  label: "helper",
  helper: "helper",
  placeholder: "helper",
  error: "error",
  success: "success",
  empty: "empty",
  loading: "loading",
  alert: "alert",
};

export interface VisionLine {
  text: string;
  role: string;
  contentType: ContentType;
  box: Box;
}

const PROMPT = `You are looking at a screenshot of a mobile app screen.

List every piece of user-facing text you can read, in reading order.

For each one give:
- "text": the string exactly as written, including any spelling or casing mistakes. Never correct it.
- "role": one of cta, heading, body, label, placeholder, error, success, empty, loading, alert
- "box_2d": [ymin, xmin, ymax, xmax] normalised to 0-1000

Rules for "role":
- "cta" ONLY for a real tappable action control: a filled or outlined button, or a clear text link that performs an action. A primary CTA is usually a prominent filled button.
- "placeholder" for greyed-out prompt text inside an input or search field.
- "label" for short static labels, tab names, eyebrow text and nav item captions.
- "heading" for titles and section headers.
- "body" for descriptive or explanatory sentences.
- Suggestion chips and quick-reply pills that merely fill a search box are "label", NOT "cta".

If one string wraps across multiple lines, return it once as a single string.
Ignore icons, logos and the status bar.`;

const SCHEMA = {
  type: "object",
  properties: {
    strings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          role: { type: "string" },
          box_2d: { type: "array", items: { type: "number" } },
        },
        required: ["text", "role", "box_2d"],
      },
    },
  },
  required: ["strings"],
};

async function toBase64(url: string): Promise<{ data: string; mimeType: string }> {
  const blob = await (await fetch(url)).blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  return { data, mimeType: blob.type || "image/png" };
}

export async function readScreenWithVision(
  url: string,
  width: number,
  height: number,
  apiKey: string,
): Promise<VisionLine[]> {
  const { data, mimeType } = await toBase64(url);

  const response = await fetch(`${ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mimeType, data } }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
  });

  if (!response.ok) {
    throw new Error(`Vision request failed (${response.status}): ${await response.text()}`);
  }

  const payload = await response.json();
  const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error("Vision returned no content");

  const parsed = JSON.parse(raw) as {
    strings?: { text: string; role: string; box_2d: number[] }[];
  };

  return (parsed.strings ?? [])
    .filter((entry) => entry.text?.trim() && Array.isArray(entry.box_2d))
    .map((entry) => {
      const [ymin = 0, xmin = 0, ymax = 0, xmax = 0] = entry.box_2d;
      const role = entry.role?.toLowerCase() ?? "body";
      return {
        text: entry.text.trim(),
        role,
        contentType: ROLE_TO_TYPE[role] ?? "generic",
        box: {
          x0: (xmin / 1000) * width,
          y0: (ymin / 1000) * height,
          x1: (xmax / 1000) * width,
          y1: (ymax / 1000) * height,
        },
      };
    });
}
