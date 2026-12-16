/** Chart data builders (pure, unit-tested). */

export interface LandedBreakdown {
  supplier_unit_price?: number;
  effective_unit_price?: number;
  freight_per_unit?: number;
  packaging_per_unit?: number;
  inspection_allowance?: number;
  first_article_allowance_per_unit?: number;
  financing_cost?: number;
  overhead?: number;
  landed?: number;
}

export interface WaterfallStep {
  name: string;
  base: number; // invisible offset
  value: number; // visible bar height
  total: boolean;
}

const STEPS: [keyof LandedBreakdown, string][] = [
  ["freight_per_unit", "Freight"],
  ["packaging_per_unit", "Packaging"],
  ["inspection_allowance", "Inspection"],
  ["first_article_allowance_per_unit", "1st article"],
  ["financing_cost", "Financing"],
  ["overhead", "Overhead"],
];

/** Landed-cost waterfall: supplier price, then each add-on stacked on the running total, then the total. */
export function buildWaterfall(b: LandedBreakdown | null | undefined): WaterfallStep[] {
  if (!b) return [];
  const start = b.effective_unit_price ?? b.supplier_unit_price ?? 0;
  const out: WaterfallStep[] = [{ name: "Supplier", base: 0, value: start, total: false }];
  let running = start;
  for (const [key, name] of STEPS) {
    const v = Number(b[key] ?? 0);
    if (v > 0) {
      out.push({ name, base: running, value: v, total: false });
      running += v;
    }
  }
  out.push({ name: "Landed", base: 0, value: b.landed ?? running, total: true });
  return out;
}

export interface CurvePoint {
  bid: number;
  p_win: number;
  expected_profit: number;
}

/** Highest expected-profit point of a curve (for the chart marker when the server value is missing). */
export function bestPoint(curve: CurvePoint[]): CurvePoint | null {
  return curve.reduce<CurvePoint | null>((best, p) => (!best || p.expected_profit > best.expected_profit ? p : best), null);
}

export interface Award {
  award_date: string;
  quantity: number;
  unit_price: number;
  awardee_cage: string | null;
  verified?: boolean;
}

/**
 * The bid slider's curve: the model curve cut to sensible bids (never above DLA's automated price cap, at most 2.5x
 * the suggestion), with the suggested bid as an exact point, interpolated to fine steps so the slider can stop
 * anywhere near it. Returns the points and the index of the suggested bid.
 */
export function explorerCurve(
  curve: CurvePoint[],
  suggested: { bid: number; p_win: number; expected_profit: number } | null,
  cap: number | null = null,
  steps = 160,
): { points: CurvePoint[]; start: number } {
  const sorted = [...curve].sort((a, b) => a.bid - b.bid);
  if (!sorted.length) return { points: [], start: 0 };
  let hi = sorted[sorted.length - 1].bid;
  if (suggested) hi = Math.min(hi, suggested.bid * 2.5);
  if (cap != null && cap > sorted[0].bid) hi = Math.min(hi, cap);
  if (suggested) hi = Math.max(hi, suggested.bid);
  const lo = sorted[0].bid;
  const at = (b: number): CurvePoint => {
    const j = sorted.findIndex((c) => c.bid >= b);
    if (j <= 0) return { ...sorted[Math.max(j, 0)], bid: b };
    const a = sorted[j - 1];
    const c = sorted[j];
    const t = (b - a.bid) / (c.bid - a.bid || 1);
    return { bid: b, p_win: a.p_win + t * (c.p_win - a.p_win), expected_profit: a.expected_profit + t * (c.expected_profit - a.expected_profit) };
  };
  const points: CurvePoint[] = [];
  for (let k = 0; k <= steps; k++) points.push(at(lo + ((hi - lo) * k) / steps));
  let start = Math.floor(points.length / 2);
  if (suggested) {
    const s = { bid: suggested.bid, p_win: suggested.p_win, expected_profit: suggested.expected_profit };
    start = points.findIndex((p) => p.bid >= s.bid);
    if (start < 0) start = points.length;
    points.splice(start, points[start]?.bid === s.bid ? 1 : 0, s);
  }
  return { points, start };
}

/** Scatter points: x = timestamp, y = price, z = quantity (bubble size). */
export function historyPoints(awards: Award[]): { x: number; y: number; z: number; cage: string; date: string; verified: boolean }[] {
  return awards
    .map((a) => ({
      x: new Date(`${a.award_date}T12:00:00`).getTime(),
      y: a.unit_price,
      z: Math.max(a.quantity, 1),
      cage: a.awardee_cage ?? "?",
      date: a.award_date,
      verified: a.verified !== false,
    }))
    .filter((p) => Number.isFinite(p.x) && p.y > 0)
    .sort((a, b) => a.x - b.x);
}

/** Quantile lookup from the prediction's levels/prices arrays. */
export function quantile(levels: number[], prices: number[], level: number): number | null {
  const i = levels.findIndex((l) => Math.abs(l - level) < 1e-9);
  return i >= 0 ? prices[i] : null;
}

/** Round tick values (1/2/2.5/5 x 10^k steps) covering [lo, hi]; the first and last ticks make a clean axis domain. */
export function niceTicks(lo: number, hi: number, count = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  if (!(hi > lo)) {
    const d = Math.abs(hi) * 0.1 || 1;
    lo -= d;
    hi += d;
  }
  const raw = (hi - lo) / Math.max(count - 1, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw * (1 - 1e-9)) ?? 10 * mag;
  const start = Math.floor(lo / step + 1e-9) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * (1 - 1e-9); v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/**
 * A padded time axis with a handful of round ticks (year starts, or month starts for short spans), so points at the
 * very first or last date aren't cut by the axis edge and tick labels never pile up on top of each other.
 */
export function timeAxis(xMin: number, xMax: number, maxTicks = 7): { domain: [number, number]; ticks: number[]; label: (t: number) => string } {
  const DAY = 86_400_000;
  const span = Math.max(xMax - xMin, DAY);
  const pad = Math.max(span * 0.04, 30 * DAY);
  const lo = xMin - pad;
  const hi = xMax + pad * 0.25;
  const loD = new Date(lo);
  const hiD = new Date(hi);
  const ticks: number[] = [];
  if (span >= 2 * 365 * DAY) {
    const years = hiD.getUTCFullYear() - loD.getUTCFullYear();
    const step = [1, 2, 5, 10, 20].find((s) => years / s <= maxTicks - 1) ?? 25;
    for (let y = Math.ceil(loD.getUTCFullYear() / step) * step; y <= hiD.getUTCFullYear(); y += step) {
      const t = Date.UTC(y, 0, 1);
      if (t >= lo && t <= hi) ticks.push(t);
    }
    return { domain: [lo, hi], ticks, label: (t) => String(new Date(t).getUTCFullYear()) };
  }
  const months = (hiD.getUTCFullYear() - loD.getUTCFullYear()) * 12 + hiD.getUTCMonth() - loD.getUTCMonth();
  const step = [1, 2, 3, 6, 12].find((s) => months / s <= maxTicks - 1) ?? 12;
  for (let m = Math.ceil((loD.getUTCFullYear() * 12 + loD.getUTCMonth()) / step) * step; ; m += step) {
    const t = Date.UTC(Math.floor(m / 12), m % 12, 1);
    if (t > hi) break;
    if (t >= lo) ticks.push(t);
  }
  return {
    domain: [lo, hi],
    ticks,
    label: (t) => {
      const d = new Date(t);
      return `${d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} '${String(d.getUTCFullYear()).slice(2)}`;
    },
  };
}
