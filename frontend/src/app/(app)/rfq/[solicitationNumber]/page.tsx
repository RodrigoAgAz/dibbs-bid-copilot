"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Copy, ExternalLink, FileText, RefreshCw } from "lucide-react";
import { Contributions, HistoryChart, PWinChart, SimpleCurve, WaterfallChart } from "@/components/rfq/charts";
import { SupplierPanel } from "@/components/rfq/supplier-panel";
import { ErrorState, FlagBadges, Loading, WriteGuard } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge, Label, Tip } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { api, errorMessage, unwrap, type Schemas } from "@/lib/api/client";
import { DibbsExportButton } from "@/components/dibbs-export";
import { MathsSwitch } from "@/components/maths-switch";
import { useMe, useShowMaths } from "@/lib/hooks";
import { competitors, priceStory, type Award } from "@/lib/insights";
import { explorerCurve } from "@/lib/charts";
import { skipReasons } from "@/lib/opportunities";
import { REFERENCE_LABELS, dueChip, formatDate, formatDateTime, formatNsn, formatSolicitation, isDemoSolicitation, modelLabel, money, num, pct, plural, prettyItem } from "@/lib/format";
import { cn } from "@/lib/utils";

type Sol = Schemas["SolicitationDetail"];
type Line = Schemas["LineDetail"];

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children ?? "—"}</dd>
    </div>
  );
}

function Header({ sol }: { sol: Sol }) {
  const demo = isDemoSolicitation(sol.solicitation_number);
  const due = dueChip(sol.days_left);
  const only = sol.lines.length === 1 ? sol.lines[0] : null;
  return (
    <header className="mb-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                due.tone === "urgent" ? "bg-destructive/10 text-destructive" : due.tone === "soon" ? "bg-warning/12 text-warning" : "bg-muted text-muted-foreground",
              )}
            >
              Due {due.label.toLowerCase()} · {formatDate(sol.return_by_date)}
            </span>
            <Badge variant="outline">{sol.type_label}</Badge>
            {sol.status && sol.status !== "Open" && <Badge variant={sol.status === "Awarded" ? "success" : "outline"}>{sol.status}</Badge>}
            {demo && <Badge variant="warning">Demo solicitation</Badge>}
          </div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight">
            {only ? prettyItem(only.nomenclature, only.nsn) : `Solicitation ${formatSolicitation(sol.solicitation_number)}`}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {formatSolicitation(sol.solicitation_number)}
            {only ? (
              <>
                {" "}· NSN {formatNsn(only.nsn)} · {num(only.quantity)} {only.unit_of_issue}
              </>
            ) : (
              ` · ${sol.lines.length} lines`
            )}
            {" "}· issued {formatDate(sol.issue_date)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MathsSwitch />
          {demo ? (
            <Tip content="Synthetic demo solicitation: it doesn't exist on DIBBS.">
              <span>
                <Button variant="outline" size="sm" disabled>
                  <ExternalLink /> Open on DIBBS
                </Button>
              </span>
            </Tip>
          ) : (
            <>
              {sol.pdf_url && (
                <Button variant="outline" size="sm" asChild>
                  <a href={sol.pdf_url} target="_blank" rel="noreferrer">
                    <FileText /> RFQ PDF
                  </a>
                </Button>
              )}
              <Button variant="outline" size="sm" asChild>
                <a href={sol.dibbs_url} target="_blank" rel="noreferrer">
                  <ExternalLink /> Open on DIBBS
                </a>
              </Button>
            </>
          )}
        </div>
      </div>
      <details className="group mt-4 rounded-xl border bg-card shadow-card" data-testid="rfq-details">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">
          RFQ details: buyer, set-aside, inspection, packaging
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t px-4 py-4 sm:grid-cols-4">
          <Fact label="Buyer">{sol.buyer_name ?? sol.buyer_code}</Fact>
          <Fact label="Buyer email">{sol.buyer_email ? <a className="text-primary hover:underline" href={`mailto:${sol.buyer_email}`}>{sol.buyer_email}</a> : null}</Fact>
          <Fact label="Set-aside">{sol.set_aside}</Fact>
          <Fact label="NAICS">{sol.naics}</Fact>
          <Fact label="Inspection">{sol.inspection_point}</Fact>
          <Fact label="FOB">{sol.fob}</Fact>
          <Fact label="First article">{sol.first_article ? "Required" : "No"}</Fact>
          <Fact label="Flags">
            <FlagBadges flags={{ fast_award: sol.fast_award, aidc: sol.aidc }} />
          </Fact>
          {sol.packaging && (
            <div className="col-span-2 sm:col-span-4">
              <Fact label="Packaging">{sol.packaging}</Fact>
            </div>
          )}
        </dl>
      </details>
    </header>
  );
}

function CopyBid({ value }: { value: number | null | undefined }) {
  const [done, setDone] = useState(false);
  if (value == null) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard?.writeText(value.toFixed(value < 1 ? 4 : 2));
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      data-testid="copy-bid"
    >
      {done ? <Check /> : <Copy />} {done ? "Copied" : "Copy bid"}
    </Button>
  );
}

const EVIDENCE_WORD: Record<string, string> = { part_number: "part number", unit: "pricing unit", lead_time: "lead time", validity: "validity", freight: "freight" };

/** Under the landed cost: which facts of the quote it rests on were assumed or never stated. */
function QuoteEvidenceNote({ evidence }: { evidence: Record<string, string> }) {
  const weak = Object.entries(evidence)
    .filter(([, v]) => v !== "confirmed")
    .map(([k, v]) => `${EVIDENCE_WORD[k] ?? k} ${v === "inferred" ? "assumed" : "not stated"}`);
  if (!weak.length) return <div className="text-[11px] text-success">supplier confirmed every term</div>;
  return (
    <div className="text-[11px] text-warning" data-testid="quote-evidence-note">
      {weak.join(" · ")}
    </div>
  );
}

