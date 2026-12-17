import { classify, type Classified, type ScreenInfo } from "./classify";
import { detectChannel, inSystemUi, type Detected } from "./channels";
import { hasIconBeside } from "./icons";
import { splitLines } from "./lines";
import { placeBySection, type Placed, type Placement } from "./layout";
import type { Report, ScannedString, Target, ToPlugin, ToUi } from "./messages";

/** ACKO's content style guide. */
const GUIDE_URL = "https://appuajt.github.io/acko-content-design-system/";

/** Which build this is, so a report can say. Set at build time from package.json. */
const VERSION = __WRIGHT_VERSION__;

function send(message: ToUi): void {
  figma.ui.postMessage(message);
}

function textNodesIn(roots: readonly SceneNode[]): TextNode[] {
  const found: TextNode[] = [];
  for (const root of roots) {
    if (root.type === "TEXT") found.push(root);
    else if ("findAllWithCriteria" in root) {
      found.push(...root.findAllWithCriteria({ types: ["TEXT"] }));
    }
  }
  return found;
}

/** Type size of the first character, which is what a reader sees first. */
function sizeOf(node: TextNode): number | null {
  try {
    const size = node.fontSize;
    if (typeof size === "number") return size;
    const first = node.getRangeFontSize(0, 1);
    return typeof first === "number" ? first : null;
  } catch {
    return null;
  }
}

/** Frame, section or page names that say the screen sits early in a journey, where
 *  a new customer is meeting insurance terms for the first time. Anywhere else the
 *  tool assumes the terms are known and doesn't ask for them to be explained. */
const EARLY_JOURNEY = /\b(onboard\w*|buy\w*|purchase|quote|explainer|learn|welcome|sign[-\s]?up|journey|plan details?|pdp|checkout|get started)\b/i;

function inEarlyJourney(node: BaseNode): boolean {
  for (let current: BaseNode | null = node; current && current.type !== "DOCUMENT"; current = current.parent) {
    if (EARLY_JOURNEY.test(current.name)) return true;
  }
  return false;
}

/** Figma's own bullets and numbering add no characters, so the only way to know a
 *  layer is a list is to ask. A mix of list and plain text counts as a list. */
function hasListFormatting(node: TextNode): boolean {
  try {
    return node.getRangeListOptions(0, node.characters.length) !== "NONE";
  } catch {
    return false;
  }
}

/** What a rule about full stops needs to know: how many sentences, and whether a
 *  single one is closed with a full stop. An ellipsis isn't a full stop. */
function sentenceShape(characters: string): { sentences: number; endsWithFullStop: boolean } {
  const flat = characters.replace(/\s+/g, " ").trim();
  const sentences = flat.split(/[.!?]+/).filter((part) => part.trim()).length;
  return { sentences, endsWithFullStop: sentences === 1 && /[^.]\.$/.test(flat) };
}

/** Nearby copy shown as context. Capped so one long bullet list can't swamp it. */
const CONTEXT_CHARS = 80;
function brief(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > CONTEXT_CHARS ? `${flat.slice(0, CONTEXT_CHARS)}…` : flat;
}

