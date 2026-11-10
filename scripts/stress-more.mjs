// Harder tests than the guide's own examples, on copy the rules weren't tuned to.
//   1. Look-alikes: correct copy built to resemble a rule's trigger. Must stay clean.
//   2. Quote corpus: every other sample of good copy quoted on the site. Reviewed by eye.
//   3. Typo fuzz: corrupt real words; the tool must find the typo AND restore the word.
//   4. Round-trip: break clean copy in a known way; the fix must give back the original.
// Run: npm run stress:more
import { readFileSync, mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";

const ROOT = process.cwd();
const OUT = join(mkdtempSync(join(tmpdir(), "wright-more-")), "engine.cjs");
const rawFiles = {
  name: "raw-files",
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.replace(/\?raw$/, "")), namespace: "raw" }));
    b.onLoad({ filter: /.*/, namespace: "raw" }, async (a) => ({ contents: await readFile(a.path, "utf8"), loader: "text" }));
  },
};
await build({
  stdin: { contents: `export { suggest } from "${ROOT}/src/lib/rules/suggest";`, resolveDir: ROOT, loader: "ts" },
  bundle: true, platform: "node", format: "cjs", outfile: OUT, plugins: [rawFiles], logLevel: "error",
});
const { suggest } = createRequire(import.meta.url)(OUT);

const TYPE = {
  headers: "heading", "body-copy": "body", ctas: "cta", "empty-states": "empty", "error-states": "error",
  "success-states": "success", "loading-states": "loading", "alert-cards": "alert", disclosure: "helper",
};
const guide = JSON.parse(readFileSync("docs/guide-examples.json", "utf8"));
const quotes = JSON.parse(readFileSync("docs/guide-quotes.json", "utf8"));
const lookalikes = JSON.parse(readFileSync("docs/stress-lookalikes.json", "utf8"));
const exceptions = new Set(JSON.parse(readFileSync("docs/stress-exceptions.json", "utf8")).map((x) => x.text));

const heading = (s) => console.log(`\n${"─".repeat(4)} ${s}`);
const sample = (list, n = 12) => list.slice(0, n);

/* 1 ─ look-alikes */
heading("1. LOOK-ALIKES — correct copy that resembles a rule's trigger");
let falseAlarms = 0;
for (const { text, type = "generic", why } of lookalikes) {
  const r = suggest(text, type);
  if (r.findings.length) {
    falseAlarms += 1;
    console.log(`  FALSE ALARM  “${text}” [${type}]  — ${why}\n      ${r.findings.map((f) => `${f.ruleId}: ${f.message}`).join(" | ")}`);
  }
}
console.log(`  ${lookalikes.length - falseAlarms} / ${lookalikes.length} left alone`);

/* 2 ─ quote corpus, for review */
heading("2. QUOTED SAMPLES — what the tool says about the site's other copy (judge by eye)");
let quoteFlags = 0;
for (const q of quotes) {
  const r = suggest(q, "generic");
  if (!r.findings.length) continue;
  quoteFlags += 1;
  console.log(`  “${q}”\n      ${r.findings.map((f) => f.message).join(" | ")}`);
}
console.log(`  ${quotes.length - quoteFlags} / ${quotes.length} clean, ${quoteFlags} flagged`);

/* 3 ─ typo fuzz */
heading("3. TYPO FUZZ — corrupt a real word; find it AND restore it");
const clean = [
  ...guide.filter((e) => e.kind === "use" && !exceptions.has(e.text)).map((e) => ({ text: e.text, type: TYPE[e.section] ?? "generic" })),
  ...quotes.map((text) => ({ text, type: "generic" })),
].filter(({ text }) => !/^(Heading|Button|Body|Subtext|Helper|Placeholder):/.test(text));

