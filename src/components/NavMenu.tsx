"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AppLink } from "@/components/AppLink";

/**
 * A main-navigation item with its own page and a few pages under it. On phones the sub-links
 * are listed underneath. On wider screens they open in a menu on hover, on keyboard focus, or
 * by tapping the arrow button, so touch screens without hover can reach them too.
 */
export function NavMenu({
  label,
  href,
  items,
}: {
  label: string;
  href: string;
  items: readonly (readonly [string, string])[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <li ref={ref} className="group relative">
      <span className="inline-flex items-center gap-0.5">
        <AppLink href={href} underline="hover" color="text.primary">
          {label}
        </AppLink>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`More under ${label}`}
          onClick={() => setOpen((o) => !o)}
          className="-my-2 hidden h-8 w-8 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 text-[#1B1F24] hover:bg-[#F5F1FA] sm:inline-flex"
        >
          <svg
            width={12}
            height={12}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            aria-hidden="true"
            className={open ? "rotate-180" : ""}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </span>
      <ul
        id={id}
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest("a")) return;
          setOpen(false);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
        aria-label={`More on ${label.toLowerCase()}`}
        className={`mt-1 flex flex-wrap gap-x-4 pl-0 text-[0.875rem] sm:absolute sm:top-full sm:right-0 sm:z-10 sm:mt-0 sm:min-w-[12rem] sm:flex-col sm:gap-0 sm:rounded sm:border sm:border-[#D5D9DE] sm:bg-white sm:py-1 sm:shadow-md sm:transition-opacity sm:group-focus-within:visible sm:group-focus-within:opacity-100 sm:group-hover:visible sm:group-hover:opacity-100 ${open ? "sm:visible sm:opacity-100" : "sm:invisible sm:opacity-0"}`}
      >
        {items.map(([to, text]) => (
          <li key={to}>
            <AppLink
              href={to}
              underline="hover"
              color="text.secondary"
              className="block sm:px-4 sm:py-2 sm:text-[#1B1F24] sm:hover:bg-[#F5F1FA]"
            >
              {text}
            </AppLink>
          </li>
        ))}
      </ul>
    </li>
  );
}
