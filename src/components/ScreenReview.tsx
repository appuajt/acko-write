import { useEffect, useRef, useState } from "react";
import { GLASS_SEVERITY, type Row } from "../lib/screen";
import { CardActions } from "./CardActions";
import { CopyButton } from "./CopyButton";

interface ScreenReviewProps {
  url: string;
  width: number;
  height: number;
  rows: Row[];
  /** Every string read off the screen, flagged or not. */
  strings: string[];
  /** True when there were findings and the user has cleared them all. */
  allHandled: boolean;
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onResolve: (id: string) => void;
  onRemove: (id: string) => void;
}

const STAGGER = 100;

function EmptyState({ strings, allHandled }: { strings: string[]; allHandled: boolean }) {
  const [showAll, setShowAll] = useState(false);

  return (
    <div className="glass animate-glass rounded-[18px] p-5">
      <p className="text-[15px] font-semibold text-white">
        {allHandled ? "All handled" : "Nothing flagged"}
      </p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-white/45">
        {allHandled
          ? "You've cleared every suggestion on this screen."
          : strings.length === 0
            ? "No text could be read from this image. Try a sharper screenshot, or export it at 2x."
            : `Checked ${strings.length} strings for spelling, grammar and the style guide and found nothing to change. Meaning and tone still need your eye.`}
      </p>

      {strings.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="mt-3 rounded-full bg-white/10 px-3 py-1.5 text-[12px] text-white/70 transition-colors hover:bg-white/15 hover:text-white"
          >
            {showAll ? "Hide what we read" : "See what we read"}
          </button>

          {showAll && (
            <ul className="mt-3 space-y-1.5 border-t border-white/10 pt-3">
              {strings.map((line, i) => (
                <li key={`${line}-${i}`} className="text-[12.5px] leading-snug text-white/40">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export function ScreenReview({
  url,
  width,
  height,
  rows,
  strings,
  allHandled,
  activeId,
  onSelect,
  onResolve,
  onRemove,
}: ScreenReviewProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const active = rows.find((row) => row.id === activeId) ?? null;

  // Bring the selected string into view inside the phone, like scrolling to it.
  useEffect(() => {
    const screen = screenRef.current;
    const img = imgRef.current;
    if (!active || !screen || !img || !img.clientWidth) return;

    const scale = img.clientWidth / width;
    const top = active.box.y0 * scale;
    const boxHeight = (active.box.y1 - active.box.y0) * scale;
    screen.scrollTo({
      top: Math.max(0, top + boxHeight / 2 - screen.clientHeight / 2),
      behavior: "smooth",
    });
  }, [active, width]);

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[auto_minmax(0,1fr)]">
      {/* A real 375x812 viewport — the screen scrolls inside it, like a phone. */}
      <div className="mx-auto w-[375px] shrink-0 lg:sticky lg:top-8">
        <div className="rounded-[46px] bg-[#0c0c11] p-[10px] shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.16)] ring-1 ring-white/10">
          <div
            ref={screenRef}
            className="no-scrollbar h-[812px] overflow-y-auto overflow-x-hidden rounded-[38px] bg-white"
          >
            <div className="relative">
              <img ref={imgRef} src={url} alt="" className="block w-full" />

              {active && (
                <div
                  key={active.id}
                  style={{
                    left: `${(active.box.x0 / width) * 100}%`,
                    top: `${(active.box.y0 / height) * 100}%`,
                    width: `${((active.box.x1 - active.box.x0) / width) * 100}%`,
                    height: `${((active.box.y1 - active.box.y0) / height) * 100}%`,
                    background: GLASS_SEVERITY[active.worst].tint,
                    boxShadow: `0 0 0 1.5px ${GLASS_SEVERITY[active.worst].stroke}, 0 6px 28px -4px ${GLASS_SEVERITY[active.worst].glow}`,
                    ["--spot" as string]: GLASS_SEVERITY[active.worst].stroke,
                  }}
                  className="spotlight pointer-events-none absolute -m-[5px] rounded-[8px] p-[5px]"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-3 px-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-white/35">
          Suggestions
        </h2>

        <div className="space-y-3">
          {rows.length === 0 && <EmptyState strings={strings} allHandled={allHandled} />}

        {rows.map((row, i) => {
          const glass = GLASS_SEVERITY[row.worst];
          const selected = activeId === row.id;
          return (
            <div
              key={row.id}
              onClick={() => onSelect(selected ? null : row.id)}
              style={{ animationDelay: `${i * STAGGER}ms` }}
              className={`glass animate-glass cursor-pointer rounded-[18px] p-4 transition-all duration-300 ${
                selected ? "-translate-y-0.5 ring-1 ring-white/25" : "hover:-translate-y-0.5"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span
                    className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${glass.chip}`}
                  >
                    {glass.label}
                  </span>
                  {row.role && (
                    <span className="whitespace-nowrap rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/50">
                      {row.role}
                    </span>
                  )}
                </div>
                <CardActions
                  onResolve={() => onResolve(row.id)}
                  onRemove={() => onRemove(row.id)}
                />
              </div>

              <p className="mt-3 text-[14px] leading-snug text-white/70">&ldquo;{row.text}&rdquo;</p>

              <ul className="mt-2 space-y-1">
                {row.why.map((reason) => (
                  <li key={reason} className="text-[12.5px] leading-snug text-white/40">
                    {reason}
                  </li>
                ))}
              </ul>

              {row.corrected && (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-white/[0.07] py-2 pl-3 pr-1.5 ring-1 ring-inset ring-white/10">
                  <p className="min-w-0 flex-1 text-[14.5px] font-semibold leading-snug text-white">
                    {row.corrected}
                  </p>
                  <CopyButton value={row.corrected} />
                </div>
              )}
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}
