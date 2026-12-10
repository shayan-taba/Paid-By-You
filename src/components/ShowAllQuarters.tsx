"use client";

import { useState, type ReactNode } from "react";
import Button from "@mui/material/Button";

/** Rows past the first few stay hidden until asked for. Rows opt in with SHOW_ALL_HIDDEN. */
export function ShowAllQuarters({ total, children }: { total: number; children: ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <div className="group" data-all={all}>
      {children}
      {total > LATEST_COUNT && (
        <Button variant="outlined" className="mt-3 min-h-11" onClick={() => setAll(!all)}>
          {all ? `Show the latest ${LATEST_COUNT} quarters` : `Show all ${total} quarters`}
        </Button>
      )}
    </div>
  );
}

export const LATEST_COUNT = 4;
/** On a row: hidden while ShowAllQuarters shows only the latest. */
export const SHOW_ALL_HIDDEN = "group-data-[all=false]:hidden";
