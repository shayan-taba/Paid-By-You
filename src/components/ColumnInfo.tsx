"use client";

import Tooltip from "@mui/material/Tooltip";

/**
 * A short column heading with an ⓘ that gives the full name. The tooltip opens on hover, on
 * keyboard focus and on tap, and screen readers get the full name as the heading's text.
 */
export function ColumnInfo({ short, full }: { short: string; full: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{full}</span>
      <Tooltip title={full} enterTouchDelay={0} leaveTouchDelay={4000} arrow>
        <button
          type="button"
          aria-label={`Full column name: ${full}`}
          className="inline-flex h-6 w-6 cursor-help items-center justify-center rounded-full text-[#4A525C] hover:bg-[#E3E6EA] focus-visible:outline-2 focus-visible:outline-[#1B1F24]"
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7.5v.5" />
          </svg>
        </button>
      </Tooltip>
    </span>
  );
}
