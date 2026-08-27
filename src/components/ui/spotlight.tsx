/**
 * REDESIGN (shadcn monokrom): eski altın/mavi "ambient glow" tamamen kaldırıldı.
 * Restrained monokrom sistemde dekoratif hero-glow yok — bileşen artık hiçbir şey
 * render etmez (API korunur, tüm sayfalardaki kullanımlar sorunsuz no-op olur).
 */
export function Spotlight(_props: { className?: string }) {
  return null;
}
