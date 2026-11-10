import type { Severity } from "./types";

export interface Swap {
  find: string;
  replace: string;
  note: string;
  /** Only swap when the word is acting as a verb. "purchase" and "endeavour" are
   *  nouns too, and "Proof of buy" is not what anyone meant. */
  verbOnly?: boolean;
  /** Skip when what follows matches. "provide" with nothing to hand over —
   *  "provide for your family" — isn't "give". */
  unless?: RegExp;
}

export interface Flag {
  find: string;
  message: string;
  /** Replacement for just the matched words. */
  suggestion?: string;
  /** Overrides the rule's default. A flat overpromise is a must-fix; a phrase
   *  the guide merely conditions ("only if genuinely true") is a judgment call. */
  severity?: Severity;
}

/** Readability > Choose simpler words */
export const SIMPLER_WORDS: Swap[] = [
  { find: "utilise", replace: "use", note: "Simpler word" },
  { find: "in order to", replace: "to", note: "Simpler word" },
  { find: "utilize", replace: "use", note: "Simpler word" },
  { find: "initiate", replace: "start", note: "Simpler word" },
  { find: "assist", replace: "help", note: "Simpler word" },
  {
    find: "provide",
    replace: "give",
    note: "Simpler word",
    verbOnly: true,
    // intransitive: "to provide.", "provide for", "provide that", "provide against"
    unless: /^\s*(?:$|[.,;:!?)]|(?:for|that|as|against|by)\b)/i,
  },
  { find: "obtain", replace: "get", note: "Simpler word" },
  { find: "terminate", replace: "end", note: "Simpler word" },
  { find: "subsequent to", replace: "after", note: "Simpler phrase" },
  { find: "in the event that", replace: "if", note: "Simpler phrase" },
  { find: "prior to", replace: "before", note: "Simpler phrase" },
  { find: "with respect to", replace: "about", note: "Simpler phrase" },
  { find: "commence", replace: "start", note: "Simpler word" },
  { find: "endeavour", replace: "try", note: "Simpler word", verbOnly: true },
  { find: "purchase", replace: "buy", note: "Simpler word", verbOnly: true },
  { find: "additional", replace: "more", note: "Simpler word" },
  { find: "sufficient", replace: "enough", note: "Simpler word" },
];

/** British English spelling — Grammar > Voice and tone */
export const BRITISH_SPELLING: Swap[] = [
  { find: "canceled", replace: "cancelled", note: "Use British spelling" },
  { find: "behavior", replace: "behaviour", note: "Use British spelling" },
  { find: "authorize", replace: "authorise", note: "Use British spelling" },
  { find: "organize", replace: "organise", note: "Use British spelling" },
  { find: "color", replace: "colour", note: "Use British spelling" },
  { find: "personalize", replace: "personalise", note: "Use British spelling" },
  { find: "apologize", replace: "apologise", note: "Use British spelling" },
  { find: "center", replace: "centre", note: "Use British spelling" },
];

/** We never > Hide behind T&Cs / Overpromise / Hard-sell */
export const BANNED_PHRASES: Flag[] = [
  {
    find: "subject to terms and conditions",
    message: "Don't hide behind T&Cs — explain the actual condition",
  },
  {
    find: "hassle-free",
    severity: "warning",
    message: "Only claim hassle-free if it's genuinely true end to end",
  },
  {
    find: "sit back and relax",
    severity: "warning",
    message: "Dismisses real stress — users are often mid-incident",
  },
  {
    find: "claim journey",
    severity: "warning",
    message: "Claims solve problems, they aren't a journey. Say which stage the claim is at",
  },
  {
    find: "guaranteed approval",
    message: "Overpromise — avoid unless it's true in every case. State the real condition instead",
  },
  {
    find: "instant settlement",
    message: "Overpromise — avoid unless it's true in every case. State the real timeline instead",
  },
  {
    find: "100% covered",
    message: "Overpromise — make the exclusions and limits visible instead",
  },
  {
    find: "processing your request",
    severity: "warning",
    message: "Vague service language — say what's actually happening and how long it takes",
  },
  {
    find: "please be informed",
    severity: "warning",
    message: "Filler — lead with the user's outcome instead",
  },
  {
    find: "kindly",
    severity: "warning",
    message: "Formal filler — use 'please' purposefully, or drop it",
    suggestion: "please",
  },
];

/** Compliance: words to avoid */
const SUPERLATIVE_MESSAGE =
  "Superlative — a compliance risk unless you can prove it. Say the specific, verifiable thing instead";

export const SUPERLATIVES: Flag[] = [
  { find: "the best", message: SUPERLATIVE_MESSAGE },
  { find: "most trusted", message: SUPERLATIVE_MESSAGE },
  { find: "most comprehensive", message: SUPERLATIVE_MESSAGE },
  { find: "fastest", message: SUPERLATIVE_MESSAGE },
  { find: "cheapest", message: SUPERLATIVE_MESSAGE },
  { find: "number 1", message: SUPERLATIVE_MESSAGE },
  { find: "unbeatable", message: SUPERLATIVE_MESSAGE },
];

/** We always > Write in second person */
export const THIRD_PERSON: Flag[] = [
  { find: "the customer", message: "Write to the user in second person" },
  { find: "the policyholder", message: "Write to the user in second person" },
  { find: "the insured", message: "Write to the user in second person" },
  { find: "the claimant", message: "Write to the user in second person" },
  { find: "customers are", message: "Write to the user in second person" },
];

