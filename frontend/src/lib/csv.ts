/** Dashboard lines as CSV for Excel (pure, unit-tested). */
import type { DashboardLine } from "./dashboard";

const COLUMNS: [string, (l: DashboardLine, origin: string) => unknown][] = [
  ["Return by", (l) => l.return_by_date],
  ["Solicitation", (l) => l.solicitation_number],
  ["Line", (l) => l.line_no],
  ["NSN", (l) => l.nsn],
  ["FSC", (l) => l.fsc],
  ["Item", (l) => l.nomenclature],
  ["Qty", (l) => l.quantity],
  ["UI", (l) => l.unit_of_issue],
  ["Set-aside", (l) => l.set_aside],
  ["Predicted winning price", (l) => cents(l.predicted_median)],
  ["Your cost per unit", (l) => cents(l.landed_cost)],
  ["Cost basis", (l) => (l.landed_cost == null ? "" : l.flags.provisional ? "estimate (no quote yet)" : "supplier quote")],
  ["Suggested bid", (l) => cents(l.recommended_bid)],
  ["Chance to win", (l) => (l.p_win == null ? null : Math.round(l.p_win * 1000) / 1000)],
  ["Expected profit", (l) => (l.expected_profit == null ? null : Math.round(l.expected_profit * 100) / 100)],
  ["Confidence", (l) => l.flags.confidence],
  ["Quote first", (l) => (l.flags.needs_quote ? "yes" : "")],
  ["No bid", (l) => (l.no_bid ? l.no_bid_reason ?? "yes" : "")],
  ["Quotes", (l) => l.quote_status.label],
  ["Link", (l, origin) => `${origin}/rfq/${l.solicitation_number}`],
];

/** Money to cents (4 decimals below $1, where DLA prices sub-dollar items). */
function cents(v: number | null | undefined): number | null {
  if (v == null) return null;
  const d = Math.abs(v) < 1 ? 10_000 : 100;
  return Math.round(v * d) / d;
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function linesToCsv(lines: DashboardLine[], origin = ""): string {
  const head = COLUMNS.map(([h]) => h).join(",");
  const rows = lines.map((l) => COLUMNS.map(([, f]) => cell(f(l, origin))).join(","));
  return [head, ...rows].join("\r\n") + "\r\n";
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }); // BOM: Excel reads UTF-8
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