function ActualBid({ line, sn }: { line: Line; sn: string }) {
  const qc = useQueryClient();
  const [v, setV] = useState(line.recommendation?.actual_bid != null ? String(line.recommendation.actual_bid) : "");
  useEffect(() => setV(line.recommendation?.actual_bid != null ? String(line.recommendation.actual_bid) : ""), [line.recommendation?.actual_bid]);
  const save = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST("/api/rfq/lines/{line_id}/actual-bid", { params: { path: { line_id: line.id } }, body: { actual_bid: v ? Number(v) : null } })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rfq", sn] });
      qc.invalidateQueries({ queryKey: ["history"] });
    },
  });
  return (
    <WriteGuard>
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-1">
        <Label htmlFor={`ab-${line.id}`}>Record what you bid on DIBBS (per unit)</Label>
        <Input id={`ab-${line.id}`} className="w-36" type="number" step="0.0001" min="0" value={v} onChange={(e) => setV(e.target.value)} />
      </div>
      <Button variant="outline" type="submit" disabled={save.isPending}>
        {save.isSuccess ? <Check /> : null} Save
      </Button>
      {save.error ? <span className="text-xs text-destructive">{errorMessage(save.error)}</span> : null}
    </form>
    </WriteGuard>
  );
}

function ActualCost({ line, sn }: { line: Line; sn: string }) {
  const qc = useQueryClient();
  const current = line.recommendation?.actual_cost_per_unit;
  const [v, setV] = useState(current != null ? String(current) : "");
  useEffect(() => setV(current != null ? String(current) : ""), [current]);
  const save = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST("/api/rfq/lines/{line_id}/actual-cost", { params: { path: { line_id: line.id } }, body: { actual_cost_per_unit: v ? Number(v) : null } })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rfq", sn] });
      qc.invalidateQueries({ queryKey: ["history"] });
    },
  });
  return (
    <WriteGuard>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid gap-1">
          <Label htmlFor={`ac-${line.id}`}>What I actually paid (per unit, landed)</Label>
          <Input id={`ac-${line.id}`} className="w-36" type="number" step="0.0001" min="0" value={v} onChange={(e) => setV(e.target.value)} />
        </div>
        <Button size="sm" variant="outline" type="submit" disabled={save.isPending}>
          {save.isSuccess ? <Check /> : null} Save
        </Button>
        {save.error ? <span className="text-xs text-destructive">{errorMessage(save.error)}</span> : null}
      </form>
    </WriteGuard>
  );
}

type CostEstimate = { median: number; q10: number; q90: number; tier: string; n: number; basis: string; ratio?: number | null };
type CompetitorProfile = {
  cage: string;
  name: string | null;
  wins: number;
  nsns: number;
  last_win: string | null;
  is_manufacturer: boolean;
  share: number;
  median_ratio: number | null;
  ratio_sigma: number | null;
  n_ratio: number;
};
type CompetitorsInfo = {
  fsc: string;
  n_awards: number;
  incumbents: CompetitorProfile[];
  fsc_players: CompetitorProfile[];
  reseller_share_nsn: number | null;
  reseller_share_fsc: number;
  p_winnable: number;
  reason: string;
};

/** "−5%" when a competitor typically wins 5% under the inflation-adjusted previous award, "+3%" above it. */
function undercut(ratio: number): string {
  const d = Math.round((ratio - 1) * 100);
  return d === 0 ? "±0%" : d < 0 ? `−${-d}%` : `+${d}%`;
}
type TriageInfo = {
  score: number;
  expected_profit_if_sourced: number;
  p_sourceable: number;
  supplier_price_ceiling: number | null;
  p_quote_in_time: number;
  candidates: number;
  candidates_with_email: number;
  days_left: number | null;
  p_winnable: number;
  winnable_reason: string;
  pursuit_cost: number;
};

/** Where the assumed supplier price comes from: the tenant's own quotes (by tier) or the starting assumption. */
function CostEstimateNote({ est }: { est: CostEstimate }) {
  return (
    <p className="mt-2 text-[11px] text-muted-foreground" data-testid="cost-estimate">
      Assumed supplier price <b className="num">{money(est.median)}</b> (likely {money(est.q10)} to {money(est.q90)}), from {est.basis}.
    </p>
  );
}

/** Is this line worth the sourcing effort? Every factor of the score, so the broker can see why it ranks where it does. */
function TriageBox({ t }: { t: TriageInfo }) {
  const worth = t.score > 0;
  return (
    <div className={cn("rounded-xl border p-4 text-sm shadow-card", worth ? "border-success/30 bg-success/5" : "bg-card")} data-testid="triage">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">{worth ? "Worth pursuing" : "Probably not worth the effort"}</span>
        <span className="num">
          Triage score <b>{money(t.score, { digits: 0 })}</b>
        </span>
      </div>
      <ul className="mt-2 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <li>
          Profit if sourced at the assumed cost: <b className="num">{money(t.expected_profit_if_sourced, { digits: 0 })}</b>
        </li>
        <li>
          Chance a supplier price lands under {t.supplier_price_ceiling != null ? money(t.supplier_price_ceiling) : "the target"}:{" "}
          <b className="num">{pct(t.p_sourceable)}</b>
        </li>
        <li>
          Chance one of {plural(t.candidates, "candidate")} ({t.candidates_with_email} with an email) answers in time: <b className="num">{pct(t.p_quote_in_time)}</b>
        </li>
        <li>
          Resellers&apos; share of past wins: <b className="num">{pct(t.p_winnable)}</b> <span className="text-muted-foreground">({t.winnable_reason})</span>
        </li>
        <li>
          Effort charged: <b className="num">{money(t.pursuit_cost, { digits: 0 })}</b>
        </li>
      </ul>
    </div>
  );
}

type EvaluationInfo = {
  mode: string;
  price_only: boolean;
  manual_reasons: string[];
  cap_bid: number | null;
  cap_ratio: number | null;
  cap_reference: number | null;
  cap_n: number;
  cap_source: string | null;
  cap_binding: boolean;
  required_days: number | null;
  quote_lead_days: number | null;
  handling_days: number;
  delivery_feasible: boolean | null;
  return_by: string | null;
  effective_deadline: string | null;
  effective_days_left: number | null;
  exceptions: string[];
  factors: { label: string; amount: number }[];
  notes: string[];
};

const MODE_LABEL: Record<string, string> = {
  automated: "Automated evaluation: price alone among qualified quotes",
  fast_automated: "Fast auto evaluation: price alone, may award before the return date",
  aidc: "Automated IDC: price alone, a one-year contract",
  manual: "Manual evaluation by a buyer",
};

