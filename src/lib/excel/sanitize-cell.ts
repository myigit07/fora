const FORMULA_TRIGGER_CHARS = new Set(["=", "+", "-", "@"]);

/**
 * Neutralizes spreadsheet formula injection (OWASP "CSV Injection"): a cell
 * value starting with =, +, -, or @ can be reinterpreted as a formula by
 * spreadsheet software when the file is opened. Prefixing with a single
 * quote forces it to render as literal text instead.
 */
export function sanitizeCellValue<T extends string | number>(value: T): T {
  if (typeof value === "string" && FORMULA_TRIGGER_CHARS.has(value[0])) {
    return `'${value}` as T;
  }
  return value;
}

export function sanitizeRow<T extends Record<string, string | number>>(row: T): T {
  const sanitized = { ...row };
  for (const key of Object.keys(sanitized) as (keyof T)[]) {
    sanitized[key] = sanitizeCellValue(sanitized[key]);
  }
  return sanitized;
}
