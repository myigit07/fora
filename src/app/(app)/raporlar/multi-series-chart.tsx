"use client";

import { useState } from "react";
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
              <XAxis
                dataKey="label"
                fontSize={10}
                interval={0}
                angle={-20}
                textAnchor="end"
                height={50}
              />
              <YAxis fontSize={11} tickFormatter={valueFormatter} width={60} />
              <Tooltip formatter={tooltipFormatter} />
              {series.length > 1 && <Legend />}
              {series.map((s, i) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  fill={CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length]}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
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
              <Tooltip formatter={tooltipFormatter} />
              {series.length > 1 && <Legend />}
              {series.map((s, i) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.name}
                  stroke={CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