/** How DLA evaluates this buy (Master Solicitation, Part I) and what that did to the bid. */
function EvaluationBox({ ev }: { ev: EvaluationInfo }) {
  return (
    <details className="rounded-xl border bg-card p-4 text-sm shadow-card" data-testid="evaluation" open={ev.cap_binding || ev.exceptions.length > 0}>
      <summary className="cursor-pointer font-semibold">
        How DLA evaluates this: {MODE_LABEL[ev.mode] ?? ev.mode}
        {ev.cap_binding ? <span className="ml-2 rounded border border-warning/50 px-1.5 py-0.5 text-[11px] text-warning">bid capped</span> : null}
        {ev.exceptions.length > 0 ? <span className="ml-2 rounded border border-destructive/50 px-1.5 py-0.5 text-[11px] text-destructive">{plural(ev.exceptions.length, "warning")}</span> : null}
      </summary>
      <ul className="mt-1.5 space-y-1">
        {ev.manual_reasons.map((m) => (
          <li key={m}>{m.charAt(0).toUpperCase() + m.slice(1)}.</li>
        ))}
        {ev.cap_bid != null ? (
          <li>
            {ev.cap_binding ? "The bid is capped at " : "Price band: bids up to "}
            <b className="num">{money(ev.cap_bid)}</b>
            {ev.cap_source ? <span className="text-muted-foreground"> ({ev.cap_source})</span> : null}.
          </li>
        ) : ev.price_only ? (
          <li className="text-muted-foreground">No automated price band yet for this supply class (too few awards on file); the model&apos;s range alone bounds the bid.</li>
        ) : null}
        {ev.required_days != null ? (
          <li>
            Required delivery {ev.required_days} days after order
            {ev.quote_lead_days != null ? (
              <>
                ; the quote&apos;s lead time is {ev.quote_lead_days} d + {ev.handling_days} d handling:{" "}
                <b className={ev.delivery_feasible ? "text-success" : "text-warning"}>{ev.delivery_feasible ? "fits" : "does not fit"}</b>
              </>
            ) : (
              <span className="text-muted-foreground">; a supplier quote must fit it with {ev.handling_days} d handling</span>
            )}
            .
          </li>
        ) : null}
        {ev.effective_deadline && ev.return_by && ev.effective_deadline !== ev.return_by ? (
          <li className="text-warning">Sourcing deadline {formatDate(ev.effective_deadline)}, before the return-by date {formatDate(ev.return_by)}.</li>
        ) : null}
        {ev.exceptions.map((x) => (
          <li key={x} className="text-destructive">
            {x.charAt(0).toUpperCase() + x.slice(1)}.
          </li>
        ))}
        {ev.notes.map((n) => (
          <li key={n} className="text-muted-foreground">
            {n.charAt(0).toUpperCase() + n.slice(1)}.
          </li>
        ))}
        {ev.factors.length > 0 ? (
          <li className="text-muted-foreground">
            Evaluation factors DLA adds to a quote&apos;s price: {ev.factors.map((f) => `${f.label} (+${money(f.amount, { digits: 0 })})`).join("; ")}.
          </li>
        ) : null}
      </ul>
    </details>
  );
}

type SensitivityInfo = {
  fragile: boolean;
  scenarios: { name: string; recommended_bid: number | null; p_win: number | null; expected_profit: number | null; no_bid: boolean; bid_change_pct: number | null; flips: boolean }[];
};

