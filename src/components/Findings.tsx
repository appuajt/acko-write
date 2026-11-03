import { GLASS_SEVERITY } from "../lib/screen";
import type { Finding } from "../lib/rules/types";
import { CardActions } from "./CardActions";
import { CopyButton } from "./CopyButton";

interface FindingsProps {
  findings: Finding[];
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onResolve: (id: string) => void;
  onRemove: (id: string) => void;
  corrected: string;
}

export function Findings({
  findings,
  activeId,
  onSelect,
  onResolve,
  onRemove,
  corrected,
}: FindingsProps) {
  if (findings.length === 0) {
    return (
      <div className="animate-rise mt-8 text-center">
        <p className="text-[17px] text-white/55">Nothing to flag.</p>
        <p className="mt-1.5 text-[13px] text-white/35">
          Checked spelling, grammar and the style guide. Meaning and tone still need your eye.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-9">
      <h2 className="mb-3 px-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-white/35">
        Suggestions
      </h2>

      <div className="space-y-3">
      {findings.map((finding, i) => {
        const glass = GLASS_SEVERITY[finding.severity];
        const active = activeId === finding.id;
        return (
          <div
            key={finding.id}
            onClick={() => onSelect(active ? null : finding.id)}
            onMouseEnter={() => onSelect(finding.id)}
            onMouseLeave={() => onSelect(null)}
            style={{ animationDelay: `${Math.min(i * 55, 600)}ms` }}
            className={`glass animate-glass cursor-pointer rounded-[18px] px-5 py-4 transition-all duration-300 ${
              active ? "-translate-y-0.5" : ""
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${glass.chip}`}
                  >
                    {glass.label}
                  </span>
                </div>

                <p className="mt-2.5 text-[14px] leading-snug text-white/55">{finding.message}</p>

                {/* Every card offers the fully corrected string, not just this
                    one rule's fix — otherwise copying a card still pastes copy
                    that breaks another rule. */}
                {corrected && corrected !== finding.text && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2.5 flex items-start gap-2 rounded-xl bg-white/[0.07] py-2 pl-3 pr-1.5 ring-1 ring-inset ring-white/10"
                  >
                    <p className="min-w-0 flex-1 text-[14.5px] font-semibold leading-snug text-white">
                      {corrected}
                    </p>
                    <CopyButton value={corrected} />
                  </div>
                )}

                <div
                  className={`grid transition-all duration-300 ease-out ${
                    active ? "mt-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <p className="overflow-hidden text-[12px] text-white/35">{finding.guideRef}</p>
                </div>
              </div>

              <CardActions
                onResolve={() => onResolve(finding.id)}
                onRemove={() => onRemove(finding.id)}
              />
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
