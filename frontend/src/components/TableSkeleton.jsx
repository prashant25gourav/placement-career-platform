import React from "react";

const WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-3/5", "w-2/5"];

export default function TableSkeleton({ rows = 5, cols = 4 }) {
  return (
    <div role="status" aria-label="Loading data" className="w-full">
      <div className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)] px-4 py-3 grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, c) => (
          <div key={c} className="h-3 w-1/2 rounded-[4px] bg-[var(--border-default)]" />
        ))}
      </div>
      <div className="divide-y divide-[var(--border-default)]">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="px-4 py-3.5 grid gap-4 items-center"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, c) => (
              <div
                key={c}
                className={`h-3.5 rounded-[4px] bg-[var(--bg-elevated)] ${WIDTHS[(r + c) % WIDTHS.length]}`}
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">Loading...</span>
    </div>
  );
}

export function CardSkeleton({ count = 3 }) {
  return (
    <div role="status" aria-label="Loading items" className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="inst-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-48 rounded-[4px] bg-[var(--bg-elevated)]" />
            <div className="h-6 w-20 rounded-[6px] bg-[var(--bg-elevated)]" />
          </div>
          <div className="h-3 w-3/4 rounded-[4px] bg-[var(--bg-elevated)]" />
          <div className="h-3 w-1/2 rounded-[4px] bg-[var(--bg-elevated)]" />
        </div>
      ))}
      <span className="sr-only">Loading...</span>
    </div>
  );
}
