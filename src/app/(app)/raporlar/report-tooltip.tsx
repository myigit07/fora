"use client";

type TooltipPayloadEntry = {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
};

export function ChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
  formatter,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string | number;
  valueFormatter?: (value: number) => string;
  formatter?: (
    value: number | string,
    name: string,
    entry: TooltipPayloadEntry
  ) => [string, string];
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-xl border border-white/15 bg-popover/95 px-4 py-3 text-sm shadow-2xl backdrop-blur-md">
      {label !== undefined && (
        <p className="mb-1.5 text-sm font-semibold text-foreground">{label}</p>
      )}
      <div className="space-y-1.5">
        {payload.map((entry, i) => {
          const [displayValue, displayName] = formatter
            ? formatter(entry.value ?? "", entry.name ?? "", entry)
            : [
                valueFormatter ? valueFormatter(Number(entry.value)) : String(entry.value),
                entry.name ?? "",
              ];
          return (
            <div key={i} className="flex items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {displayName && (
                <span className="text-sm text-muted-foreground">{displayName}:</span>
              )}
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {displayValue}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
