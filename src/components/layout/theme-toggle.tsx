"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Light/Dark tema seçici (sağ üst). next-themes kullanmadan, html.dark sınıfını
 * doğrudan değiştirir ve tercihi localStorage('fora-theme')'e yazar. İlk paint
 * öncesi doğru tema layout'taki no-flash script ile uygulanır.
 */
export function ThemeToggle() {
  // Single state object so the mount-sync effect makes exactly ONE setState call
  // (avoids react-hooks/set-state-in-effect flagging a second one). `mounted` gates
  // the icon so SSR/first-paint stays hydration-safe; `isDark` mirrors the real DOM
  // theme set by the layout no-flash script before hydration.
  const [state, setState] = useState({ mounted: false, isDark: true });
  const { mounted, isDark } = state;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({
      mounted: true,
      isDark: document.documentElement.classList.contains("dark"),
    });
  }, []);

  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem("fora-theme", next ? "dark" : "light");
    } catch {}
    setState((s) => ({ ...s, isDark: next }));
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      title={isDark ? "Aydınlık temaya geç" : "Karanlık temaya geç"}
      aria-label="Temayı değiştir"
    >
      {mounted && isDark ? (
        <Sun className="h-5 w-5" />
      ) : (
        <Moon className="h-5 w-5" />
      )}
    </Button>
  );
}
