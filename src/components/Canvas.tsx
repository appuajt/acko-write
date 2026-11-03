import { useEffect, useRef, useState } from "react";
import { buildSegments } from "../lib/highlight";
import { imageFromClipboard } from "../lib/ocr";
import { GLASS_SEVERITY } from "../lib/screen";
import type { Finding } from "../lib/rules/types";

interface CanvasProps {
  text: string;
  onTextChange: (value: string) => void;
  findings: Finding[];
  checked: boolean;
  onEdit: () => void;
  activeId: string | null;
  onSelectFinding: (id: string | null) => void;
  busy: boolean;
  progress: number;
  status: string;
  onImage: (file: File) => void;
}

const SURFACE = "w-full min-h-[240px] text-[21px] leading-[1.65] tracking-[-0.01em] text-white";

export function Canvas({
  text,
  onTextChange,
  findings,
  checked,
  onEdit,
  activeId,
  onSelectFinding,
  busy,
  progress,
  status,
  onImage,
}: CanvasProps) {
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!checked && !busy) textareaRef.current?.focus();
  }, [checked, busy]);

  const handlePaste = (event: React.ClipboardEvent) => {
    const image = imageFromClipboard(event.clipboardData.items);
    if (image) {
      event.preventDefault();
      onImage(image);
    }
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith("image/"));
    if (file) onImage(file);
  };

  const segments = checked ? buildSegments(text, findings) : [];

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`glass relative rounded-[26px] p-7 transition-all duration-500 ease-out sm:p-9 ${
        dragging ? "ring-2 ring-violet-400/60" : ""
      }`}
    >
      {busy ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center gap-5">
          <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-violet-400 transition-[width] duration-300 ease-out"
              style={{ width: `${Math.max(progress, 8)}%` }}
            />
          </div>
          <p className="text-sm text-white/40">{status || "Reading your image"}</p>
        </div>
      ) : checked ? (
        <div
          onClick={onEdit}
          className={`${SURFACE} cursor-text whitespace-pre-wrap break-words`}
          title="Click to edit"
        >
          {segments.map((segment, i) =>
            segment.finding ? (
              <mark
                key={`${segment.finding.id}-${i}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectFinding(activeId === segment.finding!.id ? null : segment.finding!.id);
                }}
                style={{
                  background: GLASS_SEVERITY[segment.finding.severity].tint,
                  animationDelay: `${Math.min(i * 40, 600)}ms`,
                }}
                className={`animate-mark cursor-pointer rounded-[6px] px-[4px] py-[2px] text-white transition-all duration-200 ${
                  activeId === segment.finding.id ? "ring-1 ring-white/40" : ""
                }`}
              >
                {segment.text}
              </mark>
            ) : (
              <span key={i}>{segment.text}</span>
            ),
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          onPaste={handlePaste}
          spellCheck={false}
          placeholder="Paste the copy or a screenshot here"
          className={`${SURFACE} resize-none border-0 bg-transparent p-0 outline-none placeholder:text-white/25`}
        />
      )}

      {!text && !busy && !checked && (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="mt-2 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] text-white/40 transition-colors hover:bg-white/10 hover:text-white/75"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="3" width="18" height="18" rx="4" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="m21 15-5-5L5 21" />
          </svg>
          choose an image
        </button>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImage(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
