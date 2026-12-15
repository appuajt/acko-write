import type { ContentType } from "../../src/lib/rules/types";

/**
 * Push notification and WhatsApp mock-ups.
 *
 * Their copy follows its own rules, so the plugin has to know when a screen is
 * one. It can't look at pixels, but it can read how the frame is built: a push
 * mock-up has a wallpaper and a notification card, a WhatsApp one has a chat
 * message with a timestamp. A frame named for the channel settles it outright.
 */

export type Channel = "pn" | "wa";

export interface Detected {
  channel: Channel;
  /** Plain words for the panel: why this screen was taken for that channel. */
  why: string;
}

/** Naming a frame or its section starts with "PN" or "WA" is the surest sign. */
const NAMED_PN = /^\s*(?:pn|push)\b/i;
const NAMED_WA = /^\s*(?:wa|whats ?app)\b|whats ?app/i;

const PN_CARD = /^notifications?$|notification (?:content|card|banner)/i;
const PN_BACKDROP = /wallpaper|lock ?screen/i;
const WA_CHAT = /chat|bubble|conversation|whats ?app/i;
const WA_COMPONENT = /whats ?app[- ]?template/i;
const WA_TIME = /^\d{1,2}[.:]\d{2}\s?(?:am|pm)$/i;

const SYSTEM_UI = /status ?bar|home indicator|bottom actions|dynamic island|keyboard/i;

/**
 * `ownName` is the frame's own name; `sectionName` is the Section it sits in. A
 * Section often holds both kinds of mock-up ("WhatsApp and push"), so it only
 * decides when the frame itself says nothing.
 */
export function detectChannel(screen: BaseNode & ChildrenMixin, ownName: string, sectionName: string): Detected | null {
  const named = (label: string): Detected | null => {
    if (NAMED_PN.test(label)) return { channel: "pn", why: `it is named “${label.trim()}”` };
    if (NAMED_WA.test(label)) return { channel: "wa", why: `it is named “${label.trim()}”` };
    return null;
  };

  const own = named(ownName);
  if (own) return own;

  const names: string[] = [];
  const texts: string[] = [];
  screen.findAll((node) => {
    names.push(node.name);
    if (node.type === "TEXT") texts.push(node.characters.trim());
    return false;
  });

  if (names.some((n) => PN_CARD.test(n)) && names.some((n) => PN_BACKDROP.test(n))) {
    return { channel: "pn", why: "it has a lock screen with a notification card" };
  }
  if (names.some((n) => WA_COMPONENT.test(n))) {
    return { channel: "wa", why: "it uses the WhatsApp message template" };
  }
  if (texts.some((t) => WA_TIME.test(t)) && names.some((n) => WA_CHAT.test(n))) {
    return { channel: "wa", why: "it has a chat message with a timestamp" };
  }

  const section = sectionName ? named(sectionName) : null;
  return section ? { ...section, why: `it sits in the section “${sectionName.trim()}”` } : null;
}

/** The device's own interface: status bar, home indicator, the lock screen's
 *  clock. Never ACKO's copy, on any kind of screen. */
export function inSystemUi(node: TextNode): boolean {
  let current: BaseNode | null = node.parent;
  for (let depth = 0; current && depth < 12 && current.type !== "PAGE"; depth += 1) {
    if (SYSTEM_UI.test(current.name)) return true;
    current = current.parent;
  }
  return false;
}

