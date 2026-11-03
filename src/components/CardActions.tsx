interface CardActionsProps {
  onResolve: () => void;
  onRemove: () => void;
}

export function CardActions({ onResolve, onRemove }: CardActionsProps) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        title="Mark as resolved"
        aria-label="Mark as resolved"
        onClick={(e) => {
          e.stopPropagation();
          onResolve();
        }}
        className="rounded-full p-1.5 text-white/35 transition-colors duration-200 hover:bg-emerald-400/15 hover:text-emerald-300"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 13 4 4L19 7" />
        </svg>
      </button>
      <button
        type="button"
        title="Dismiss"
        aria-label="Dismiss"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className="rounded-full p-1.5 text-white/35 transition-colors duration-200 hover:bg-white/10 hover:text-white/80"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}
