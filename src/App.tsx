import { useEffect, useMemo, useState } from "react";
import { Canvas } from "./components/Canvas";
import { Findings } from "./components/Findings";
import { ScreenReview } from "./components/ScreenReview";
import { CONTENT_TYPES } from "./lib/contentTypes";
import { imageFromClipboard, imageSize, readImage } from "./lib/ocr";
import { suggest } from "./lib/rules/suggest";
import type { ContentType, Finding } from "./lib/rules/types";
import { buildRows, UNTYPED, type ScreenString } from "./lib/screen";
import { readScreenWithVision, VISION_KEY } from "./lib/vision";

interface Shot {
  url: string;
  width: number;
  height: number;
  strings: ScreenString[];
  /** True when the vision model identified what each string is. */
  typed: boolean;
}


export default function App() {
  const [text, setText] = useState("");
  const [contentType, setContentType] = useState<ContentType>("generic");
  const [earlyJourney, setEarlyJourney] = useState(false);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [corrected, setCorrected] = useState("");
  const [checked, setChecked] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [shot, setShot] = useState<Shot | null>(null);
  const [handled, setHandled] = useState<Record<string, "resolved" | "removed">>({});

  const allRows = useMemo(() => (shot ? buildRows(shot.strings) : []), [shot]);
  const rows = allRows.filter((row) => !handled[row.id]);
  const openFindings = findings.filter((finding) => !handled[finding.id]);
  const resolvedCount = Object.values(handled).filter((v) => v === "resolved").length;

  const reset = () => {
    setChecked(false);
    setFindings([]);
    setActiveId(null);
    setHandled({});
  };

  const handleText = (value: string) => {
    setText(value);
    if (checked) reset();
  };

  const handleCheck = () => {
    const { findings: result, corrected: best } = suggest(text, contentType, [], { earlyJourney });

    setFindings(result);
    setCorrected(best ?? text);
    setChecked(true);
    setActiveId(null);
    setHandled({});
  };

  const mark = (id: string, how: "resolved" | "removed") => {
    setHandled((previous) => ({ ...previous, [id]: how }));
    setActiveId(null);
  };

  const handleImage = async (file: File) => {
    reset();
    setBusy(true);
    setProgress(0);
    setStatus("");
    const url = URL.createObjectURL(file);
    try {
      let next: Omit<Shot, "url">;

      if (VISION_KEY) {
        setStatus("Reading your screen");
        setProgress(40);
        const { width, height } = await imageSize(url);
        const seen = await readScreenWithVision(url, width, height, VISION_KEY);
        setProgress(100);
        next = {
          width,
          height,
          typed: true,
          strings: seen.map(({ text: value, box, contentType, role }) => ({
            text: value,
            box,
            contentType,
            role,
          })),
        };
      } else {
        const ocr = await readImage(url, (percent, label) => {
          setProgress(percent);
          setStatus(label);
        });
        next = {
          width: ocr.width,
          height: ocr.height,
          typed: false,
          strings: ocr.lines.map((line) => ({ ...line, contentType: UNTYPED })),
        };
      }

      setShot((previous) => {
        if (previous) URL.revokeObjectURL(previous.url);
        return { url, ...next };
      });
      setText("");
    } catch (error) {
      console.error("[screen] failed", error);
      setStatus(error instanceof Error ? error.message : "Couldn't read that image");
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(null);
    setText("");
    reset();
  };

  // Paste a screenshot anywhere on the page, not just into the box.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const image = imageFromClipboard(event.clipboardData?.items ?? null);
      if (!image) return;
      event.preventDefault();
      void handleImage(image);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const ready = text.trim().length > 0 && !busy;
  const showControls = (ready || shot !== null) && !busy;

  return (
    <main className="ambient min-h-screen px-5 pb-24 pt-14">
      <header className="mb-10 text-center">
        <h1 className="wordmark text-[30px] font-bold text-white">ACKO Wright</h1>
      </header>

      <div className={`mx-auto w-full ${shot ? "max-w-5xl" : "max-w-2xl"}`}>
        {shot && !busy ? (
          <ScreenReview
            url={shot.url}
            width={shot.width}
            height={shot.height}
            rows={rows}
            strings={shot.strings.map((line) => line.text)}
            allHandled={allRows.length > 0 && rows.length === 0}
            activeId={activeId}
            onSelect={setActiveId}
            onResolve={(id) => mark(id, "resolved")}
            onRemove={(id) => mark(id, "removed")}
          />
        ) : (
          <Canvas
            text={text}
            onTextChange={handleText}
            findings={openFindings}
            checked={checked}
            onEdit={reset}
            activeId={activeId}
            onSelectFinding={setActiveId}
            busy={busy}
            progress={progress}
            status={status}
            onImage={handleImage}
          />
        )}

        {showControls && (
          <div className="glass-accent animate-rise mt-6 rounded-[20px] p-5">
            {/* Content type is a property of a single string. On a screen we
                can't tell a button from a label, so we don't ask. */}
            {!shot && (
              <p className="mb-3 text-[15px] font-semibold text-white">
                What kind of copy is this?
              </p>
            )}

            <div className="flex items-start gap-4">
              <div className="flex flex-1 flex-wrap gap-1.5">
                {shot
                  ? null
                  : CONTENT_TYPES.map((type) => (
                      <button
                        key={type.value}
                        type="button"
                        onClick={() => {
                          setContentType(type.value);
                          if (checked) reset();
                        }}
                        className={`rounded-full px-3 py-1.5 text-[13px] transition-all duration-200 ${
                          contentType === type.value
                            ? "bg-white text-slate-900"
                            : "text-white/40 hover:bg-white/10 hover:text-white/80"
                        }`}
                      >
                        {type.label}
                      </button>
                    ))}
                {!shot && (
                  <label className="mt-2 flex w-full cursor-pointer items-center gap-2 text-[12px] text-white/45">
                    <input
                      type="checkbox"
                      checked={earlyJourney}
                      onChange={(event) => {
                        setEarlyJourney(event.target.checked);
                        if (checked) reset();
                      }}
                      className="accent-white"
                    />
                    Early in a buying or onboarding journey — explain insurance jargon
                  </label>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-4">
              <p className="py-1.5 text-[13px] text-white/35">
                {shot
                  ? rows.length === 0
                    ? "All clear"
                    : `${rows.length} to look at`
                  : checked
                    ? openFindings.length === 0
                      ? "All clear"
                      : `${openFindings.length} found`
                    : null}
                {resolvedCount > 0 && (
                  <span className="text-emerald-400/70"> · {resolvedCount} resolved</span>
                )}
              </p>

              {shot ? (
                <button
                  type="button"
                  onClick={startOver}
                  className="rounded-full px-4 py-2 text-[13px] text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                >
                  Start over
                </button>
              ) : (
                !checked && (
                  <button
                    type="button"
                    onClick={handleCheck}
                    className="rounded-full bg-violet-500 px-6 py-2.5 text-[14px] font-semibold text-white transition-colors duration-200 hover:bg-violet-400"
                  >
                    Check
                  </button>
                )
              )}
              </div>
            </div>
          </div>
        )}

        {checked && !shot && (
          <Findings
            findings={openFindings}
            activeId={activeId}
            onSelect={setActiveId}
            onResolve={(id) => mark(id, "resolved")}
            onRemove={(id) => mark(id, "removed")}
            corrected={corrected}
          />
        )}
      </div>
    </main>
  );
}
