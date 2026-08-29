"use client";

import { useEffect, useState } from "react";

// Tailwind's `md` breakpoint is 768px; below it we treat the viewport as a
// phone/touch layout. Used to suppress the combobox search auto-focus on mobile
// (which would pop the on-screen keyboard before the user can see the options).
const MOBILE_QUERY = "(max-width: 767px)";

export function useIsMobile(): boolean {
  // Starts false so SSR + first client render agree (no hydration mismatch);
  // the effect corrects it on mount, well before any dropdown is opened.
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return isMobile;
}
