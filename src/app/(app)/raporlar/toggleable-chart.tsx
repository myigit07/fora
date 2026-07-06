"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, LineChart as LineChartIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type ChartType = "bar" | "line";

export function ChartTypeToggle({
  value,
  onChange,
}: {
  value: ChartType;
  onChange: (value: ChartType) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border p-0.5">
      <button
        type="button"
        onClick={() => onChange("bar")}
        aria-pressed={value === "bar"}
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
          value === "bar"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <BarChart3 className="h-3.5 w-3.5" />
        Çubuk Grafiği
      </button>
      <button
        type="button"
        onClick={() => onChange("line")}
        aria-pressed={value === "line"}
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
          value === "line"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <LineChartIcon className="h-3.5 w-3.5" />
        Çizgi Grafiği
      </button>
    </div>
  );
}

export function ToggleableChart({
  data,
  dataKey,
  name,
  color,
  height = 260,
  valueFormatter,
  angledLabels = false,
  defaultType = "bar",
}: {
  data: Record<string, unknown>[];
  dataKey: string;
  name: string;
  color: string;
  height?: number;
  valueFormatter?: (value: number) => string;
  angledLabels?: boolean;
  defaultType?: ChartType;
}) {
  const [chartType, setChartType] = useState<ChartType>(defaultType);

  const xAxisProps = angledLabels
    ? {
        fontSize: 9,
        interval: 0 as const,
        angle: -35,
        textAnchor: "end" as const,
        height: 60,
      }
    : { fontSize: 11 };

  const tooltipFormatter = (value: unknown) =>
    valueFormatter ? valueFormatter(Number(value)) : String(value);

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ChartTypeToggle value={chartType} onChange={setChartType} />
      </div>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer>
          {chartType === "bar" ? (
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" {...xAxisProps} />
              <YAxis fontSize={11} tickFormatter={valueFormatter} width={60} />
              <Tooltip formatter={tooltipFormatter} />
              <Bar
                dataKey={dataKey}
                name={name}
                fill={color}
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
            </BarChart>
          ) : (
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" {...xAxisProps} />
              <YAxis fontSize={11} tickFormatter={valueFormatter} width={60} />
              <Tooltip formatter={tooltipFormatter} />
              <Line
                type="monotone"
                dataKey={dataKey}
                name={name}
                stroke={color}
                strokeWidth={2}
                dot={{ r: 4, fill: color }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
