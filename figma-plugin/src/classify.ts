import type { ContentType } from "../../src/lib/rules/types";
import { loadingCue, loadingScreenCue, loneEllipsisCue } from "../../src/lib/loadingCue";

export type ClassifySource = "component" | "style" | "layer" | "content" | "screen" | "layout" | "unknown";

export interface Classified {
  contentType: ContentType;
  role: string;
  /** Where the answer came from, so the UI can be honest about confidence. */
  source: ClassifySource;
  /** The component or layer name it matched on — shown in the panel so a wrong
   *  call is diagnosable instead of mysterious. */
  matchedName?: string;
  /** Set when a name said "heading" but the text isn't bold, so it was treated as
   *  plain text instead. Kept so the panel can say why, rather than leave it
   *  looking as though nothing was noticed. */
  notBold?: string;
}

/** Semibold and heavier counts as bold. A heading in regular or medium weight is
 *  almost always body copy that happens to live in a layer called "Title". */
const BOLD_FROM = 600;

function isBold(node: TextNode): boolean {
  try {
    const weight = node.fontWeight;
    if (typeof weight === "number") return weight >= BOLD_FROM;
    // Mixed weights: go by how the text starts, which is what a reader sees first.
    const first = node.getRangeFontWeight(0, 1);
    return typeof first === "number" && first >= BOLD_FROM;
  } catch {
    return false;
  }
}

/** Matched against component and layer names, most specific first. */
const PATTERNS: { pattern: RegExp; contentType: ContentType; role: string }[] = [
  // Text-only actions. Listed before "button" so "Button/Tertiary" is a link.
  { pattern: /\b(link|text[-\s]?button|tertiary|ghost)\b/i, contentType: "link", role: "link" },
  { pattern: /\b(cta|button|btn)\b/i, contentType: "cta", role: "button" },
  { pattern: /\b(search|input|field|textfield|text-field|placeholder)\b/i, contentType: "helper", role: "input" },
  { pattern: /\b(error|failure|invalid)\b/i, contentType: "error", role: "error" },
  { pattern: /\b(success|confirmation|confirmed)\b/i, contentType: "success", role: "success" },
  { pattern: /\b(empty|zero[-\s]?state|placeholder[-\s]?state)\b/i, contentType: "empty", role: "empty state" },
  { pattern: /\b(loading|loader|skeleton|spinner|shimmer|waiting|processing[-\s]?(?:state|screen|loader|indicator))\b/i, contentType: "loading", role: "loading" },
  { pattern: /\b(alert|banner|toast|snackbar|nudge|callout)\b/i, contentType: "alert", role: "nudge" },
  { pattern: /\b(sub[-\s]?(?:text|title|heading|header)|subtext|subtitle)\b/i, contentType: "subtext", role: "subtext" },
  { pattern: /\b(heading|header|title|h1|h2|h3)\b/i, contentType: "heading", role: "heading" },
  { pattern: /\b(helper|hint|caption|footnote|disclaimer)\b/i, contentType: "helper", role: "helper" },
  { pattern: /\b(body|paragraph|description)\b/i, contentType: "body", role: "body" },
];

function match(name: string): { contentType: ContentType; role: string } | null {
  for (const entry of PATTERNS) {
    if (entry.pattern.test(name)) return { contentType: entry.contentType, role: entry.role };
  }
  return null;
}

/** Component names are authoritative — a string inside a Button instance is a
 *  button, no inference required. Layer names are a decent second source;
 *  relative type size is the last resort. */
