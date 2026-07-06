"use client";

import type { ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type ChartDataTableColumn<T> = {
  key: string;
  header: string;
  align?: "left" | "right";
  format?: (row: T) => ReactNode;
};

// Shared "list view under the chart" table — same data the chart above it
// renders, in a plain scrollable table so it stays readable no matter how
// many rows/months the active filter produces.
export function ChartDataTable<T extends Record<string, unknown>>({
  columns,
  rows,
  emptyMessage = "Veri yok.",
}: {
  columns: ChartDataTableColumn<T>[];
  rows: T[];
  emptyMessage?: string;
}) {
  return (
    <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-white/10">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead
                key={c.key}
                className={c.align === "right" ? "text-right" : ""}
              >
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="text-center text-muted-foreground"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row, i) => (
            <TableRow key={i}>
              {columns.map((c) => (
                <TableCell
                  key={c.key}
                  className={c.align === "right" ? "text-right" : ""}
                >
                  {c.format ? c.format(row) : String(row[c.key] ?? "")}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
