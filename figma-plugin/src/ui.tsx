import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { copyText } from "../../src/lib/clipboard";
import { rewritePrompt } from "./prompt";
import type { Severity } from "../../src/lib/rules/types";
import { analyse } from "./analyse";
import { FEEDBACK_ON, sendFeedback } from "./feedback";
import { WRONG_REASONS, type Report, type Suggestion, type ToPlugin, type ToUi } from "./messages";
import "./ui.css";

const TONE: Record<Severity, { label: string; accent: string }> = {
  error: { label: "Must fix", accent: "var(--rose)" },
  warning: { label: "Worth a look", accent: "var(--amber)" },
  suggestion: { label: "Could be better", accent: "var(--violet)" },
};

const LEAVE_MS = 260;

function post(message: ToPlugin): void {
  parent.postMessage({ pluginMessage: message }, "*");
}

function Icon({ d, size = 15 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const TICK = "m5 13 4 4L19 7";
const CLOSE = "M6 6l12 12M18 6 6 18";
const COPY =
  "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2";
const CHEVRON = "m6 9 6 6 6-6";
const REFRESH = "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5";
const CHECK_CIRCLE = "M9 12l2 2 4-4M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z";

/** Long enough that a scan which finishes instantly still visibly responds. */
const MIN_SPIN_MS = 450;

const HOW: Record<string, string> = {
  component: "component",
  style: "text style",
  layer: "layer name",
};

/** Says in plain words what a string was taken to be, and why — replacing the
 *  old "guessed" label, which only made sense to whoever wrote it. */
function describeRole(item: Suggestion): React.ReactNode {
  if (item.notBold) {
    return `Plain text. “${item.notBold}” sounds like a heading, but the text isn't bold, so it wasn't treated as one.`;
  }
  if (item.source === "layout" && item.from) {
    return (
      <>
        <strong>{item.role}</strong>, from its position — {item.from}
      </>
    );
  }
  if (item.source === "screen" && item.from) {
    return (
      <>
        <strong>{item.role}</strong>, because {item.from}
      </>
    );
  }
  if (item.source === "content" && item.from) {
    return (
      <>
        <strong>{item.role}</strong>, from its wording — {item.from}
      </>
    );
  }
  const how = HOW[item.source];
  if (!how || !item.from) {
    return "Plain text. Nothing in the file marks it as a heading, button or label, so only the general rules were checked.";
  }
  return (
    <>
      <strong>{item.role}</strong>, from its {how} &ldquo;{item.from}&rdquo;
    </>
  );
}

function toReport(item: Suggestion, why: string, note: string): Report {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    sent: false,
    when: new Date().toISOString().slice(0, 10),
    copy: item.text,
    suggestion: item.corrected,
    urgency: item.worst,
    reasons: item.reasons,
    treatedAs: item.role,
    treatedFrom: item.from ? `${item.source}: ${item.from}` : null,
    notBold: item.notBold ?? null,
    nearby: item.context,
    why,
    note,
  };
}

function Card({
  item,
  index,
  onDone,
  onReport,
}: {
  item: Suggestion;
  index: number;
  onDone: (id: string) => void;
  /** Resolves true when the report was sent, false when it was only saved. */
  onReport: (report: Report) => Promise<boolean>;
}) {
  const [reporting, setReporting] = useState(false);
  const [why, setWhy] = useState<string>(WRONG_REASONS[1]);
  const [note, setNote] = useState("");
  const tone = TONE[item.worst];
  const places = item.targets.length;
  const [at, setAt] = useState(0);
  const [more, setMore] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState<"idle" | "sending" | "sent" | "saved">("idle");

  const lead = item.reasons[0]?.message;

  const leave = () => {
    setLeaving(true);
    window.setTimeout(() => onDone(item.id), LEAVE_MS);
  };

  // Clicking steps through each place this string appears, rather than always
  // jumping back to the first.
  const visit = () => {
    const next = at % places;
    post({ kind: "reveal", target: item.targets[next] });
    setAt(next + 1);
  };

  const stop =
    (action: () => void) =>
    (event: React.MouseEvent) => {
      event.stopPropagation();
      action();
    };

  return (
    <article
      data-worst={item.worst}
      className={`card ${leaving ? "card-leaving" : ""}`}
      style={{ ["--accent" as string]: tone.accent, animationDelay: `${Math.min(index, 8) * 45}ms` }}
      onClick={visit}
    >
      <header className="card-head">
        <span className="urgency">
          <span className="urgency-dot" />
          {tone.label}
        </span>
        <span className="card-actions">
          <button type="button" className="icon icon-ok" title="Mark as resolved" onClick={stop(leave)}>
            <Icon d={TICK} />
          </button>
          <button type="button" className="icon" title="Dismiss" onClick={stop(leave)}>
            <Icon d={CLOSE} />
          </button>
        </span>
      </header>

      <p className="problem">&ldquo;{item.text}&rdquo;</p>
      {lead && <p className="why">{lead}</p>}

      {item.corrected && (
        <div className="suggestion">
          <p className="suggestion-text">{item.corrected}</p>
          <div className="suggestion-actions">
            <button
              type="button"
              className={`icon ${copied ? "icon-ok" : ""}`}
              title="Copy this string"
              onClick={stop(async () => {
                if (!(await copyText(item.corrected!))) return;
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              })}
            >
              <Icon d={copied ? TICK : COPY} />
            </button>
            <button
              type="button"
              className="fix"
              onClick={stop(() => {
                post({ kind: "apply", id: item.id, targets: item.targets, text: item.corrected! });
                leave();
              })}
            >
              {places > 1 ? `Fix all ${places}` : "Fix"}
            </button>
          </div>
        </div>
      )}

      {!item.corrected && (
        <div className="no-fix">
          <p className="no-fix-text">No suggestion for this one. It needs a rewrite.</p>
          <button
            type="button"
            className="fix fix-quiet"
            title="Copies a brief you can paste into any writing tool. Nothing is sent anywhere."
            onClick={stop(async () => {
              if (!(await copyText(rewritePrompt(item)))) return;
              setPromptCopied(true);
              window.setTimeout(() => setPromptCopied(false), 2000);
            })}
          >
            {promptCopied ? "Copied" : "Copy prompt"}
          </button>
        </div>
      )}

      <footer className="card-foot">
        <span className="meta">
          {places > 1 && (at === 0 ? `In ${places} places` : `Place ${at} of ${places}`)}
        </span>
        <span className="foot-actions">
          <button type="button" className="more" onClick={stop(() => {
              setReporting((v) => !v);
              setMore(false);
            })}>
            This is wrong
          </button>
        <button type="button" className="more" onClick={stop(() => {
            setMore((v) => !v);
            setReporting(false);
          })}>
          {more ? "Hide rule" : "See rule"}
          <span className={`chevron ${more ? "chevron-up" : ""}`}>
            <Icon d={CHEVRON} size={12} />
          </span>
        </button>
        </span>
      </footer>

      {reporting && (
        <div className="report" onClick={(event) => event.stopPropagation()}>
          <p className="report-title">What's wrong with it?</p>
          <div className="report-reasons">
            {WRONG_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                className={`chip ${why === reason ? "chip-on" : ""}`}
                onClick={() => setWhy(reason)}
              >
                {reason}
              </button>
            ))}
          </div>
          <p className="report-title">What should it do instead?</p>
          <textarea
            className="report-note"
            rows={3}
            placeholder="Your suggestion, in a sentence or two. A better rewrite, a rule that's missing, a word to add."
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          {sending === "idle" ? (
            <div className="report-actions">
              <button type="button" className="more" onClick={() => setReporting(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="fix"
                onClick={async () => {
                  setSending("sending");
                  const sent = await onReport(toReport(item, why, note.trim()));
                  setSending(sent ? "sent" : "saved");
                  window.setTimeout(leave, 1600);
                }}
              >
                Send feedback
              </button>
            </div>
          ) : (
            <p className={`report-status report-status-${sending}`}>
              {sending === "sending" && "Sending…"}
              {sending === "sent" && "Thanks. The team has it."}
              {sending === "saved" &&
                (FEEDBACK_ON
                  ? "Saved. It will send the next time the plugin opens."
                  : "Saved on this computer. Sending isn't switched on in this version.")}
            </p>
          )}
        </div>
      )}

      {more && (
        <dl className="details">
          <dt>Rule</dt>
          <dd>
            {item.reasons.map((reason) => (
              <div key={reason.message} className="rule">
                {item.reasons.length > 1 && <span className="rule-message">{reason.message}</span>}
                <span className="rule-line">
                  <span className={`rule-tag rule-tag-${reason.origin}`}>
                    {reason.origin === "guide" ? "Style guide" : reason.origin === "comms" ? "PN & WhatsApp rules" : "General rule"}
                  </span>
                  <span className="rule-path">{reason.rule}</span>
                </span>
              </div>
            ))}
            {item.reasons.some((reason) => reason.origin === "guide") && (
              <button type="button" className="guide-link" onClick={stop(() => post({ kind: "open-guide" }))}>
                Open the style guide ↗
              </button>
            )}
          </dd>

          <dt>Treated as</dt>
          <dd>{describeRole(item)}</dd>

          {item.context.length > 0 && (
            <>
              <dt>Nearby</dt>
              <dd>{item.context.join(" · ")}</dd>
            </>
          )}
        </dl>
      )}
    </article>
  );
}

function App() {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [scope, setScope] = useState("");
  const [checked, setChecked] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [handled, setHandled] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  // What the user last asked for, so Refresh repeats it. This is the request,
  // not the result: with nothing selected a Selection scan falls back to the
  // page, but Refresh should still mean "check my selection again".
  const [requested, setRequested] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [identity, setIdentity] = useState<{ reporter: string; version: string }>({ reporter: "", version: "" });
  const startedAt = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Scrolls to the first card of an urgency. The list is already sorted most
  // urgent first, so each group is one stretch and its first card is its start.
  const jumpTo = (level: Severity) => {
    const list = listRef.current;
    const card = list?.querySelector<HTMLElement>(`[data-worst="${level}"]`);
    if (!list || !card) return;
    const top = card.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 16;
    list.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    card.classList.remove("card-flash");
    void card.offsetWidth; // restart the highlight if it's clicked twice
    card.classList.add("card-flash");
  };

  const scan = (selectionOnly: boolean) => {
    startedAt.current = Date.now();
    setRequested(selectionOnly);
    setScanning(true);
    post({ kind: "scan", selectionOnly });
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const message = event.data?.pluginMessage as ToUi | undefined;
      if (!message) return;

      if (message.kind === "scanned") {
        const result = analyse(message.strings);
        setSuggestions(result.suggestions);
        setScope(message.scope);
        setChecked(message.checked);
        setHandled([]);
        setError(null);
        setLoaded(true);
        const wait = Math.max(0, MIN_SPIN_MS - (Date.now() - startedAt.current));
        window.setTimeout(() => setScanning(false), wait);
      } else if (message.kind === "identity") {
        setIdentity({ reporter: message.reporter, version: message.version });
      } else if (message.kind === "reports") {
        setReports(message.reports);
      } else if (message.kind === "error") {
        setError(message.message);
        setScanning(false);
      }
    };
    window.addEventListener("message", onMessage);
    post({ kind: "reports-load" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Reports in flight, so the retry below doesn't send one a second time.
  const sending = useRef(new Set<string>());

  const markSent = (ids: string[]) => ids.forEach((id) => post({ kind: "report-sent", id }));

  /** Sends a report as soon as it's saved. If it can't go, it stays saved. */
  const submitReport = async (report: Report): Promise<boolean> => {
    const stamped: Report = { ...report, reporter: identity.reporter, version: identity.version };
    if (stamped.id) sending.current.add(stamped.id);
    const sent = await sendFeedback([stamped]);
    post({ kind: "report-add", report: { ...stamped, sent } });
    if (stamped.id) sending.current.delete(stamped.id);
    return sent;
  };

  // Anything that didn't send earlier — offline, or sending wasn't on yet — goes
  // out when the plugin next opens.
  useEffect(() => {
    if (!FEEDBACK_ON) return;
    const waiting = reports.filter((r) => r.id && !r.sent && !sending.current.has(r.id));
    if (waiting.length === 0) return;
    waiting.forEach((r) => sending.current.add(r.id!));
    void sendFeedback(waiting).then((sent) => {
      waiting.forEach((r) => sending.current.delete(r.id!));
      if (sent) markSent(waiting.map((r) => r.id!));
    });
  }, [reports]);

  const open = suggestions.filter((s) => !handled.includes(s.id));
  const onSelection = scope === "selection";
  const counts = {
    error: open.filter((s) => s.worst === "error").length,
    warning: open.filter((s) => s.worst === "warning").length,
    suggestion: open.filter((s) => s.worst === "suggestion").length,
  };

  return (
    <main>
      <header className="top">
        <div className="brand-row">
          <span className="brand">
            <span className="brand-mark" aria-hidden="true">W</span>
            ACKO Wright
          </span>
          {loaded && (
            <button
              type="button"
              className={`refresh ${scanning ? "refresh-spinning" : ""}`}
              title={requested ? "Check the current selection again" : "Check the page again"}
              aria-label="Check again"
              disabled={scanning}
              onClick={() => scan(requested)}
            >
              <Icon d={REFRESH} size={16} />
            </button>
          )}
        </div>

        <div className="tabbar">
          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={requested}
              className={requested ? "tab tab-on" : "tab"}
              onClick={() => (loaded ? scan(true) : setRequested(true))}
            >
              Selection
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!requested}
              className={!requested ? "tab tab-on" : "tab"}
              onClick={() => (loaded ? scan(false) : setRequested(false))}
            >
              Whole page
            </button>
          </div>
        </div>

        {!loaded && (
          <div className="intro">
            <h1 className="title">Check your copy</h1>
            <p className="lede">
              Choose {requested ? "layers" : "a page"} to read. We&rsquo;ll check spelling, grammar and the style guide.
            </p>
            <button
              type="button"
              className={`cta ${scanning ? "cta-spinning" : ""}`}
              disabled={scanning}
              onClick={() => scan(requested)}
            >
              <Icon d={CHECK_CIRCLE} size={18} />
              {scanning ? "Checking…" : requested ? "Check selection" : "Check whole page"}
            </button>
          </div>
        )}

        {loaded && open.length > 0 && (
          <div className="summary">
            <div className="stats">
              {(["error", "warning", "suggestion"] as Severity[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  className={counts[level] === 0 ? "stat stat-none" : "stat"}
                  style={{ ["--accent" as string]: TONE[level].accent }}
                  disabled={counts[level] === 0}
                  title={counts[level] === 0 ? undefined : `Jump to ${TONE[level].label.toLowerCase()}`}
                  onClick={() => jumpTo(level)}
                >
                  <strong className="stat-count">{counts[level]}</strong>
                  <span className="stat-label">
                    <span className="urgency-dot" />
                    {TONE[level].label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {error && <p className="error">{error}</p>}

      <div className="list" ref={listRef}>
        {open.map((item, index) => (
          <Card
            key={item.id}
            item={item}
            index={index}
            onDone={(id) => setHandled((prev) => [...prev, id])}
            onReport={submitReport}
          />
        ))}

        {loaded && open.length === 0 && (
          <div className="empty">
            <span className="empty-mark">
              <Icon d={TICK} size={20} />
            </span>
            <p className="empty-title">{handled.length > 0 ? "All handled" : "Nothing to flag"}</p>
            <p className="empty-note">
              Checked {checked} {checked === 1 ? "string" : "strings"} in {onSelection ? "your selection" : scope} for
              spelling, grammar and the style guide.
            </p>
            <p className="empty-caveat">Meaning and tone still need your eye.</p>
          </div>
        )}
      </div>

    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
