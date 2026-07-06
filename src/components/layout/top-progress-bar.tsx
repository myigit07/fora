"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

export function TopProgressBar() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setVisible(false);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, [pathname]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const anchor = (e.target as HTMLElement)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("http") ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        anchor.hasAttribute("download") ||
        anchor.target === "_blank"
      ) {
        return;
      }
      setVisible(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setVisible(false), 4000);
    }
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, []);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-[100] flex justify-center px-3 pt-1.5"
      role="progressbar"
      aria-label="Sayfa yükleniyor"
    >
      <div className="h-1.5 w-full max-w-none overflow-hidden rounded-full border border-white/10 bg-white/5 backdrop-blur-sm">
        <div
          className="h-full w-1/3 rounded-full bg-gradient-to-r from-primary via-accent to-primary shadow-[0_0_16px_3px_rgba(201,168,76,0.55)]"
          style={{ animation: "top-progress-indeterminate 1.4s ease-in-out infinite" }}
        />
      </div>
    </div>
  );
}
