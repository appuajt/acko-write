import type { Finding, Severity } from "./rules/types";

export interface Segment {
  text: string;
  finding?: Finding;
}

const RANK: Record<Severity, number> = { error: 3, warning: 2, suggestion: 1 };

/** Turns text + findings into a flat, non-overlapping run of spans to render. */
export function buildSegments(text: string, findings: Finding[]): Segment[] {
  const claimed: Finding[] = [];
  const candidates = findings
    .filter((f) => f.scope === "inline")
    .sort((a, b) => a.start - b.start || RANK[b.severity] - RANK[a.severity]);

  for (const finding of candidates) {
    if (finding.start >= finding.end || finding.end > text.length) continue;
    const overlaps = claimed.some((c) => finding.start < c.end && c.start < finding.end);
    if (!overlaps) claimed.push(finding);
  }

  claimed.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let cursor = 0;
  for (const finding of claimed) {
    if (finding.start > cursor) segments.push({ text: text.slice(cursor, finding.start) });
    segments.push({ text: text.slice(finding.start, finding.end), finding });
    cursor = finding.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}