function scan(selectionOnly: boolean): void {
  const selection = figma.currentPage.selection;
  const useSelection = selectionOnly && selection.length > 0;

  const nodes = useSelection
    ? textNodesIn(selection)
    : figma.currentPage.findAllWithCriteria({ types: ["TEXT"] });

  // Copy belongs to the card or frame it sits in, so group siblings together.
  // A string can then be judged against what surrounds it rather than alone.
  const frames = new Map<string, TextNode[]>();
  const frameOf = new Map<string, string>();

  for (const node of nodes) {
    let container: BaseNode | null = node.parent;
    while (container && container.type === "GROUP") container = container.parent;
    const key = container?.id ?? "page";
    frameOf.set(node.id, key);
    const siblings = frames.get(key);
    if (siblings) siblings.push(node);
    else frames.set(key, [node]);
  }

  // A screen is the frame a layer sits in: the top-level frame on the page, or the
  // top-level frame inside a Section. A Section only groups screens, so treating
  // it as one screen lets headings on one screen claim text from another.
  const topFrameOf = (node: TextNode): (BaseNode & ChildrenMixin) | null => {
    let top: BaseNode = node;
    while (
      top.parent &&
      top.parent.type !== "PAGE" &&
      top.parent.type !== "DOCUMENT" &&
      top.parent.type !== "SECTION"
    ) {
      top = top.parent;
    }
    return top === node || !("findAllWithCriteria" in top) ? null : (top as BaseNode & ChildrenMixin);
  };

  // How many text layers a screen holds. One alone says something about that
  // layer; a handful on a screen called "Loading" says the screen is loading.
  const screenTexts = new Map<string, number>();
  const textsOnScreen = (top: BaseNode & ChildrenMixin): number => {
    let count = screenTexts.get(top.id);
    if (count === undefined) {
      count = top.findAllWithCriteria({ types: ["TEXT"] }).filter((t) => t.characters.trim() !== "").length;
      screenTexts.set(top.id, count);
    }
    return count;
  };
  const aloneOnScreen = (node: TextNode): boolean => {
    const top = topFrameOf(node);
    return top ? textsOnScreen(top) === 1 : false;
  };
  const screenOf = (node: TextNode): ScreenInfo | undefined => {
    const top = topFrameOf(node);
    return top ? { name: top.name, texts: textsOnScreen(top) } : undefined;
  };

  // Classifying walks up the layer tree, so remember each answer rather than
  // repeating it for every sibling that asks.
  const classified = new Map<string, Classified>();
  const readByName = (node: TextNode): Classified => {
    const known = classified.get(node.id);
    if (known) return known;
    const fresh = classify(node, aloneOnScreen(node), screenOf(node));
    classified.set(node.id, fresh);
    return fresh;
  };

  // Name and wording can't always tell a subheading from a paragraph, but where
  // the text sits can: under a section header it's subtext, under the page or
  // modal title it's a paragraph. Worked out once per screen.
  const placements = new Map<string, Map<string, Placement>>();
  const placementOf = (node: TextNode): Placement | undefined => {
    const top = topFrameOf(node);
    if (!top) return undefined;
    let placed = placements.get(top.id);
    if (!placed) {
      const items: Placed[] = [];
      for (const text of top.findAllWithCriteria({ types: ["TEXT"] })) {
        const box = text.absoluteBoundingBox;
        const fontSize = sizeOf(text);
        if (!box || fontSize === null || text.characters.trim() === "") continue;
        items.push({
          id: text.id,
          contentType: readByName(text).contentType,
          text: brief(text.characters).slice(0, 40),
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          fontSize,
          ...sentenceShape(text.characters),
          iconBeside: hasIconBeside(text),
        });
      }
      placed = placeBySection(items);
      placements.set(top.id, placed);
    }
    return placed.get(node.id);
  };

  const read = (node: TextNode): Classified => {
    const byName = readByName(node);
    // A loading screen is settled by its name; position has nothing to add.
    if (byName.source === "screen") return byName;
    const placement = placementOf(node);
    if (!placement) return byName;
    const where = placement.kind === "section" ? "section header" : "page title";
    return {
      contentType: placement.contentType,
      role: placement.contentType,
      source: "layout",
      matchedName: `it sits directly under the ${where} “${placement.under}”${placement.note ? `, and ${placement.note}` : ""}`,
    };
  };

  // Push and WhatsApp mock-ups have their own rules, which aren't checked yet. The
  // plugin still recognises them, so the in-app UX rules aren't applied to them by
  // mistake, and then leaves them alone: nothing from those screens is shown.
  const channels = new Map<string, Detected | null>();
  const channelOf = (node: TextNode): Detected | null => {
    const top = topFrameOf(node);
    if (!top) return null;
    if (!channels.has(top.id)) {
      const section = top.parent && top.parent.type === "SECTION" ? top.parent.name : "";
      channels.set(top.id, detectChannel(top, top.name, section));
    }
    return channels.get(top.id) ?? null;
  };

  const strings: ScannedString[] = [];

  for (const node of nodes) {
    // The status bar, home indicator and lock-screen clock belong to the device.
    if (inSystemUi(node)) continue;
    if (channelOf(node)) continue;

    // A layer can hold several paragraphs — a bulleted list is one layer with a
    // line break between items — and each is its own piece of copy.
    const lines = splitLines(node.characters, { listed: hasListFormatting(node) });
    if (lines.length === 0) continue;

    const { contentType, role, source, matchedName, notBold } = read(node);
    const early = inEarlyJourney(node);

    const siblings = (frames.get(frameOf.get(node.id) ?? "page") ?? []).filter(
      (other) => other.id !== node.id,
    );
    const context = siblings.map((other) => brief(other.characters)).filter(Boolean);
    // "Give the next step" is about the message, not the sentence. If a button
    // sits in the same frame, the step is already there.
    const frameHasCta = siblings.some((other) => {
      const type = read(other).contentType;
      return type === "cta" || type === "link";
    });

    for (const line of lines) {
      strings.push({
        target: { nodeId: node.id, start: line.start, end: line.end, raw: line.raw },
        text: line.text,
        contentType,
        role,
        source,
        from: matchedName,
        notBold,
        context: context.slice(0, 4),
        skipRules: frameHasCta ? ["state:no-next-step"] : [],
        earlyJourney: early,
      });
    }
  }

  // Spelling, grammar and the style rules all run in the panel, which is an
  // ordinary browser page. This side only does what needs the Figma API.
  send({
    kind: "scanned",
    scope: useSelection ? "selection" : figma.currentPage.name,
    checked: nodes.length,
    strings,
  });
}