/** Which plausible change would flip the decision: the same engine re-run on three scenarios. */
function SensitivityBox({ s, base }: { s: SensitivityInfo; base: number | null | undefined }) {
  return (
    <details className={cn("rounded-xl border p-4 text-sm shadow-card", s.fragile ? "border-warning/40 bg-warning/5" : "bg-card")} data-testid="sensitivity" open={s.fragile}>
      <summary className="cursor-pointer font-semibold">
        {s.fragile ? "Fragile: a plausible change flips this decision" : "Robust to plausible changes"}
      </summary>
      <table className="mt-2 w-full text-xs">
        <thead className="text-muted-foreground">
          <tr>
            <th className="text-left font-medium">If…</th>
            <th className="text-right font-medium">Bid</th>
            <th className="text-right font-medium">P(win)</th>
            <th className="text-right font-medium">Expected profit</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>as recommended</td>
            <td className="num text-right">{money(base)}</td>
            <td />
            <td />
          </tr>
          {s.scenarios.map((sc) => (
            <tr key={sc.name} className={cn(sc.flips && "text-warning")}>
              <td>{sc.name}</td>
              <td className="num text-right">
                {sc.no_bid ? "no bid" : money(sc.recommended_bid)}
                {sc.bid_change_pct != null && !sc.no_bid ? <span className="ml-1 text-muted-foreground">({sc.bid_change_pct >= 0 ? "+" : "−"}{Math.abs(Math.round(sc.bid_change_pct * 100))}%)</span> : null}
              </td>
              <td className="num text-right">{sc.no_bid ? "—" : pct(sc.p_win)}</td>
              <td className="num text-right">{sc.no_bid ? "—" : money(sc.expected_profit, { digits: 0 })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const SNAPSHOT_KIND: Record<string, string> = { recommendation: "Recommended", actual_bid: "You bid", actual_cost: "You paid" };

/** Append-only record of what the tool showed and what the broker recorded, oldest first. */
function DecisionHistory({ lineId }: { lineId: number }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["snapshots", lineId],
    queryFn: async () => unwrap(await api.GET("/api/rfq/lines/{line_id}/snapshots", { params: { path: { line_id: lineId } } })),
    enabled: open,
  });
  return (
    <details className="rounded-xl border bg-card p-4 text-sm shadow-card" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="decision-history">
      <summary className="cursor-pointer font-semibold">Decision history</summary>
      {q.isLoading ? (
        <p className="mt-1 text-muted-foreground">Loading…</p>
      ) : !q.data?.length ? (
        <p className="mt-1 text-muted-foreground">No snapshots yet.</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {q.data.map((s) => {
            const p = s.payload as Record<string, unknown>;
            return (
              <li key={s.id} className="flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="w-32 shrink-0 text-muted-foreground">{formatDateTime(s.created_at)}</span>
                <span className="font-medium">{SNAPSHOT_KIND[s.kind] ?? s.kind}</span>
                {s.kind === "recommendation" ? (
                  <span>
                    {p.no_bid ? "no bid" : `bid ${money(p.recommended_bid as number | null)} · P(win) ${pct(p.p_win as number | null)}`}
                    {" · landed "}
                    {money(p.landed_cost_per_unit as number | null)}
                    {p.provisional ? " (assumed)" : " (quoted)"}
                  </span>
                ) : s.kind === "actual_bid" ? (
                  <span>{money(p.actual_bid as number | null)}</span>
                ) : (
                  <span>{money(p.actual_cost_per_unit as number | null)}</span>
                )}
                {s.engine_version && <span className="text-muted-foreground">engine v{s.engine_version}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}

/** Parsed supplier quotes that wait for the broker's approval before they count as a cost. */
function pendingReview(line: Line): number {
  return line.candidates
    .flatMap((c) => c.quote_requests)
    .flatMap((q) => q.quotes ?? [])
    .filter((q) => q.needs_review && !q.reviewed_at && !q.declined && q.unit_price != null).length;
}

/** A ring showing the chance of winning at the suggested bid. */
function ChanceRing({ value, muted }: { value: number | null | undefined; muted?: boolean }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 84 84" className="h-24 w-24 -rotate-90">
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="hsl(243 75% 59%)" />
            <stop offset="1" stopColor="hsl(268 80% 60%)" />
          </linearGradient>
        </defs>
        <circle cx="42" cy="42" r={r} fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
        {value != null && (
          <circle cx="42" cy="42" r={r} fill="none" stroke={muted ? "hsl(var(--muted-foreground) / 0.4)" : "url(#ring)"} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} />
        )}
      </svg>
      <span className="num absolute inset-0 flex items-center justify-center text-xl font-semibold">{value == null ? "—" : pct(value)}</span>
    </div>
  );
}

function inTen(p: number | null | undefined) {
  if (p == null) return "";
  const n = Math.round(p * 10);
  return n >= 10 ? "Almost certain to win at this price" : n <= 0 ? "Unlikely to win at this price" : `Wins about ${n} times in 10 at this price`;
}

/** The decision, in plain words: what to bid, the chance of winning, and what you make. */
function DecisionCard({ line, sn }: { line: Line; sn: string }) {
  const qc = useQueryClient();
  const r = line.recommendation;
  const refresh = useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/rfq/lines/{line_id}/refresh", { params: { path: { line_id: line.id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rfq", sn] }),
  });
  const [maths] = useShowMaths();
  if (!r) return null;
  const ex = (r.explanation ?? {}) as Record<string, unknown>;
  const review = pendingReview(line);
  const range = Array.isArray(ex.price_range) ? (ex.price_range as number[]) : null;
  const quoteFirst = Boolean(ex.needs_quote || ex.no_reference);
  const assumed = ex.expected_profit_basis === "assumed_cost";
  const target = typeof ex.max_landed_cost === "number" ? (ex.max_landed_cost as number) : null;
  const verdict = r.no_bid
    ? { label: "Skip this one", cls: "bg-destructive/10 text-destructive" }
    : quoteFirst
      ? { label: "Get a quote first", cls: "bg-warning/12 text-warning" }
      : { label: "Worth bidding", cls: "bg-success/10 text-success" };
  return (
    <Card data-testid="recommendation" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", verdict.cls)} data-testid={r.no_bid ? "no-bid" : undefined}>
            {verdict.label}
          </span>
          {typeof ex.confidence === "string" && ex.confidence !== "none" ? (
            <span className="text-xs text-muted-foreground" data-testid="confidence">
              {ex.confidence === "high" ? "Well-known price" : ex.confidence === "medium" ? "Some price history" : "Thin price history"}
              {typeof ex.n_prior_awards === "number" ? ` · ${plural(ex.n_prior_awards, "past award")}` : ""}
            </span>
          ) : null}
        </div>
        <WriteGuard className="w-auto">
          <Button size="xs" variant="ghost" onClick={() => refresh.mutate()} disabled={refresh.isPending} aria-label="Recompute">
            <RefreshCw className={cn(refresh.isPending && "animate-spin")} /> Recompute
          </Button>
        </WriteGuard>
      </div>

      {r.no_bid ? (
        <div className="p-5 md:p-6">
          <div className="text-[28px] font-semibold leading-tight tracking-tight">We&apos;d skip this one</div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {skipReasons(r.no_bid_reason).map((x) => (
              <li key={x} className="flex gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-destructive" aria-hidden />
                {x}
              </li>
            ))}
          </ul>
          {line.prediction?.median != null && (
            <p className="mt-3 text-sm text-muted-foreground">
              For reference, we expect this line to award at about <b className="num text-foreground">{money(line.prediction.median)}</b> per{" "}
              {line.unit_of_issue ?? "unit"}.
            </p>
          )}
        </div>
      ) : (
      <div className="grid gap-6 p-5 md:grid-cols-[1.2fr_1fr_1.2fr] md:gap-8 md:p-6">
        <div>
          <div className="text-sm text-muted-foreground">{maths ? "Recommended bid" : "Suggested bid"}</div>
          <div
            className={cn("num mt-1 text-[40px] font-semibold leading-none tracking-tight", (r.no_bid || quoteFirst) && "text-muted-foreground")}
            data-testid="recommended-bid"
          >
            {r.recommended_bid != null ? money(r.recommended_bid) : "—"}
          </div>
          <div className="mt-1.5 text-sm text-muted-foreground">per {line.unit_of_issue ?? "unit"}</div>
          {!r.no_bid && <div className="mt-4"><CopyBid value={r.recommended_bid} /></div>}
        </div>

        <div className="flex items-center gap-4">
          <ChanceRing value={quoteFirst ? null : r.p_win_at_recommended} muted={quoteFirst} />
          <div>
            <div className="text-sm text-muted-foreground">{maths ? "P(win) at this bid" : "Chance to win at this bid"}</div>
            <div className="mt-1 text-sm font-medium">{quoteFirst ? "Appears once a supplier quotes" : inTen(r.p_win_at_recommended)}</div>
          </div>
        </div>

        <div>
          <div className="text-sm text-muted-foreground">{assumed ? "Expected profit (estimate)" : "Expected profit"}</div>
          <div
            className={cn(
              "num mt-1 text-[28px] font-semibold leading-none tracking-tight",
              quoteFirst || r.expected_profit == null ? "text-muted-foreground" : assumed ? "text-foreground" : "text-success",
            )}
            data-testid="expected-profit"
          >
            {quoteFirst || r.expected_profit == null ? "—" : `${assumed ? "~" : ""}${money(r.expected_profit, { digits: 0 })}`}
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            {quoteFirst ? (
              <>appears once a supplier quotes</>
            ) : (
              <>
                {r.p_win_at_recommended ? (
                  <>
                    About <b className="num text-foreground">{money((r.expected_profit ?? 0) / r.p_win_at_recommended, { digits: 0 })}</b> if you win,
                    times your {pct(r.p_win_at_recommended)} chance.{" "}
                  </>
                ) : null}
                {r.provisional ? (
                  <>Your cost is assumed until a supplier quotes.</>
                ) : (
                  <>
                    Your cost: <b className="num text-foreground">{money(r.landed_cost_per_unit)}</b> per unit, from a supplier quote.
                  </>
                )}
              </>
            )}
          </div>
          {!r.provisional && ex.quote_evidence && typeof ex.quote_evidence === "object" ? (
            <QuoteEvidenceNote evidence={ex.quote_evidence as Record<string, string>} />
          ) : null}
        </div>
      </div>
      )}

      <div className="space-y-3 px-5 pb-5 md:px-6">
        {review > 0 && (
          <p className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm" data-testid="review-pending">
            {review === 1 ? "A supplier quote is" : `${review} supplier quotes are`} waiting for you to check them in the Suppliers tab.
            Approve {review === 1 ? "it" : "them"} to price this line against the real cost.
          </p>
        )}
        {ex.no_reference ? (
          <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm" data-testid="no-reference">
            <div className="font-semibold">No price to go on</div>
            DLA has no usable award history for this part or anything like it, so there is no winning price to predict.{" "}
            {typeof ex.cost_plus_bid === "number" ? (
              <>
                At your minimum margin over the quoted cost, bid at least <b className="num">{money(ex.cost_plus_bid as number)}</b>.
              </>
            ) : (
              "Get a supplier quote: the line is then priced at your minimum margin over cost."
            )}
          </div>
        ) : ex.needs_quote ? (
          <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm" data-testid="quote-first">
            <div className="font-semibold">Get a supplier quote first</div>
            {range
              ? `DLA has never bought this exact part. Similar parts suggest the winning price is roughly ${money(range[0])} to ${money(range[1])}.`
              : "DLA has never bought this exact part, and similar parts don't narrow the price down."}{" "}
            A bid from that would be a guess. Request quotes in the Suppliers tab and the suggestion appears once one is in.
          </div>
        ) : r.provisional && !r.no_bid && target != null ? (
          <div className="rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground" data-testid="target-cost">
            <b>How this bid was set:</b> no supplier has quoted yet, so your cost is a guess. We price where you are likely to win (at least
            50%) rather than where the guessed profit is highest. Get a supplier price under <b className="num">{money(target)}</b> per unit,
            delivered, and you keep your minimum margin. Once a quote is in, the bid is tuned to your real cost.
            {maths && ex.cost_estimate && typeof ex.cost_estimate === "object" ? <CostEstimateNote est={ex.cost_estimate as CostEstimate} /> : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4">
          <div className="flex flex-wrap items-end gap-3">
            <ActualBid line={line} sn={sn} />
            {(line.outcome as { won?: boolean } | null)?.won && <ActualCost line={line} sn={sn} />}
          </div>
          {!r.no_bid && <DibbsExportButton lineIds={[line.id]} />}
        </div>
        <p className="text-xs text-muted-foreground">We never submit bids. You check the suggestion and submit your quote on DIBBS yourself.</p>
      </div>
    </Card>
  );
}

/** Drag a bid along the chance-to-win curve and see what it does to the odds and the profit. */
function BidExplorer({
  curve,
  suggested,
  cap,
  provisional,
  unit,
}: {
  curve: { bid: number; p_win: number; expected_profit: number }[];
  suggested: { bid: number; p_win: number; expected_profit: number } | null;
  cap: number | null;
  provisional: boolean;
  unit: string;
}) {
  const { points, start } = useMemo(() => explorerCurve(curve, suggested, cap), [curve, suggested, cap]);
  const [i, setI] = useState(start);
  useEffect(() => setI(start), [start]);
  if (!points.length) return null;
  const pt = points[Math.min(i, points.length - 1)];
  const atSuggested = suggested != null && Math.abs(pt.bid - suggested.bid) < 1e-9;
  return (
    <Card data-testid="bid-explorer">
      <CardHeader>
        <CardTitle>Try a different price</CardTitle>
        <CardDescription>Bid higher and you make more per unit, but win less often.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="text-xs text-muted-foreground">If you bid</div>
            <div className="num text-lg font-semibold">{money(pt.bid)}</div>
            <div className="text-xs text-muted-foreground">{atSuggested ? "our suggestion" : `per ${unit}`}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Chance to win</div>
            <div className="num text-lg font-semibold text-primary">{pct(pt.p_win)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">{provisional ? "Expected profit (est.)" : "Expected profit"}</div>
            <div
              className={cn(
                "num text-lg font-semibold",
                pt.expected_profit > 0 ? (provisional ? "text-foreground" : "text-success") : "text-destructive",
              )}
            >
              {provisional ? "~" : ""}
              {money(pt.expected_profit, { digits: 0 })}
            </div>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={points.length - 1}
          value={Math.min(i, points.length - 1)}
          onChange={(e) => setI(Number(e.target.value))}
          className="w-full accent-[hsl(var(--primary))]"
          aria-label="Try a bid"
        />
        <SimpleCurve curve={points} recommended={suggested?.bid ?? null} picked={pt.bid} />
        {(provisional || cap != null) && (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {provisional && (
              <li>
                Your cost is assumed until a supplier quotes, so higher prices can look more profitable than they are. That&apos;s why the
                suggestion stays where you&apos;re likely to win.
              </li>
            )}
            {cap != null && <li>DLA won&apos;t consider bids above {money(cap)} for this line (its automated price band), so the slider stops there.</li>}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Everything the "Show the maths" switch reveals for a line. */
function MathsPanels({ line, guessOnly, profiles }: { line: Line; guessOnly: boolean; profiles: Map<string, CompetitorProfile> }) {
  const r = line.recommendation;
  const ex = (r?.explanation ?? {}) as Record<string, unknown> & {
    curve?: { bid: number; p_win: number; expected_profit: number }[];
    competitors?: CompetitorsInfo | null;
    contestability?: { p_winnable: number; reason: string } | null;
    competitor_p_win?: number | null;
  };
  const p = line.prediction;
  const basis = (r?.landed_breakdown as { basis?: string } | null)?.basis ?? "";
  return (
    <div className="space-y-4" data-testid="maths-panels">
      <Card>
        <CardHeader>
          <CardTitle>P(win) vs bid</CardTitle>
          <CardDescription>
            Chance the winning price is above your bid, and the expected profit at each bid
            {p && !guessOnly ? ` (predicted median ${money(p.median)}, ${modelLabel(p.model)})` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-2">
          {guessOnly ? (
            <div className="flex h-40 items-center justify-center px-6 text-center text-sm text-muted-foreground" data-testid="pwin-hidden">
              Appears once a supplier quote is in: without award history or a real cost, this curve would be drawn from a guess.
            </div>
          ) : (
            <PWinChart curve={ex.curve ?? []} landed={r?.landed_cost_per_unit ?? null} recommended={r?.recommended_bid ?? null} conservative={r?.conservative_bid ?? null} aggressive={r?.aggressive_bid ?? null} />
          )}
          {r && (
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {r.conservative_bid != null && (
                <span className="rounded-full border px-2.5 py-1">
                  Conservative <b className="num">{money(r.conservative_bid)}</b>
                  {ex.conservative_p_win != null && <span className="text-muted-foreground"> · {pct(ex.conservative_p_win as number)}</span>}
                </span>
              )}
              {r.aggressive_bid != null && (
                <span className="rounded-full border px-2.5 py-1">
                  Aggressive <b className="num">{money(r.aggressive_bid)}</b>
                  {ex.aggressive_p_win != null && <span className="text-muted-foreground"> · {pct(ex.aggressive_p_win as number)}</span>}
                </span>
              )}
              <FlagBadges
                empty={null}
                flags={{ provisional: r.provisional, low_data: Boolean(ex.low_data), cold_start: Boolean(ex.cold_start), approved_source_only: line.approved_source_only, needs_quote: Boolean(ex.needs_quote) }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {r && ex.triage && typeof ex.triage === "object" ? <TriageBox t={ex.triage as TriageInfo} /> : null}
      {r && ex.evaluation && typeof ex.evaluation === "object" ? <EvaluationBox ev={ex.evaluation as EvaluationInfo} /> : null}
      {r && ex.sensitivity && typeof ex.sensitivity === "object" && !r.no_bid ? <SensitivityBox s={ex.sensitivity as SensitivityInfo} base={r.recommended_bid} /> : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Why this price</CardTitle>
            <CardDescription>
              What moves the predicted median away from the reference price
              {p?.reference_price ? ` (${REFERENCE_LABELS[p.reference_type ?? ""] ?? p.reference_type} ${money(p.reference_price)})` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Contributions items={(p?.contributions ?? []) as { feature: string; value: unknown; effect_pct: number }[]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Landed cost per unit</CardTitle>
            <CardDescription>{basis ? basis.charAt(0).toUpperCase() + basis.slice(1) : ""}</CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            {guessOnly && r?.provisional ? (
              <div className="flex h-40 items-center justify-center px-6 text-center text-sm text-muted-foreground">Appears once a supplier quote is in.</div>
            ) : (
              <WaterfallChart breakdown={r?.landed_breakdown as Record<string, number> | null} />
            )}
            {(r?.landed_breakdown as { moq_note?: string } | null)?.moq_note && <p className="text-xs text-warning">{(r?.landed_breakdown as { moq_note?: string }).moq_note}</p>}
          </CardContent>
        </Card>
      </div>

      {ex.competitors ? (
        <Card data-testid="competitors">
          <CardHeader>
            <CardTitle>Competition</CardTitle>
            {ex.contestability ? (
              <CardDescription data-testid="contestability">
                Resellers like you won {pct(ex.contestability.p_winnable)} of past awards here (manufacturers won the rest). This is separate from
                the chance to win at your bid. {ex.contestability.reason.charAt(0).toUpperCase() + ex.contestability.reason.slice(1)}.
              </CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {competitors(line.history as Award[])
              .map((c) => profiles.get(c.cage))
              .filter((x): x is CompetitorProfile => Boolean(x && x.median_ratio != null))
              .slice(0, 5)
              .map((c) => (
                <div key={c.cage} className="flex justify-between gap-3">
                  <span className="truncate">{c.name ?? c.cage}</span>
                  <Tip content={`Typically wins at ${pct(c.median_ratio!)} of the inflation-adjusted previous award (${plural(c.n_ratio, "award")} in this supply class)`}>
                    <span className="num text-muted-foreground">{undercut(c.median_ratio!)} vs last price</span>
                  </Tip>
                </div>
              ))}
            {ex.competitors.fsc_players.length > 0 && (
              <p className="text-muted-foreground">
                Also active in FSC {ex.competitors.fsc}:{" "}
                {ex.competitors.fsc_players
                  .slice(0, 5)
                  .map((p) => `${p.name ?? p.cage} (${plural(p.wins, "win")}${p.median_ratio != null ? `, ${undercut(p.median_ratio)}` : ""})`)
                  .join(", ")}
                .
              </p>
            )}
            {typeof ex.competitor_p_win === "number" && r?.p_win_at_recommended != null ? (
              <p className="text-muted-foreground">
                Competitor view of the recommended bid: {pct(ex.competitor_p_win)} chance nobody known comes in under it (model: {pct(r.p_win_at_recommended)}). Winning prices only, so this view runs low; the model&apos;s figure is the calibrated one.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {(p?.similar_items ?? []).length > 0 && (
        <Card data-testid="similar-items">
          <CardHeader>
            <CardTitle>Similar parts DLA bought</CardTitle>
            <CardDescription>
              Same manufacturer part-number family. Prices adjusted for inflation and to this quantity
              {p?.cold_start ? "; with no history for this NSN, they are the best evidence of its price" : ""}.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 pt-3">
            <Table>
              <THead>
                <tr>
                  <TH className="pl-5">Part</TH>
                  <TH>Why similar</TH>
                  <TH>Last award</TH>
                  <TH className="text-right">Qty</TH>
                  <TH className="text-right">Unit price</TH>
                  <TH className="pr-5 text-right">At this qty</TH>
                </tr>
              </THead>
              <TBody>
                {(p?.similar_items ?? []).map((raw) => {
                  const it = raw as { nsn: string; nomenclature?: string | null; reason: string; award_date: string; quantity: number; unit_price: number; adjusted_price: number };
                  return (
                    <TR key={it.nsn}>
                      <TD className="max-w-[240px] truncate pl-5" title={it.nomenclature ?? ""}>
                        {prettyItem(it.nomenclature)}
                        <div className="text-xs text-muted-foreground">{formatNsn(it.nsn)}</div>
                      </TD>
                      <TD className="text-xs">{it.reason}</TD>
                      <TD>{formatDate(it.award_date)}</TD>
                      <TD className="num text-right">{num(it.quantity)}</TD>
                      <TD className="num text-right">{money(it.unit_price)}</TD>
                      <TD className="num pr-5 text-right font-medium">{money(it.adjusted_price)}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Most similar past awards</CardTitle>
          <CardDescription>Closest in quantity, most recent first</CardDescription>
        </CardHeader>
        <CardContent className="p-0 pt-3">
          <Table>
            <THead>
              <tr>
                <TH className="pl-5">Date</TH>
                <TH className="text-right">Qty</TH>
                <TH className="text-right">Unit price</TH>
                <TH className="pr-5">Awardee</TH>
              </tr>
            </THead>
            <TBody>
              {(p?.similar_awards ?? []).map((a, i) => {
                const aw = a as { award_date: string; quantity: number; unit_price: number; awardee_cage: string | null };
                return (
                  <TR key={i}>
                    <TD className="pl-5">{formatDate(aw.award_date)}</TD>
                    <TD className="num text-right">{num(aw.quantity)}</TD>
                    <TD className="num text-right">{money(aw.unit_price)}</TD>
                    <TD className="pr-5 font-mono text-xs">{aw.awardee_cage ?? "—"}</TD>
                  </TR>
                );
              })}
              {!(p?.similar_awards ?? []).length && (
                <TR>
                  <TD colSpan={4} className="text-center text-sm text-muted-foreground">
                    No past awards.
                  </TD>
                </TR>
              )}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <DecisionHistory lineId={line.id} />
    </div>
  );
}

type TabKey = "history" | "suppliers" | "maths";

function LineSection({ line, sol, voiceEnabled, demo, multi }: { line: Line; sol: Sol; voiceEnabled: boolean; demo: boolean; multi: boolean }) {
  const [maths] = useShowMaths();
  const [tab, setTab] = useState<TabKey>("history");
  useEffect(() => setTab((t) => (maths ? "maths" : t === "maths" ? "history" : t)), [maths]);
  const r = line.recommendation;
  const ex = (r?.explanation ?? {}) as {
    curve?: { bid: number; p_win: number; expected_profit: number }[];
    needs_quote?: boolean;
    no_reference?: boolean;
    competitors?: CompetitorsInfo | null;
  };
  const profiles = new Map<string, CompetitorProfile>();
  for (const c of [...(ex.competitors?.incumbents ?? []), ...(ex.competitors?.fsc_players ?? [])]) profiles.set(c.cage, c);
  const p = line.prediction;
  // Without a quote or any price history the curve would be drawn from a guess.
  const guessOnly = Boolean(ex.needs_quote || ex.no_reference || !p);
  const history = line.history as Award[];
  const unverified = history.filter((a) => a.verified === false).length;
  const story = priceStory(history, line.quantity);
  const winners = competitors(history);
  const nSuppliers = line.candidates.length;
  const tabs: { key: TabKey; label: string }[] = [
    { key: "history", label: "Price history" },
    { key: "suppliers", label: `Suppliers${nSuppliers ? ` (${nSuppliers})` : ""}` },
    ...(maths ? [{ key: "maths" as TabKey, label: "The maths" }] : []),
  ];
  return (
    <section className="scroll-mt-16 space-y-6" data-testid="line-section" id={`line-${line.line_no}`}>
      {multi && (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t pt-8">
          <h2 className="text-xl font-semibold tracking-tight">
            Line {line.line_no}: {prettyItem(line.nomenclature, line.nsn)}
          </h2>
          <span className="text-sm text-muted-foreground">
            NSN {formatNsn(line.nsn)} · {num(line.quantity)} {line.unit_of_issue}
          </span>
        </div>
      )}
      {line.outcome && (
        <div className={cn("rounded-xl px-4 py-3 text-sm font-medium", (line.outcome as { won?: boolean }).won ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
          {(line.outcome as { won?: boolean }).won ? "You won this line" : "Awarded to " + String((line.outcome as { awardee_cage?: string }).awardee_cage)} at{" "}
          {money((line.outcome as { winning_price?: number }).winning_price)} per unit.
        </div>
      )}

      <DecisionCard line={line} sn={sol.solicitation_number} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        {!guessOnly && !r?.no_bid && (ex.curve ?? []).length > 1 ? (
          <BidExplorer
            curve={ex.curve!}
            suggested={
              r?.recommended_bid != null && r.p_win_at_recommended != null
                ? { bid: r.recommended_bid, p_win: r.p_win_at_recommended, expected_profit: r.expected_profit ?? 0 }
                : null
            }
            cap={(ex as { evaluation?: { cap_bid?: number | null } }).evaluation?.cap_bid ?? null}
            provisional={Boolean(r?.provisional)}
            unit={line.unit_of_issue ?? "unit"}
          />
        ) : r?.no_bid ? (
          <Card>
            <CardHeader>
              <CardTitle>Try a different price</CardTitle>
              <CardDescription>Not shown for lines we&apos;d skip: the reasons above apply at any price.</CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Try a different price</CardTitle>
              <CardDescription>Appears once there is a price to work from: award history or a supplier quote.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex h-32 items-center justify-center rounded-xl bg-muted/50 text-sm text-muted-foreground">No price curve yet</div>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>What DLA paid before</CardTitle>
            <CardDescription>The award history, in plain English</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3 text-sm" data-testid="price-story">
              {story.map((st) => (
                <li key={st} className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                  <span>{st}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div>
        <div className="mb-4 flex items-center gap-1 border-b" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              data-testid={`line-tab-${t.key}`}
              className={cn(
                "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "history" && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 2xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <Card>
              <CardHeader>
                <CardTitle>{maths ? "Procurement history" : "Every past award"}</CardTitle>
                <CardDescription>
                  {history.length
                    ? `${plural(history.length, "past award")} for this part${unverified ? ` (${num(unverified)} unverified)` : ""}${p && !guessOnly ? " · shaded box = where we expect this one to land" : ""}`
                    : "No past awards on file for this part"}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2">
                <HistoryChart awards={history} levels={guessOnly ? undefined : p?.levels} prices={guessOnly ? undefined : p?.prices} quantity={line.quantity} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Who wins this part</CardTitle>
                <CardDescription>Past winners, most wins first. These are the companies to ask for a quote.</CardDescription>
              </CardHeader>
              <CardContent className="p-0 pt-3">
                <Table>
                  <THead>
                    <tr>
                      <TH className="pl-5">Company</TH>
                      <TH className="text-right">Wins</TH>
                      <TH className="text-right">Last price</TH>
                      <TH className="pr-5">Last win</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {winners.map((c) => {
                      const pr = profiles.get(c.cage);
                      return (
                        <TR key={c.cage}>
                          <TD className="max-w-[200px] truncate pl-5" title={c.name ?? ""}>
                            {c.name ?? <span className="text-muted-foreground">Unknown</span>}
                            <div className="text-xs text-muted-foreground">
                              {c.cage === "unknown" ? "—" : `CAGE ${c.cage}`}
                              {pr ? (pr.is_manufacturer ? " · manufacturer" : " · reseller") : null}
                            </div>
                          </TD>
                          <TD className="num text-right">{c.wins}</TD>
                          <TD className="num text-right">{c.lastPrice == null ? <span className="text-muted-foreground">unverified</span> : money(c.lastPrice)}</TD>
                          <TD className="pr-5">{formatDate(c.lastDate)}</TD>
                        </TR>
                      );
                    })}
                    {!line.history.length && (
                      <TR>
                        <TD colSpan={4} className="text-center text-sm text-muted-foreground">
                          No past awards for this part.
                        </TD>
                      </TR>
                    )}
                  </TBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {tab === "suppliers" && (
          <Card>
            <CardHeader>
              <CardTitle>Suppliers &amp; quotes</CardTitle>
              <CardDescription>
                Who can supply this part: DLA&apos;s approved sources first, then past winners, then your saved suppliers.
                {line.approved_source_only ? " Approved sources only: a quote must be for an approved part number." : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {line.approved_sources.length > 0 && (
                <div className="mb-3 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  Approved sources:{" "}
                  {line.approved_sources.map((s) => `${s.company_name ?? s.cage_code} (${s.cage_code}) P/N ${s.part_number}`).join(" · ")}
                </div>
              )}
              <SupplierPanel lineId={line.id} sn={sol.solicitation_number} candidates={line.candidates} voiceEnabled={voiceEnabled} demo={demo} />
            </CardContent>
          </Card>
        )}

        {tab === "maths" && <MathsPanels line={line} guessOnly={guessOnly} profiles={profiles} />}
      </div>
    </section>
  );
}

function LinesSummary({ sol }: { sol: Sol }) {
  if (sol.lines.length < 2) return null;
  return (
    <Card className="mb-8" data-testid="lines-summary">
      <CardHeader>
        <CardTitle>{sol.lines.length} parts on this solicitation</CardTitle>
        <CardDescription>Each part is priced and quoted separately. Jump to one below.</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0 pt-3">
        <Table>
          <THead>
            <tr>
              <TH className="pl-5">Line</TH>
              <TH>Item</TH>
              <TH className="text-right">Quantity</TH>
              <TH className="text-right">Suggested bid</TH>
              <TH className="text-right">Chance to win</TH>
              <TH className="pr-5">Verdict</TH>
            </tr>
          </THead>
          <TBody>
            {sol.lines.map((l) => {
              const r = l.recommendation;
              const ex = (r?.explanation ?? {}) as { needs_quote?: boolean; no_reference?: boolean };
              const status = !r ? "Not priced" : r.no_bid ? "Skip" : ex.no_reference || ex.needs_quote ? "Quote first" : "Bid";
              return (
                <TR key={l.id}>
                  <TD className="pl-5">
                    <a className="font-medium text-primary hover:underline" href={`#line-${l.line_no}`}>
                      Line {l.line_no}
                    </a>
                  </TD>
                  <TD className="max-w-[260px] truncate" title={l.nomenclature ?? ""}>
                    {prettyItem(l.nomenclature, l.nsn)}
                    <div className="text-xs text-muted-foreground">{formatNsn(l.nsn)}</div>
                  </TD>
                  <TD className="num text-right">
                    {num(l.quantity)} {l.unit_of_issue}
                  </TD>
                  <TD className="num text-right font-medium">{money(r?.recommended_bid)}</TD>
                  <TD className="num text-right">{pct(r?.p_win_at_recommended)}</TD>
                  <TD className={cn("pr-5", r?.no_bid && "text-muted-foreground")}>{status}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default function RfqPage() {
  const { solicitationNumber } = useParams<{ solicitationNumber: string }>();
  const sn = decodeURIComponent(solicitationNumber).toUpperCase();
  const { data: me } = useMe();
  const q = useQuery({
    queryKey: ["rfq", sn],
    queryFn: async () => unwrap(await api.GET("/api/rfq/{solicitation_number}", { params: { path: { solicitation_number: sn } } })),
  });
  return (
    <div>
      <Link href="/dashboard" className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Bids
      </Link>
      {q.isLoading ? (
        <Loading label="Loading solicitation…" />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : q.data ? (
        <>
          <Header sol={q.data} />
          <LinesSummary sol={q.data} />
          <div className="space-y-12">
            {q.data.lines.map((line) => (
              <LineSection
                key={line.id}
                line={line}
                sol={q.data!}
                voiceEnabled={Boolean(me?.voice_globally_enabled)}
                demo={Boolean(me?.demo_mode)}
                multi={q.data!.lines.length > 1}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
