/**
 * A short line with an icon right beside it is a list row ("🔔 Get reminders
 * before your PUC expires"), and a list row is body copy, not subtext.
 */
const ICON_TYPES = new Set([
  "VECTOR",
  "BOOLEAN_OPERATION",
  "INSTANCE",
  "FRAME",
  "GROUP",
  "COMPONENT",
  "ELLIPSE",
  "RECTANGLE",
  "STAR",
  "POLYGON",
  "LINE",
]);

/** Icon-sized: big enough to be a glyph, small enough not to be a picture. */
const MIN_ICON = 12;
const MAX_ICON = 48;
/** How far the icon's edge can sit from the text's and still read as a pair. */
const MAX_GAP = 24;
/** Rows are usually nested a couple of levels: Row > Icon, Row > Text frame > Text. */
const LEVELS = 3;

export function hasIconBeside(text: TextNode): boolean {
  const box = text.absoluteBoundingBox;
  if (!box) return false;

  let branch: BaseNode = text;
  let container: BaseNode | null = text.parent;
  for (let level = 0; container && level < LEVELS && container.type !== "PAGE" && container.type !== "SECTION"; level += 1) {
    if ("children" in container) {
      for (const sibling of container.children) {
        if (sibling === branch || sibling.type === "TEXT" || sibling.visible === false) continue;
        if (!ICON_TYPES.has(sibling.type)) continue;
        const icon = sibling.absoluteBoundingBox;
        if (!icon) continue;
        if (icon.width < MIN_ICON || icon.height < MIN_ICON || icon.width > MAX_ICON || icon.height > MAX_ICON) continue;

        // Same row: they share at least half the shorter one's height.
        const shared = Math.min(box.y + box.height, icon.y + icon.height) - Math.max(box.y, icon.y);
        if (shared < Math.min(box.height, icon.height) * 0.5) continue;

        // The icon leads: its right edge is just left of the text.
        const gap = box.x - (icon.x + icon.width);
        if (gap >= -2 && gap <= MAX_GAP) return true;
      }
    }
    branch = container;
    container = container.parent;
  }
  return false;
}