function classifyByName(node: TextNode): Classified {
  let current: BaseNode | null = node.parent;
  let depth = 0;
  let nearestComponent: string | undefined;
  let notBold: string | undefined;

  // A name can say "heading", but only bold text is treated as one.
  const rejected = (hit: { contentType: ContentType }, name: string): boolean => {
    if (hit.contentType !== "heading" || isBold(node)) return false;
    notBold ??= name;
    return true;
  };

  while (current && depth < 6) {
    if (current.type === "INSTANCE") {
      const main = current.mainComponent;
      const names = [
        main?.parent?.name,
        main?.name,
        current.name,
        ...variantValues(current),
      ].filter(Boolean) as string[];

      const hits = names
        .map((name) => ({ name, hit: match(name) }))
        .filter((entry): entry is { name: string; hit: { contentType: ContentType; role: string } } =>
          entry.hit !== null,
        );

      const usable = hits.filter((entry) => !rejected(entry.hit, entry.name));

      // Any sign it's a link wins over "Button" in a parent set's name.
      const found = usable.find((entry) => entry.hit.contentType === "link") ?? usable[0];

      if (found) {
        // A filled button has a background; a text button doesn't. Name alone
        // can't tell them apart, but the picture can.
        if (found.hit.contentType === "cta" && hasNoBoundingBox(current)) {
          return { contentType: "link", role: "link", source: "component", matchedName: found.name };
        }
        return { ...found.hit, source: "component", matchedName: found.name };
      }
      // Remember the nearest component even when nothing matched, so the panel
      // can show what it saw and the patterns can be corrected.
      if (!nearestComponent) nearestComponent = main?.name ?? current.name;
    }
    current = current.parent;
    depth += 1;
  }

  // The text style names the typographic role outright — "Heading/Large",
  // "Body/Medium" — which is far better evidence than font size.
  const styleName = textStyleName(node);
  if (styleName) {
    const hit = match(styleName);
    if (hit && !rejected(hit, styleName)) return { ...hit, source: "style", matchedName: styleName };
  }

  const byLayer = match(node.name);
  if (byLayer && !rejected(byLayer, node.name)) {
    return { ...byLayer, source: "layer", matchedName: node.name };
  }

  // No size-based guess. Calling body copy a heading because it happens to be
  // large made the panel wrong more often than it made it useful; unknown means
  // only the universal rules run, which is safe.
  return {
    contentType: "generic",
    role: "text",
    source: "unknown",
    matchedName: styleName ?? nearestComponent ?? node.name,
    notBold,
  };
}

function textStyleName(node: TextNode): string | undefined {
  const id = node.textStyleId;
  if (!id || id === figma.mixed) return undefined;
  try {
    return figma.getStyleById(id as string)?.name ?? undefined;
  } catch {
    return undefined;
  }
}

/** "Type=Tertiary, Size=M" — variant values often say what a name doesn't. */
function variantValues(instance: InstanceNode): string[] {
  try {
    return Object.values(instance.componentProperties)
      .filter((property) => property.type === "VARIANT")
      .map((property) => String(property.value));
  } catch {
    return [];
  }
}

function paintVisible(paints: readonly Paint[] | typeof figma.mixed): boolean {
  if (paints === figma.mixed) return true; // can't tell, so assume it has one
  return paints.some((paint) => paint.visible !== false && (paint.opacity ?? 1) > 0);
}

function drawsBox(node: SceneNode): boolean {
  if ("fills" in node && paintVisible(node.fills)) return true;
  if ("strokes" in node && node.strokes.length > 0 && paintVisible(node.strokes)) return true;
  return false;
}

/**
 * A text button is just words — no fill, no outline. A filled or outlined
 * button draws a box, either on the instance itself or on a background layer
 * inside it. Icons also have fills, so only a layer covering most of the
 * button counts as its background.
 */
function hasNoBoundingBox(instance: InstanceNode): boolean {
  if (drawsBox(instance)) return false;

  for (const child of instance.children) {
    if (child.type === "TEXT") continue;
    const coversMost =
      child.width >= instance.width * 0.6 && child.height >= instance.height * 0.6;
    if (coversMost && drawsBox(child)) return false;
  }
  return true;
}

/** Types a name says little about, which wording is allowed to overrule. A string
 *  named "Body" that says "Please wait…" is loading copy; one inside a Button
 *  component is still a button whatever it says. */
const WEAK_TYPES: ContentType[] = ["generic", "body", "helper"];

/**
 * Component, text style and layer names are the strongest evidence and go first.
 * When they say nothing useful, the words themselves are the next best signal.
 */
export interface ScreenInfo {
  name: string;
  /** How many text layers the screen holds. */
  texts: number;
}

export function classify(node: TextNode, aloneOnScreen = false, screen?: ScreenInfo): Classified {
  const byName = classifyByName(node);

  // A screen called "Loading" with a handful of lines on it is a loading screen.
  // Like a lone ellipsis, this outranks a layer called "Title" but not a button,
  // a link or an error.
  if (screen && !["cta", "link", "error"].includes(byName.contentType)) {
    const named = loadingScreenCue(screen.name, screen.texts);
    if (named) return { contentType: "loading", role: "loading", source: "screen", matchedName: named };
  }

  // One line of copy on a screen, and it trails off: that's a loading screen.
  // The screen itself is the evidence, so this outranks a layer called "Title"
  // — but not a button or link, which are judged by what they are.
  if (aloneOnScreen && !["cta", "link", "error"].includes(byName.contentType)) {
    const lone = loneEllipsisCue(node.characters);
    if (lone) return { contentType: "loading", role: "loading", source: "content", matchedName: lone };
  }

  if (!WEAK_TYPES.includes(byName.contentType)) return byName;

  const cue = loadingCue(node.characters);
  if (!cue) return byName;

  return { contentType: "loading", role: "loading", source: "content", matchedName: cue };
}