async function applyFix(id: string, targets: Target[], text: string): Promise<void> {
  const byLayer = new Map<string, Target[]>();
  for (const target of targets) {
    const group = byLayer.get(target.nodeId);
    if (group) group.push(target);
    else byLayer.set(target.nodeId, [target]);
  }

  let changed = 0;
  let mixed = 0;
  let stale = 0;

  for (const [nodeId, group] of byLayer) {
    const node = await figma.getNodeByIdAsync(nodeId);
    if (!node || node.type !== "TEXT") {
      stale += group.length;
      continue;
    }

    // Work from the end of the layer backwards, so replacing one paragraph
    // doesn't shift the positions of the ones still to come.
    group.sort((a, b) => b.start - a.start);

    for (const target of group) {
      // If the layer was edited since the scan, this range may now point at
      // something else entirely. Better to skip than overwrite the wrong text.
      if (node.characters.slice(target.start, target.end) !== target.raw) {
        stale += 1;
        continue;
      }

      // Replacing text keeps one style, so a paragraph that mixes fonts can't be
      // rewritten without flattening it. Leave those for a person.
      const fonts = node.getRangeAllFontNames(target.start, target.end);
      if (fonts.length !== 1) {
        mixed += 1;
        continue;
      }

      try {
        await figma.loadFontAsync(fonts[0]);
        // Insert first, then delete the old text: the new text takes the style of
        // the character after it, so it keeps this paragraph's look — and its
        // bullet — while every other paragraph stays exactly as it was.
        node.insertCharacters(target.start, text, "AFTER");
        node.deleteCharacters(target.start + text.length, target.end + text.length);
        changed += 1;
      } catch {
        // Keep going — one locked layer shouldn't block the rest.
      }
    }
  }

  const skipped: string[] = [];
  if (mixed > 0) skipped.push(`${mixed} mix fonts`);
  if (stale > 0) skipped.push(`${stale} changed since the scan — refresh and try again`);

  if (changed === 0) {
    send({
      kind: "error",
      message: skipped.length > 0 ? `Nothing was changed: ${skipped.join(", ")}` : "Couldn't update those layers",
    });
    return;
  }

  if (skipped.length > 0) {
    send({ kind: "error", message: `Left alone: ${skipped.join(", ")}` });
  }
  send({ kind: "applied", id, count: changed });
}

async function reveal(target: Target): Promise<void> {
  const node = await figma.getNodeByIdAsync(target.nodeId);
  if (!node || node.type !== "TEXT") return;

  figma.currentPage.selection = [node];
  figma.viewport.scrollAndZoomIntoView([node]);

  // Point at the exact paragraph inside the layer, not just the layer.
  try {
    if (node.characters.slice(target.start, target.end) === target.raw) {
      figma.currentPage.selectedTextRange = { node, start: target.start, end: target.end };
    }
  } catch {
    // Older files or locked layers can refuse; the layer itself is still selected.
  }
}

figma.showUI(__html__, { width: 380, height: 640, themeColors: true });

/** "This is wrong" reports live in Figma's own storage, so they survive closing
 *  the plugin and never leave this machine until someone copies them out. */
const REPORTS_KEY = "wright-reports";

async function readReports(): Promise<Report[]> {
  const saved = await figma.clientStorage.getAsync(REPORTS_KEY);
  return Array.isArray(saved) ? saved : [];
}

async function sendReports(change?: (all: Report[]) => Report[]): Promise<void> {
  let reports = await readReports();
  if (change) {
    reports = change(reports);
    await figma.clientStorage.setAsync(REPORTS_KEY, reports);
  }
  send({ kind: "reports", reports });
}

figma.ui.onmessage = async (message: ToPlugin) => {
  if (message.kind === "scan") scan(message.selectionOnly);
  else if (message.kind === "apply") await applyFix(message.id, message.targets, message.text);
  else if (message.kind === "reveal") await reveal(message.target);
  else if (message.kind === "open-guide") figma.openExternal(GUIDE_URL);
  else if (message.kind === "reports-load") {
    // Who is sending and from which build, so a report can say.
    send({ kind: "identity", reporter: figma.currentUser?.name ?? "", version: VERSION });
    await sendReports();
  }
  else if (message.kind === "report-add") {
    // Newest 50 are kept: enough to retry anything that failed to send.
    await sendReports((all) => [...all, message.report].slice(-50));
  } else if (message.kind === "report-sent") {
    await sendReports((all) => all.map((r) => (r.id === message.id ? { ...r, sent: true } : r)));
  }
  else if (message.kind === "reports-clear") await sendReports(() => []);
  else if (message.kind === "resize") figma.ui.resize(message.width, message.height);
};

scan(false);