const CLOCK = /^\d{1,2}[:.]\d{2}(?:\s?[ap]m)?$/i;
const RELATIVE_TIME = /^(?:now|\d+\s*(?:s|sec|secs|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?))$/i;
const LONG_DATE = /^(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s+[a-z]+\s+\d{1,2}$/i;
const DIGITS = /^\d{1,2}$/;
const AGO = /\b\d+\s*(?:m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)\s+ago$/i;
/** The contact strip at the top of a chat: the name and "last seen". The file's
 *  own layer is spelled "Cantact Chat", so both spellings count. */
const CHAT_HEADER = /conta[ck]t ?chat|chat header|wrap name/i;

/** On a push or WhatsApp mock-up, the clock, the date, "13 mins", the app name and
 *  the chat's contact name are part of the device or the app, not the message. */
export function isChannelChrome(node: TextNode, channel: Channel): boolean {
  const text = node.characters.trim();
  if (!text) return true;
  if (CLOCK.test(text) || RELATIVE_TIME.test(text) || LONG_DATE.test(text) || DIGITS.test(text)) return true;
  if (channel === "pn" && /^acko$/i.test(text)) return true;
  if (channel === "wa") {
    if (AGO.test(text)) return true;
    for (let current: BaseNode | null = node.parent, depth = 0; current && depth < 8 && current.type !== "PAGE"; depth += 1) {
      if (CHAT_HEADER.test(current.name)) return true;
      current = current.parent;
    }
  }
  return false;
}

export interface Segment {
  type: ContentType;
  start: number;
  end: number;
}

const ROLE: Partial<Record<ContentType, string>> = {
  "pn-title": "push title",
  "pn-body": "push body",
  "wa-header": "WhatsApp header",
  "wa-body": "WhatsApp body",
  "wa-cta": "WhatsApp button",
};
export const roleOf = (type: ContentType): string => ROLE[type] ?? type;

function weightAt(node: TextNode, start: number, end: number): number | null {
  try {
    const weight = node.getRangeFontWeight(start, end);
    return typeof weight === "number" ? weight : null;
  } catch {
    return null;
  }
}

function isBlue(node: TextNode): boolean {
  const fills = node.fills;
  if (fills === figma.mixed) return false;
  const paint = fills.find((p) => p.visible !== false && p.type === "SOLID") as SolidPaint | undefined;
  return !!paint && paint.color.b > 0.6 && paint.color.b - paint.color.r > 0.35;
}

const TRIM = (characters: string, from: number, to: number): [number, number] => {
  let start = from;
  let end = to;
  while (start < end && /\s/.test(characters[start])) start += 1;
  while (end > start && /\s/.test(characters[end - 1])) end -= 1;
  return [start, end];
};

/**
 * Works out which part of the message each piece of a text layer is.
 *
 * `order` is where this layer sits among the message's text layers, top to
 * bottom, so the first one is the title or header and the last short, link-blue
 * one is the button.
 */
export function segmentsOf(node: TextNode, channel: Channel, order: { index: number; count: number }): Segment[] {
  const characters = node.characters;
  const name = `${node.name} ${node.parent?.name ?? ""}`;

  if (channel === "pn") {
    if (/\bmessage\b|\bbody\b/i.test(node.name)) return [whole(node, "pn-body")];
    return [whole(node, order.index === 0 ? "pn-title" : "pn-body")];
  }

  if (/\b(?:cta|button|action|link)\b/i.test(name)) return [whole(node, "wa-cta")];

  const words = characters.trim().split(/\s+/).length;
  if (order.index === order.count - 1 && order.count > 1 && words <= 6 && isBlue(node)) {
    return [whole(node, "wa-cta")];
  }

  // One layer holding the header and the body, with the header set in bold: the
  // first paragraph is the header, everything after it is the body.
  const firstBreak = characters.indexOf("\n");
  if (firstBreak > 0) {
    const head = weightAt(node, 0, 1);
    const rest = TRIM(characters, firstBreak, characters.length);
    // Bold copy inside the body would make the whole tail "mixed", so look at
    // where the body begins instead.
    const tail = rest[0] < rest[1] ? weightAt(node, rest[0], rest[0] + 1) : null;
    if (head !== null && head >= 600 && tail !== null && tail < 600) {
      const top = TRIM(characters, 0, firstBreak);
      return [
        { type: "wa-header", start: top[0], end: top[1] },
        { type: "wa-body", start: rest[0], end: rest[1] },
      ];
    }
  }

  const bold = weightAt(node, 0, Math.min(characters.length, 1));
  if (order.index === 0 && bold !== null && bold >= 600 && !characters.includes("\n") && words <= 12) {
    return [whole(node, "wa-header")];
  }
  return [whole(node, "wa-body")];
}

function whole(node: TextNode, type: ContentType): Segment {
  const [start, end] = TRIM(node.characters, 0, node.characters.length);
  return { type, start, end };
}
