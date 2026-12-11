import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * False in the server HTML and until React has taken over the page, then true. Lets a control
 * show a plain-HTML fallback (such as a Go button) only while scripts aren't running yet.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
