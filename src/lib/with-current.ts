/**
 * Ensures a stored/selected value is present in a catalog option list, so a
 * controlled <Select> bound to it never loses the value when the catalog item
 * was later deactivated (or belongs to a different active set). Mirrors the
 * Daire Kartı Tip/Cephe pattern; shared so currency and expense-item dropdowns
 * behave identically.
 */
export function withCurrent(
  options: string[],
  current: string | null | undefined
): string[] {
  if (current && !options.includes(current)) return [current, ...options];
  return options;
}
