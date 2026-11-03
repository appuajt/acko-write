/** One paragraph of a text layer, with exactly where it sits in that layer. */
export interface Line {
  /** What the rules read: trimmed, whitespace collapsed, list marker removed. */
  text: string;
  /** Where that text starts and ends in the layer's characters. */
  start: number;
  end: number;
  /** The exact characters at [start, end), so a fix can confirm nothing moved. */
  raw: string;
}

/** Bullets someone typed by hand. Figma's own list formatting adds no characters
 *  at all, so those lists need no handling here. */
const TYPED_MARKER = /^[ \t]*(?:[•·▪◦‣⁃●○■□–—-]|\*|\d+[.)])[ \t]+/;

/**
 * Splits a text layer into the paragraphs a reader sees.
 *
 * Figma keeps a whole bulleted list in one layer with a line break between
 * items. Reading that as one string turns five short bullets into a single
 * 40-word "sentence", which then gets told to split itself in two. Each
 * paragraph is its own piece of copy.
 *
 * Only a real line break ends a paragraph. Shift+Enter (U+2028) is a forced
 * wrap inside one sentence, so it stays part of the line.
 */
export function splitLines(characters: string): Line[] {
  const lines: Line[] = [];
  const paragraph = /[^\n]+/g;
  let match: RegExpExecArray | null;

  while ((match = paragraph.exec(characters)) !== null) {
    const marker = TYPED_MARKER.exec(match[0])?.[0].length ?? 0;
    const body = match[0].slice(marker);
    const trimmed = body.trim();
    if (!trimmed) continue;

    const start = match.index + marker + (body.length - body.trimStart().length);
    const end = start + trimmed.length;
    lines.push({
      text: trimmed.replace(/\s+/g, " "),
      start,
      end,
      raw: characters.slice(start, end),
    });
  }
  return lines;
}
