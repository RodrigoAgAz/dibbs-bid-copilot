"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Empty, ErrorState, Loading, PageHeader, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Badge, Tip } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { api, unwrap } from "@/lib/api/client";
import { formatDate, formatNsn, money, num, pct, plural, prettyItem } from "@/lib/format";
import { costBasisNote, pilotVerdict, type PilotOut } from "@/lib/pilot";
import { cn } from "@/lib/utils";
import { useDataHealth } from "@/lib/hooks";

const OUTCOME: Record<string, { label: string; variant: "success" | "destructive" | "secondary" | "outline" }> = {
  won: { label: "Won", variant: "success" },
  lost: { label: "Lost", variant: "destructive" },
  awarded: { label: "Awarded to another", variant: "outline" },
  pending: { label: "Awaiting award", variant: "secondary" },
  no_award_data: { label: "No award data", variant: "outline" },
};

const PAGE = 100;
const FILTERS = [
  { key: "all", label: "All" },
  { key: "decided", label: "Awarded" },
  { key: "bid", label: "You bid" },
  { key: "pending", label: "Awaiting award" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const VERDICT_BADGE: Record<string, "success" | "destructive" | "warning" | "secondary"> = {
  good: "success",
  bad: "destructive",
  warn: "warning",
  neutral: "secondary",
};

function PilotSection({ p }: { p: PilotOut }) {
  const h = p.head_to_head;
  const v = pilotVerdict(h, p.inputs ?? {});
  const basis = costBasisNote(h);
  const byConfidence = p.by_confidence ?? [];
  const caveats = p.caveats ?? [];
  const [showCaveats, setShowCaveats] = useState(false);
  return (
    <section className="mb-8 rounded-xl border bg-card p-5 shadow-card" data-testid="pilot">
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-sm font-semibold">Pilot: the tool against your own process</div>
        <Badge variant={VERDICT_BADGE[v.tone]}>{v.label}</Badge>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Awarded lines you bid on where the tool had decided before the award posted: your completed profit at your bid against the profit
        the tool&apos;s bid would have made, at the cost you actually paid where you recorded it. {v.sentence}
      </p>
      {h.n > 0 && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
            <Stat label="Lines compared" value={num(h.n)} hint={basis ?? `all ${num(h.n_real_cost)} at the cost you paid`} />
            <Stat
              label="Your profit / hour"
              value={money(h.firm.profit_per_hour)}
              hint={`${num(h.firm.wins)} of ${plural(h.firm.bids, "bid")} won · ${money(h.firm.profit)} in ${num(h.firm.hours, 1)} h`}
            />
            <Stat
              label="Tool's profit / hour"
              value={money(h.tool.profit_per_hour)}
              hint={`${num(h.tool.wins)} of ${plural(h.tool.bids, "bid")} won${h.tool.no_bids ? `, ${plural(h.tool.no_bids, "no-bid")}` : ""} · ${money(h.tool.profit)} in ${num(h.tool.hours, 1)} h`}
            />
            <Stat
              label="Increment"
              value={money(h.increment)}
              tone={h.n >= 30 ? (h.increment > 0 ? "good" : h.increment < 0 ? "bad" : undefined) : undefined}
              hint={h.increment_per_firm_hour != null ? `${money(h.increment_per_firm_hour)} per hour you spent` : "tool profit − your profit"}
            />
            <Stat
              label="Left on the table"
              value={`${money(h.firm.regret)} / ${money(h.tool.regret)}`}
              hint={`you / the tool, against the best bid with hindsight (${money(h.oracle_profit)})`}
            />
          </div>
          {byConfidence.length > 1 && (
            <div className="mt-3 overflow-x-auto">
              <Table>
                <THead>
                  <tr>
                    <TH>Confidence</TH>
                    <TH className="text-right">Lines</TH>
                    <TH className="text-right">Your wins</TH>
                    <TH className="text-right">Your profit</TH>
                    <TH className="text-right">Tool wins</TH>
                    <TH className="text-right">Tool profit</TH>
                    <TH className="text-right">Increment</TH>
                  </tr>
                </THead>
                <TBody>
                  {byConfidence.map((b) => (
                    <TR key={b.key}>
                      <TD className="capitalize">{b.key}</TD>
                      <TD className="num text-right">{num(b.n)}</TD>
                      <TD className="num text-right">{num(b.firm_wins)}</TD>
                      <TD className="num text-right">{money(b.firm_profit)}</TD>
                      <TD className="num text-right">{num(b.tool_wins)}</TD>
                      <TD className="num text-right">{money(b.tool_profit)}</TD>
                      <TD className={cn("num text-right font-medium", b.increment > 0 && "text-success", b.increment < 0 && "text-destructive")}>
                        {money(b.increment)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
          {p.policy.n > h.n && (
            <p className="mt-2 text-xs text-muted-foreground">
              As a policy over all {num(p.policy.n)} awarded lines it decided (including {num(p.policy.n - h.n)} you skipped), the tool would
              have placed {plural(p.policy.tool.bids, "bid")}, won {num(p.policy.tool.wins)} and made {money(p.policy.tool.profit)} in{" "}
              {num(p.policy.tool.hours, 1)} h.
            </p>
          )}
        </>
      )}
      {caveats.length > 0 && (
        <div className="mt-2">
          <Button variant="ghost" size="xs" onClick={() => setShowCaveats((x) => !x)}>
            {showCaveats ? "Hide" : "Show"} {plural(caveats.length, "caveat")}
          </Button>
          {showCaveats && (
            <ul className="mt-1 list-disc space-y-1 pl-5 text-[11px] text-muted-foreground">
              {caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export default function HistoryPage() {
  const q = useQuery({ queryKey: ["history"], queryFn: async () => unwrap(await api.GET("/api/history")) });
  const pilot = useQuery({ queryKey: ["history", "pilot"], queryFn: async () => unwrap(await api.GET("/api/history/pilot")) });
  const s = q.data?.stats;
  const [filter, setFilter] = useState<FilterKey>("all");
  const [shown, setShown] = useState(PAGE);
  const rows = useMemo(() => {
    const all = q.data?.rows ?? [];
    if (filter === "decided") return all.filter((r) => ["won", "lost", "awarded"].includes(r.outcome));
    if (filter === "bid") return all.filter((r) => r.actual_bid != null);
    if (filter === "pending") return all.filter((r) => r.outcome === "pending");
    return all;
  }, [q.data, filter]);
  const tr = useDataHealth().data?.live_track_record;
  return (
    <div>
      <PageHeader title="Results" description="How past lines turned out once DLA posted the award: what we suggested, what you bid, and who won." />

      {tr && tr.n > 0 && (
        <section className="mb-8 rounded-xl border bg-card p-5 shadow-card" data-testid="track-record">
          <h2 className="text-[15px] font-semibold">How accurate are the price predictions?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Checked on every DIBBS line awarded{tr.since ? ` since ${formatDate(tr.since)}` : ""}, using only the prediction made before the award.
          </p>
          <div className="mt-4 grid grid-cols-3 gap-3 md:max-w-2xl">
            <Stat label="Awarded lines checked" value={num(tr.n)} />
            <Stat label="Typical price error" value={pct(tr.median_abs_pct_error)} hint="half the predictions were closer than this" />
            <Stat label="Winner inside our range" value={pct(tr.coverage_80)} tone="good" hint="the range claims 80%" />
          </div>
        </section>
      )}

      {pilot.data && (pilot.data.head_to_head.n > 0 || (pilot.data.inputs?.firm_bids ?? 0) > 0) && <PilotSection p={pilot.data} />}

      <h2 className="mb-3 text-[15px] font-semibold">Your lines</h2>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm">
          <b>Your results couldn&apos;t load.</b> This is on our side, not yours.{" "}
          <button className="font-medium text-primary hover:underline" onClick={() => q.refetch()}>
            Try again
          </button>
        </div>
      ) : !q.data?.rows.length ? (
        <Empty title="Nothing to show yet">Lines appear here after their due date, or as soon as you record what you bid.</Empty>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Lines tracked" value={num(s!.tracked)} hint={`${num(s!.with_actual_bid)} with your bid recorded`} />
            <Stat label="Win rate" value={pct(s!.win_rate)} hint={`${num(s!.won)} won of ${num(s!.decided)} awarded`} tone="good" />
            <Stat
              label="Margin on wins"
              value={pct(s!.realized_margin_pct, 1)}
              hint={s!.with_actual_cost ? `on ${plural(s!.with_actual_cost, "win")} with what you paid recorded` : "record what you paid on a won line"}
            />
            <Stat
              label="Our suggestion would have won"
              value={s!.recommendation_decided ? pct(s!.recommendation_would_have_won / s!.recommendation_decided) : "—"}
              hint={`${num(s!.recommendation_would_have_won)} of ${plural(s!.recommendation_decided, "awarded line")}`}
            />
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => {
                  setFilter(f.key);
                  setShown(PAGE);
                }}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs font-medium transition-colors",
                  filter === f.key ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
            <span className="ml-2 text-sm text-muted-foreground">{plural(rows.length, "line")}</span>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
            <Table>
              <THead>
                <tr>
                  <TH className="pl-5">Item</TH>
                  <TH>Due</TH>
                  <TH className="text-right">We suggested</TH>
                  <TH className="text-right">You bid</TH>
                  <TH className="text-right">Winning price</TH>
                  <TH className="pr-5">Outcome</TH>
                </tr>
              </THead>
              <TBody>
                {rows.slice(0, shown).map((r) => {
                  const o = OUTCOME[r.outcome] ?? OUTCOME.no_award_data;
                  return (
                    <TR key={r.line_id}>
                      <TD className="max-w-[320px] pl-5">
                        <Link className="block truncate font-medium hover:text-primary" href={`/rfq/${r.solicitation_number}`} title={r.nomenclature ?? ""}>
                          {prettyItem(r.nomenclature, r.nsn)}
                        </Link>
                        <div className="truncate text-xs text-muted-foreground">
                          NSN {formatNsn(r.nsn)} · {num(r.quantity)} units · {r.solicitation_number}
                        </div>
                      </TD>
                      <TD className="text-muted-foreground">{formatDate(r.return_by_date)}</TD>
                      <TD className="num text-right">
                        {r.historical ? (
                          <Tip content="Imported from your records: the tool never priced this line">
                            <span className="text-muted-foreground">not priced</span>
                          </Tip>
                        ) : r.counted && r.snapshot_bid != null ? (
                          <Tip content={`The bid shown before the award posted${r.recommended_bid != null && Math.abs(r.recommended_bid - r.snapshot_bid) > 1e-6 ? ` (now ${money(r.recommended_bid)} after a recompute)` : ""}`}>
                            <span>{money(r.snapshot_bid)}</span>
                          </Tip>
                        ) : r.no_bid ? (
                          <span className="text-muted-foreground">skip</span>
                        ) : r.winning_price != null && r.recommended_bid != null && !r.counted && r.winning_price_verified ? (
                          <Tip content="No snapshot from before the award posted: not counted in “Our suggestion would have won”">
                            <span className="text-muted-foreground">{money(r.recommended_bid)}*</span>
                          </Tip>
                        ) : (
                          money(r.recommended_bid)
                        )}
                      </TD>
                      <TD className="num text-right font-medium">{money(r.actual_bid)}</TD>
                      <TD className="num text-right">
                        {r.winning_price != null && !r.winning_price_verified ? (
                          <Tip content="Derived from a contract total and not backed by verified prices for this NSN: shown, not used in the stats">
                            <span className="text-muted-foreground line-through decoration-1">{money(r.winning_price)}</span>
                          </Tip>
                        ) : (
                          money(r.winning_price)
                        )}
                      </TD>
                      <TD className="pr-5">
                        <Badge variant={o.variant}>{o.label}</Badge>
                        {r.awardee_cage && r.outcome !== "won" ? <div className="mt-0.5 text-xs text-muted-foreground">CAGE {r.awardee_cage}</div> : null}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            {rows.length > shown && (
              <div className="border-t px-3 py-3 text-center">
                <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                  Show {Math.min(PAGE, rows.length - shown)} more of {num(rows.length - shown)}
                </Button>
              </div>
            )}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            * No suggestion saved from before the award posted, so it isn&apos;t counted. Struck-through winning prices come from contract totals
            that don&apos;t match the part&apos;s verified prices.
          </p>
        </>
      )}
    </div>
  );
}
