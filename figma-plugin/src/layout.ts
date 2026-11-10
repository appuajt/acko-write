import type { ContentType } from "../../src/lib/rules/types";

/** One text layer on a screen, reduced to what position and size can say. */
export interface Placed {
  id: string;
  contentType: ContentType;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

export interface Placement {
  contentType: "subtext" | "body";
  /** The heading it sits under, quoted back in the panel. */
  under: string;
  /** Whether that heading is a section header or the page/modal title. */
  kind: "section" | "title";
}

/** How far below a heading text can start and still belong to it, in multiples
 *  of its own type size, with a floor for small text. */
const GAP_IN_LINES = 2;
const MIN_GAP = 24;
/** How far its left edge can sit from the heading's and still line up. */
const ALIGN_TOLERANCE = 24;

/** Copy whose name or wording leaves room to be either; position settles it. */
const SETTLED_BY_POSITION: ContentType[] = ["generic", "body", "subtext"];

const centre = (p: Placed) => p.x + p.width / 2;

/** Left-aligned or centred with the heading. A heading box often spans the whole
 *  width, so merely overlapping it proves nothing. */
function linesUp(heading: Placed, text: Placed): boolean {
  return (
    Math.abs(heading.x - text.x) <= ALIGN_TOLERANCE ||
    Math.abs(centre(heading) - centre(text)) <= ALIGN_TOLERANCE
  );
}

/**
 * A page or modal title is the biggest heading on the screen, and the topmost
 * when sizes tie. Every other heading, lower down and no larger, is a section
 * header. Text directly beneath a section header is subtext; text directly
 * beneath the title is a paragraph.
 */
export function placeBySection(items: Placed[]): Map<string, Placement> {
  const placed = new Map<string, Placement>();
  const headings = items.filter((item) => item.contentType === "heading");
  if (headings.length === 0) return placed;

  const title = [...headings].sort((a, b) => b.fontSize - a.fontSize || a.y - b.y)[0];
  const isSection = (heading: Placed) =>
    heading.id !== title.id && heading.y > title.y && heading.fontSize <= title.fontSize;

  for (const item of items) {
    if (!SETTLED_BY_POSITION.includes(item.contentType)) continue;

    const maxGap = Math.max(MIN_GAP, item.fontSize * GAP_IN_LINES);
    let nearest: Placed | undefined;
    let nearestGap = Infinity;
    for (const heading of headings) {
      const gap = item.y - (heading.y + heading.height);
      if (gap < -2 || gap > maxGap || !linesUp(heading, item)) continue;
      if (gap < nearestGap) {
        nearest = heading;
        nearestGap = gap;
      }
    }
    if (!nearest) continue;

    placed.set(item.id, isSection(nearest)
      ? { contentType: "subtext", under: nearest.text, kind: "section" }
      : { contentType: "body", under: nearest.text, kind: "title" });
  }
  return placed;
}
