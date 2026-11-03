import type { Box } from "./ocr";
import { byImportance, suggest, worstOf } from "./rules/suggest";
import type { ContentType, Finding, Severity } from "./rules/types";

/** One string read off a screen. `contentType` comes from the vision model when
 *  a key is set; without one every string is untyped. */
export interface ScreenString {
  text: string;
  box: Box;
  contentType: ContentType;
  role?: string;
}

export interface Row {
  id: string;
  /** What the string is — "cta", "heading" — when we were able to tell. */
  role?: string;
  /** The offending string, exactly as it appears on screen. */
  text: string;
  /** The rules it breaks, deduped. */
  why: string[];
  /** The same string with the mechanical fixes applied — null when the fix
   *  needs human judgement, so what you copy is always safe to paste. */
  corrected: string | null;
  box: Box;
  findings: Finding[];
  worst: Severity;
}

const RANK: Record<Severity, number> = { error: 3, warning: 2, suggestion: 1 };

/** Without a vision key we can't tell a button from a label, so every string is
 *  analysed as untyped copy and type-specific rules never run. */
export const UNTYPED: ContentType = "generic";

/** Each string is its own piece of copy, so each gets analysed on its own —
 *  against its own content type where we know it. */
export function buildRows(strings: ScreenString[]): Row[] {
  return strings
    .map((line, i) => {
      const { findings, corrected } = suggest(line.text, line.contentType);
      return {
        id: `row${i}`,
        role: line.role,
        text: line.text,
        why: [...new Set(findings.map((f) => f.message))],
        corrected,
        box: line.box,
        findings,
        worst: worstOf(findings),
      };
    })
    .filter((row) => row.findings.length > 0)
    .sort((a, b) => RANK[b.worst] - RANK[a.worst] || a.box.y0 - b.box.y0);
}

export const GLASS_SEVERITY: Record<
  Severity,
  { tint: string; glow: string; stroke: string; dot: string; chip: string; label: string }
> = {
  error: {
    tint: "rgb(244 63 94 / 0.2)",
    glow: "rgb(244 63 94 / 0.55)",
    stroke: "#fb7185",
    dot: "bg-rose-400",
    chip: "bg-rose-400/10 text-rose-300 ring-rose-400/25",
    label: "Must fix",
  },
  warning: {
    tint: "rgb(245 158 11 / 0.2)",
    glow: "rgb(245 158 11 / 0.55)",
    stroke: "#fbbf24",
    dot: "bg-amber-400",
    chip: "bg-amber-400/10 text-amber-300 ring-amber-400/25",
    label: "Worth a look",
  },
  suggestion: {
    tint: "rgb(139 92 246 / 0.22)",
    glow: "rgb(139 92 246 / 0.55)",
    stroke: "#a78bfa",
    dot: "bg-violet-400",
    chip: "bg-violet-400/10 text-violet-300 ring-violet-400/25",
    label: "Could be better",
  },
};

export { byImportance };
