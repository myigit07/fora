"use client";

import { useId, useState } from "react";
import { motion } from "framer-motion";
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
import { BarChart3, LineChart as LineChartIcon, List } from "lucide-react";
import { cn } from "@/lib/utils";
import { fadeInUp } from "@/lib/motion";
import { ChartTooltip } from "./report-tooltip";

export type ChartType = "bar" | "line" | "list";

export function ChartTypeToggle({
  value,
  onChange,
  showList = false,
}: {
  value: ChartType;
  onChange: (value: ChartType) => void;
  showList?: boolean;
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
      {showList && (
        <button
          type="button"
          onClick={() => onChange("list")}
          aria-pressed={value === "list"}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
            value === "list"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <List className="h-3.5 w-3.5" />
          Liste
        </button>
      )}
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
  allowList = false,
  value,
  onChange,
}: {
  data: Record<string, unknown>[];
  dataKey: string;
  name: string;
  color: string;
  height?: number;
  valueFormatter?: (value: number) => string;
  angledLabels?: boolean;
  defaultType?: ChartType;
  allowList?: boolean;
  value?: ChartType;
  onChange?: (value: ChartType) => void;
}) {
  const [internalType, setInternalType] = useState<ChartType>(defaultType);
  const chartType = value ?? internalType;
  const setChartType = onChange ?? setInternalType;
  const gradientId = useId();
  const fillId = `toggleable-fill-${gradientId}`;
  const strokeId = `toggleable-stroke-${gradientId}`;

  const xAxisProps = angledLabels
    ? {
        fontSize: 9,
        interval: 0 as const,
        angle: -35,
        textAnchor: "end" as const,
        height: 60,
      }
    : { fontSize: 11 };

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ChartTypeToggle value={chartType} onChange={setChartType} showList={allowList} />
      </div>
      {chartType !== "list" && (
        <motion.div
          key={chartType}
          variants={fadeInUp}
          initial="hidden"
          animate="show"
          style={{ width: "100%", height }}
        >
          <ResponsiveContainer>
            {chartType === "bar" ? (
              <BarChart data={data}>
                <defs>
                  <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.35} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" {...xAxisProps} />
                <YAxis fontSize={11} tickFormatter={valueFormatter} width="auto" />
                <Tooltip content={<ChartTooltip valueFormatter={valueFormatter} />} />
                <Bar
                  dataKey={dataKey}
                  name={name}
                  fill={`url(#${fillId})`}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive
                  animationDuration={600}
                />
              </BarChart>
            ) : (
              <LineChart data={data}>
                <defs>
                  <linearGradient id={strokeId} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={color} stopOpacity={0.6} />
                    <stop offset="100%" stopColor={color} stopOpacity={1} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" {...xAxisProps} />
                <YAxis fontSize={11} tickFormatter={valueFormatter} width="auto" />
                <Tooltip content={<ChartTooltip valueFormatter={valueFormatter} />} />
                <Line
                  type="monotone"
                  dataKey={dataKey}
                  name={name}
                  stroke={`url(#${strokeId})`}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: color }}
                  activeDot={{ r: 7 }}
                  isAnimationActive
                  animationDuration={600}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </motion.div>
      )}
    </div>
  );
}