/** We never > Blame the user */
export const BLAME_PHRASES: Flag[] = [
  {
    find: "you entered",
    message: "Don't blame the user for a mismatch",
  },
  {
    find: "you failed",
    message: "Don't blame the user",
  },
  {
    find: "you did not",
    message: "Don't blame the user",
  },
  {
    find: "invalid input",
    message: "Blames the user and says nothing useful",
  },
  {
    find: "you forgot",
    message: "Don't blame the user",
  },
];

/** Inclusive language — safe, high-confidence swaps only */
export const INCLUSIVE_SWAPS: Swap[] = [
  { find: "husband, wife and children", replace: "family members", note: "Don't assume family structure" },
  { find: "husband, wife, and children", replace: "family members", note: "Don't assume family structure" },
  { find: "wife and kids", replace: "the people who depend on you", note: "Don't assume family structure" },
  { find: "his or her", replace: "their", note: "Use gender-neutral language" },
  { find: "he or she", replace: "they", note: "Use gender-neutral language" },
  { find: "chairman", replace: "chairperson", note: "Use gender-neutral language" },
];

/** Insurance terminology > Terms that need explanation */
export const NEEDS_EXPLAINING: Record<string, string> = {
  deductible: "The amount you pay before we cover the rest",
  "co-pay": "The percentage of a claim you share",
  "waiting period": "The time before we cover a condition",
  exclusion: "What your policy doesn't cover",
  consumables: "Items like gloves and syringes, often not covered",
  idv: "The current market value of your car",
  ncb: "A discount you earn for not making claims",
  "zero depreciation": "Full part replacement, with no age-related deduction",
  "network hospital": "A hospital where you can get cashless treatment",
  "cashless claim": "Treatment with no upfront payment at network hospitals",
  "reimbursement claim": "You pay first, then claim it back from us",
  ped: "A health condition you had before your policy started",
  "room rent limit": "The maximum daily room charge your policy covers",
  "sum insured": "The maximum amount your policy pays out",
  "super top-up": "Extra cover that kicks in after your base plan runs out",
};

/** Abbreviations that need no explanation */
export const KNOWN_ABBREVIATIONS = [
  "PAN", "GST", "UPI", "OTP", "SMS", "PDF", "FASTag", "PUC", "RC", "ACKO", "IRDAI", "EMI", "KYC",
];

/** Consistent CTA verbs */
export const CTA_VERBS: Record<string, string> = {
  view: "Something that already belongs to the user",
  check: "A lookup or external query",
  explore: "Introducing a product or service",
  download: "Fetching a document",
  add: "Creating or attaching something new",
  renew: "Extending an existing policy",
  continue: "Moving between steps in a flow",
};

export const MONTHS = [
  "jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june",
  "jul", "july", "aug", "august", "sep", "sept", "september", "oct", "october",
  "nov", "november", "dec", "december",
];

export const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  thirteen: "13", fourteen: "14", fifteen: "15", twenty: "20", thirty: "30", forty: "40",
  fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90", hundred: "100",
};

/** Industry terms the guide itself writes in title case — chiefly the
 *  expansions behind the acronyms, e.g. "No Claim Bonus (NCB)". The casing
 *  rule must never lowercase these. */
export const PROTECTED_TERMS = [
  "No Claim Bonus",
  "Insured Declared Value",
  "Pre-existing Disease",
  "Group Medical Cover",
  "Personal Accident",
  "Third Party",
  "Own Damage",
  "Return to Invoice",
];

/** Misspellings common enough to flag even when capitalised. A capitalised word
 *  is normally assumed to be a name and skipped, but nobody is called "Recieve",
 *  so these are safe to catch at the start of a sentence. */
export const COMMON_TYPOS: Record<string, string> = {
  recieve: "receive", recieved: "received", recieving: "receiving",
  seperate: "separate", definately: "definitely", occured: "occurred",
  occurence: "occurrence", untill: "until", wich: "which", teh: "the",
  adress: "address", begining: "beginning", beleive: "believe",
  calender: "calendar", comming: "coming", enviroment: "environment",
  existance: "existence", finaly: "finally", foriegn: "foreign",
  freind: "friend", goverment: "government", gaurd: "guard",
  happend: "happened", immediatly: "immediately", independant: "independent",
  knowlege: "knowledge", maintainance: "maintenance", neccessary: "necessary",
  necesary: "necessary", noticable: "noticeable", occassion: "occasion",
  persistant: "persistent", posession: "possession", prefered: "preferred",
  privelege: "privilege", publically: "publicly", reccomend: "recommend",
  recomend: "recommend", refered: "referred", relevent: "relevant",
  responsability: "responsibility", succesful: "successful", successfull: "successful",
  tommorow: "tomorrow", truely: "truly", wierd: "weird", writting: "writing",
  accomodate: "accommodate", acheive: "achieve", agressive: "aggressive",
  apparant: "apparent", arguement: "argument", basicly: "basically",
  buisness: "business", catagory: "category", cemetary: "cemetery",
  commited: "committed", completly: "completely", concious: "conscious",
  dissapoint: "disappoint", embarass: "embarrass", excersize: "exercise",
  fourty: "forty", garantee: "guarantee", gaurantee: "guarantee",
  harrass: "harass", hieght: "height", importent: "important",
  insurence: "insurance", inurance: "insurance", polcy: "policy",
  premum: "premium", clam: "claim", payement: "payment", paymnet: "payment",
  docment: "document", docments: "documents", verfication: "verification",
};
