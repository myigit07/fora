"use client";

import { useId, useState } from "react";
import { motion } from "framer-motion";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartTypeToggle } from "./toggleable-chart";
import { CATEGORICAL_PALETTE } from "./chart-colors";
import { fadeInUp } from "@/lib/motion";
import { ChartTooltip } from "./report-tooltip";

type ChartType = "bar" | "line";

export function MultiSeriesToggleableChart({
  data,
  series,
  height = 300,
  valueFormatter,
  defaultType = "bar",
}: {
  data: Record<string, unknown>[];
  series: { key: string; name: string }[];
  height?: number;
  valueFormatter?: (value: number) => string;
  defaultType?: ChartType;
}) {
  const [chartType, setChartType] = useState<ChartType>(defaultType);
  const gradientId = useId();

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ChartTypeToggle value={chartType} onChange={setChartType} />
      </div>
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
                {series.map((s, i) => {
                  const color = CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length];
                  return (
                    <linearGradient
                      key={s.key}
                      id={`multi-fill-${gradientId}-${i}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={color} stopOpacity={0.95} />
                      <stop offset="100%" stopColor={color} stopOpacity={0.35} />
                    </linearGradient>
                  );
                })}
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                fontSize={10}
                interval={0}
                angle={-20}
                textAnchor="end"
                height={50}
              />
              <YAxis fontSize={11} tickFormatter={valueFormatter} width={60} />
              <Tooltip content={<ChartTooltip valueFormatter={valueFormatter} />} />
              {series.length > 1 && <Legend />}
              {series.map((s, i) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  fill={`url(#multi-fill-${gradientId}-${i})`}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive
                  animationDuration={600}
                />
              ))}
            </BarChart>
          ) : (
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                fontSize={10}
                interval={0}
                angle={-20}
                textAnchor="end"
                height={50}
              />
              <YAxis fontSize={11} tickFormatter={valueFormatter} width={60} />
              <Tooltip content={<ChartTooltip valueFormatter={valueFormatter} />} />
              {series.length > 1 && <Legend />}
              {series.map((s, i) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.name}
                  stroke={CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length]}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 6 }}
                  isAnimationActive
                  animationDuration={600}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </motion.div>
    </div>
  );
}
