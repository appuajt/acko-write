import { classify, type Classified } from "./classify";
import { splitLines } from "./lines";
import type { ScannedString, Target, ToPlugin, ToUi } from "./messages";

/** ACKO's content style guide. */
const GUIDE_URL = "https://appuajt.github.io/acko-content-design-system/";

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

  // A screen is the top-level frame a layer sits in. A screen holding a single
  // text layer says something about that layer on its own.
  const screenTexts = new Map<string, number>();
  const aloneOnScreen = (node: TextNode): boolean => {
    let top: BaseNode = node;
    while (top.parent && top.parent.type !== "PAGE" && top.parent.type !== "DOCUMENT") top = top.parent;
    if (top === node || !("findAllWithCriteria" in top)) return false;
    let count = screenTexts.get(top.id);
    if (count === undefined) {
      count = top.findAllWithCriteria({ types: ["TEXT"] }).filter((t) => t.characters.trim() !== "").length;
      screenTexts.set(top.id, count);
    }
    return count === 1;
  };

  // Classifying walks up the layer tree, so remember each answer rather than
  // repeating it for every sibling that asks.
  const classified = new Map<string, Classified>();
  const read = (node: TextNode): Classified => {
    const known = classified.get(node.id);
    if (known) return known;
    const fresh = classify(node, aloneOnScreen(node));
    classified.set(node.id, fresh);
    return fresh;
  };

  const strings: ScannedString[] = [];

  for (const node of nodes) {
    // A layer can hold several paragraphs — a bulleted list is one layer with a
    // line break between items — and each is its own piece of copy.
    const lines = splitLines(node.characters);
    if (lines.length === 0) continue;

    const { contentType, role, source, matchedName, notBold } = read(node);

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

figma.ui.onmessage = async (message: ToPlugin) => {
  if (message.kind === "scan") scan(message.selectionOnly);
  else if (message.kind === "apply") await applyFix(message.id, message.targets, message.text);
  else if (message.kind === "reveal") await reveal(message.target);
  else if (message.kind === "open-guide") figma.openExternal(GUIDE_URL);
  else if (message.kind === "resize") figma.ui.resize(message.width, message.height);
};

scan(false);