const rng = (() => { let s = 7; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); })();
const MUTATIONS = {
  "swap two letters": (w) => { const i = 1 + Math.floor(rng() * (w.length - 3)); return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); },
  "drop a letter": (w) => { const i = 1 + Math.floor(rng() * (w.length - 2)); return w.slice(0, i) + w.slice(i + 1); },
  "double a letter": (w) => { const i = 1 + Math.floor(rng() * (w.length - 2)); return w.slice(0, i) + w[i] + w.slice(i); },
  "wrong letter": (w) => { const i = 1 + Math.floor(rng() * (w.length - 2)); const c = "aeiou".includes(w[i]) ? "x" : "e"; return w.slice(0, i) + c + w.slice(i + 1); },
};
const stats = Object.fromEntries(Object.keys(MUTATIONS).map((k) => [k, { n: 0, found: 0, restored: 0, miss: [], wrong: [] }]));
for (const { text, type } of clean) {
  const words = [...new Set(text.match(/\b[a-z]{7,}\b/g) ?? [])];
  for (const word of words) {
    for (const [kind, mutate] of Object.entries(MUTATIONS)) {
      const bad = mutate(word);
      if (bad === word) continue;
      const broken = text.replace(new RegExp(`\\b${word}\\b`), bad);
      const r = suggest(broken, type);
      const st = stats[kind];
      st.n += 1;
      if (!r.findings.some((f) => f.ruleId.startsWith("spelling:"))) { st.miss.push(`${bad} (was ${word})`); continue; }
      st.found += 1;
      if (r.corrected === text) st.restored += 1;
      else st.wrong.push(`${bad} → ${(r.corrected ?? "").match(new RegExp(`\\S*${bad.slice(0, 3)}\\S*`))?.[0] ?? "?"} (was ${word})`);
    }
  }
}
for (const [kind, st] of Object.entries(stats)) {
  console.log(`  ${kind.padEnd(18)} found ${st.found}/${st.n}   restored exactly ${st.restored}/${st.n}`);
}
const missed = Object.values(stats).flatMap((s) => s.miss);
const wrong = Object.values(stats).flatMap((s) => s.wrong);
console.log(`  not found (sample): ${sample(missed, 10).join(", ")}`);
console.log(`  found but fixed to the wrong word (sample): ${sample(wrong, 10).join(", ")}`);

/* 4 ─ round trip */
heading("4. ROUND-TRIP — break clean copy a known way; the fix must give back the original");
const ROUND = [
  ["expand a contraction", (t) => t.replace(/\b(\w+)'(ll|re|ve|t)\b/, (m, a, b) => (b === "t" ? ({ don: "do not", doesn: "does not", didn: "did not", isn: "is not", aren: "are not", couldn: "could not", wouldn: "would not", can: "cannot", won: "will not" })[a.toLowerCase()] ? ({ don: "do not", doesn: "does not", didn: "did not", isn: "is not", aren: "are not", couldn: "could not", wouldn: "would not", can: "cannot", won: "will not" })[a.toLowerCase()].replace(/^./, (c) => (a[0] === a[0].toUpperCase() ? c.toUpperCase() : c)) : m : `${a} ${({ ll: "will", re: "are", ve: "have" })[b]}`))],
  ["₹ as “Rs.”", (t) => t.replace(/₹(\d)/, "Rs. $1")],
  ["lakh pluralised", (t) => t.replace(/(\d) lakh\b/, "$1 lakhs")],
  ["time as 6pm", (t) => t.replace(/\b(\d{1,2}):00 (AM|PM)\b/, (m, h, a) => `${h}${a.toLowerCase()}`)],
  ["date as June 24", (t) => t.replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/, (m, d, mo) => `${({ Jan: "January", Feb: "February", Mar: "March", Apr: "April", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December" })[mo]} ${d}`)],
  ["en dash as hyphen", (t) => t.replace(/(\d)–(\d)/, "$1-$2")],
  ["number spelled out", (t) => t.replace(/\b3\b(?= (?:documents|steps|business days|days))/, "three")],
  ["ACKO as Acko", (t) => t.replace(/\bACKO\b/, "Acko")],
  ["trailing full stop on a heading", (t, type) => (type === "heading" && !/[.?!]$/.test(t) ? `${t}.` : t)],
  ["exclamation on a claims line", (t, type) => (/\bclaim\b/i.test(t) && /\.$/.test(t) && !/!/.test(t) ? t.replace(/\.$/, "!") : t)],
];
for (const [label, mutate] of ROUND) {
  let applicable = 0, detected = 0, restored = 0;
  const bad = [];
  for (const { text, type } of clean) {
    const broken = mutate(text, type);
    if (broken === text) continue;
    applicable += 1;
    const r = suggest(broken, type);
    if (!r.findings.length) { bad.push(`not flagged: “${broken}”`); continue; }
    detected += 1;
    if (r.corrected === text) restored += 1;
    else bad.push(`“${broken}” → “${r.corrected ?? "(no rewrite)"}”  (wanted “${text}”)`);
  }
  console.log(`  ${label.padEnd(32)} applies ${String(applicable).padStart(2)}   flagged ${String(detected).padStart(2)}   restored exactly ${String(restored).padStart(2)}`);
  for (const b of sample(bad, 3)) console.log(`        ${b}`);
}

/* 5 ─ rules that only apply in a certain journey */
heading("5. OPT-IN RULES — explaining jargon is for the start of a buying or onboarding journey");
const jargon = "How much is my deductible and depreciation?";
const off = suggest(jargon, "body").findings.some((f) => f.ruleId.startsWith("terminology:"));
const on = suggest(jargon, "body", [], { earlyJourney: true }).findings.some((f) => f.ruleId.startsWith("terminology:"));
console.log(`  jargon note by default: ${off ? "SHOWN (should be off)" : "off"}   early in a journey: ${on ? "shown" : "MISSING (should be on)"}`);
