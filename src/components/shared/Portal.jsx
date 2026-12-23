import { createPortal } from "react-dom";

/**
 * Draws a pop-up at the end of <body>.
 *
 * The header, the content area and the bottom navigation are each fixed to the
 * screen, and each is its own layer. A pop-up left inside the header or the
 * content area can never rise above the bottom navigation, whatever z-index it
 * has, so on a phone its buttons end up hidden behind the tab bar. Drawn here
 * it sits above all three.
 */
export default function Portal({ children }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="text-slate-900 dark:text-slate-100">{children}</div>,
    document.body
  );
}
