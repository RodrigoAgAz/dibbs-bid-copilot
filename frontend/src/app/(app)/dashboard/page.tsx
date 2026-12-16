"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, Download, Search } from "lucide-react";
import { ErrorState, Loading } from "@/components/common";
import { DibbsExportButton } from "@/components/dibbs-export";
import { OnboardingChecklist } from "@/components/onboarding";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/misc";
import { NativeSelect } from "@/components/ui/overlay";
import { useMe } from "@/lib/hooks";
import { api, unwrap } from "@/lib/api/client";
import { downloadCsv, linesToCsv } from "@/lib/csv";
import { sortLines, statusOf, type DashboardLine, type SortKey } from "@/lib/dashboard";
import { CATEGORIES, dueChip, fscLabel, formatNsn, money, num, pct, plural, prettyItem, timeAgo } from "@/lib/format";
import { laneLines, searchKey, skipReasons } from "@/lib/opportunities";
import { cn } from "@/lib/utils";

type TabKey = "best" | "closing" | "ready" | "quote" | "review" | "new" | "skip";

const TABS: { key: TabKey; label: string; hint: string; hideWhenEmpty?: boolean }[] = [
  { key: "best", label: "Best bets", hint: "Lines worth bidding, ranked by how much each is worth pursuing: profit, how well we know the price, and the odds of sourcing it in time." },
  { key: "closing", label: "Closing soon", hint: "Worth bidding and due within 3 days." },
  { key: "ready", label: "Ready to bid", hint: "A supplier has quoted, so the bid is priced against your real cost.", hideWhenEmpty: true },
  { key: "review", label: "Replies to check", hint: "Supplier replies we couldn't read with confidence. Check them so the quote counts.", hideWhenEmpty: true },
  { key: "quote", label: "Get quotes", hint: "The winning price is well known. Get a supplier quote to lock in your margin." },
  { key: "new", label: "New parts", hint: "No price history, so there is no price to predict. A supplier quote sets the cost." },
  { key: "skip", label: "Not worth it", hint: "Lines we'd skip, each with the reason." },
];

const SORTS: { key: SortKey; label: string }[] = [
  { key: "best", label: "Best match" },
  { key: "due", label: "Due soonest" },
  { key: "expected_profit", label: "Most profit" },
  { key: "p_win", label: "Best chance to win" },
  { key: "line_value", label: "Biggest order" },
];

const PAGE = 50;

const biddable = (l: DashboardLine) => !l.no_bid && l.recommended_bid != null;

function tabLines(lines: DashboardLine[], tab: TabKey): DashboardLine[] {
  switch (tab) {
    case "best":
      return lines.filter(biddable);
    case "skip":
      return lines.filter((l) => l.no_bid);
    default:
      return laneLines(lines, tab);
  }
}

function Due({ days }: { days: number | null | undefined }) {
  const d = dueChip(days);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        d.tone === "urgent" ? "bg-destructive/10 text-destructive" : d.tone === "soon" ? "bg-warning/12 text-warning" : "bg-muted text-muted-foreground",
      )}
    >
      {d.tone !== "normal" && <span className={cn("h-1.5 w-1.5 rounded-full", d.tone === "urgent" ? "bg-destructive" : "bg-warning")} />}
      {d.label}
    </span>
  );
}

const CONFIDENCE: Record<string, string> = {
  high: "Well-known price: several past awards that agree.",
  medium: "Some price history, with a moderate spread.",
  low: "Thin or scattered price history: check it before bidding.",
  none: "No price history for this part.",
};

/** Chance to win at the suggested bid, as a bar. Faded when the price history is thin. */
function Chance({ l }: { l: DashboardLine }) {
  if (l.p_win == null) return <span className="text-muted-foreground">—</span>;
  const low = l.flags.confidence === "low" || l.flags.confidence === "none";
  return (
    <Tip content={CONFIDENCE[l.flags.confidence ?? "low"] ?? CONFIDENCE.low}>
      <span className="inline-flex items-center gap-2.5" data-testid="confidence-dot">
        <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-muted">
          <span className={cn("absolute inset-y-0 left-0 rounded-full", low ? "bg-primary/40" : "bg-primary")} style={{ width: `${Math.round(l.p_win * 100)}%` }} />
        </span>
        <span className="num w-9 text-right text-sm font-medium">{pct(l.p_win)}</span>
      </span>
    </Tip>
  );
}

function Profit({ l }: { l: DashboardLine }) {
  if (l.expected_profit == null) return <span className="text-muted-foreground">—</span>;
  if (l.flags.provisional)
    return (
      <Tip content="An estimate: no supplier has quoted yet, so your cost is assumed. A real quote replaces it.">
        <span className="num text-muted-foreground">~{money(l.expected_profit, { digits: 0 })}</span>
      </Tip>
    );
  return <span className="num font-medium text-success">{money(l.expected_profit, { digits: 0 })}</span>;
}

function QuotePill({ l }: { l: DashboardLine }) {
  const { data: me } = useMe();
  const s = statusOf(l);
  if (s === "not_started") return null;
  // Without an email provider nothing leaves the app, so a "sent" request is really only drafted.
  const delivered = me?.email_delivery !== false;
  const map = {
    drafts: ["Quote drafted", "bg-muted text-muted-foreground"],
    sent: delivered ? ["Awaiting quote", "bg-accent text-accent-foreground"] : ["Quote request not sent", "bg-muted text-muted-foreground"],
    quoted: ["Supplier quoted", "bg-success/10 text-success"],
    needs_review: ["Reply to check", "bg-warning/12 text-warning"],
  } as const;
  const [label, cls] = map[s];
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", cls)}>{label}</span>;
}

function ItemCell({ l }: { l: DashboardLine }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className="truncate font-medium text-foreground" title={l.nomenclature ?? ""}>
          {prettyItem(l.nomenclature, l.nsn)}
        </span>
        <QuotePill l={l} />
      </div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">
        NSN {formatNsn(l.nsn)} · {l.solicitation_number}
      </div>
    </div>
  );
}

function LinesTable({ lines, skip }: { lines: DashboardLine[]; skip?: boolean }) {
  const router = useRouter();
  return (
    <div className="hidden overflow-hidden rounded-xl border bg-card shadow-card md:block" data-testid="rfq-table">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col />
          <col className="w-[112px]" />
          <col className="w-[104px]" />
          {skip ? (
            <col className="w-[44%]" />
          ) : (
            <>
              <col className="w-[120px]" />
              <col className="w-[150px]" />
              <col className="w-[112px]" />
            </>
          )}
          <col className="w-10" />
        </colgroup>
        <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-3 text-left font-medium">Item</th>
            <th className="px-3 py-3 text-left font-medium">Due</th>
            <th className="px-3 py-3 text-right font-medium">Quantity</th>
            {skip ? (
              <th className="px-3 py-3 text-left font-medium">Why skip it</th>
            ) : (
              <>
                <th className="px-3 py-3 text-right font-medium">Suggested bid</th>
                <th className="px-3 py-3 text-left font-medium">
                  <Tip content="How often a bid at the suggested price would win, judged from what DLA paid for this part before.">
                    <span className="cursor-help border-b border-dashed border-muted-foreground/40">Chance to win</span>
                  </Tip>
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <Tip content="Chance to win × your margin × quantity. With ~ it's an estimate: no supplier has quoted yet, so your cost is assumed.">
                    <span className="cursor-help border-b border-dashed border-muted-foreground/40">Est. profit</span>
                  </Tip>
                </th>
              </>
            )}
            <th />
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr
              key={l.line_id}
              className="group cursor-pointer border-b border-border/70 transition-colors last:border-0 hover:bg-accent/50"
              onClick={(e) => (e.metaKey || e.ctrlKey ? window.open(`/rfq/${l.solicitation_number}`, "_blank") : router.push(`/rfq/${l.solicitation_number}`))}
              data-testid="rfq-row"
              data-sn={l.solicitation_number}
            >
              <td className="px-4 py-3.5">
                <Link href={`/rfq/${l.solicitation_number}`} className="block min-w-0 focus-visible:outline-none" onClick={(e) => e.stopPropagation()}>
                  <ItemCell l={l} />
                </Link>
              </td>
              <td className="px-3 py-3.5">
                <Due days={l.days_left} />
              </td>
              <td className="num px-3 py-3.5 text-right text-muted-foreground">
                {num(l.quantity)} <span className="text-xs">{l.unit_of_issue}</span>
              </td>
              {skip ? (
                <td className="px-3 py-3.5 text-muted-foreground">
                  <span className="line-clamp-2">{skipReasons(l.no_bid_reason).join(". ")}</span>
                </td>
              ) : (
                <>
                  <td className="num px-3 py-3.5 text-right font-semibold">
                    {l.recommended_bid != null ? money(l.recommended_bid) : <span className="text-xs font-medium text-muted-foreground">Quote first</span>}
                  </td>
                  <td className="px-3 py-3.5">
                    <Chance l={l} />
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <Profit l={l} />
                  </td>
                </>
              )}
              <td className="pr-3">
                <ChevronRight className="h-4 w-4 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Phone layout: one card per line. */
function LineCards({ lines, skip }: { lines: DashboardLine[]; skip?: boolean }) {
  return (
    <ul className="space-y-2 md:hidden" data-testid="rfq-cards">
      {lines.map((l) => (
        <li key={l.line_id}>
          <Link href={`/rfq/${l.solicitation_number}`} className="block rounded-xl border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <Due days={l.days_left} />
              <span className="num text-xs text-muted-foreground">
                {num(l.quantity)} {l.unit_of_issue}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="font-medium">{prettyItem(l.nomenclature, l.nsn)}</span>
              <QuotePill l={l} />
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              NSN {formatNsn(l.nsn)} · {l.solicitation_number}
            </div>
            {skip ? (
              <p className="mt-2 text-sm text-muted-foreground">{skipReasons(l.no_bid_reason).join(". ")}</p>
            ) : (
              <div className="mt-3 flex items-end justify-between gap-3">
                <div>
                  <div className="text-xs text-muted-foreground">Suggested bid</div>
                  <div className="num text-lg font-semibold">{l.recommended_bid != null ? money(l.recommended_bid) : "Quote first"}</div>
                </div>
                <div className="text-right">
                  <Chance l={l} />
                  <div className="mt-1 text-xs">
                    Est. profit <Profit l={l} />
                  </div>
                </div>
              </div>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Summary({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-3 shadow-card sm:px-5 sm:py-4">
      <div className="text-xs text-muted-foreground sm:text-sm">{label}</div>
      <div className="num mt-1 text-xl font-semibold leading-none tracking-tight sm:text-[28px]">{value}</div>
      {hint ? <div className="mt-2 hidden text-xs text-muted-foreground sm:block">{hint}</div> : null}
    </div>
  );
}

function Bids() {
  const router = useRouter();
  const params = useSearchParams();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: async () => unwrap(await api.GET("/api/dashboard")) });
  const lines = useMemo(() => q.data?.lines ?? [], [q.data]);

  // Tab, sort, category and search live in the URL, so the sidebar link resets them and Back restores them.
  const tabParam = params.get("tab");
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "best";
  const sortParam = params.get("sort");
  const sortOptions = tab === "skip" ? SORTS.filter((o) => o.key !== "p_win" && o.key !== "expected_profit") : SORTS;
  const sort: SortKey = sortOptions.some((o) => o.key === sortParam) ? (sortParam as SortKey) : tab === "closing" ? "due" : "best";
  const fscParam = params.get("fsc") ?? "";
  const qParam = params.get("q") ?? "";
  const [search, setSearch] = useState(qParam);
  const written = useRef(qParam);
  const [shown, setShown] = useState(PAGE);

  function setParams(next: Record<string, string | null>) {
    const u = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    router.replace(`/dashboard${u.toString() ? `?${u}` : ""}`, { scroll: false });
  }
  // The URL changed from outside (sidebar link, Back): take its search text.
  useEffect(() => {
    if (qParam !== written.current) {
      written.current = qParam;
      setSearch(qParam);
    }
  }, [qParam]);
  // Typing: write the search to the URL once the user pauses.
  useEffect(() => {
    const t = setTimeout(() => {
      if (search !== written.current) {
        written.current = search;
        setParams({ q: search.trim() || null });
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  useEffect(() => setShown(PAGE), [tab, fscParam, search, sort]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, tabLines(lines, t.key).length])) as Record<TabKey, number>, [lines]);
  const fscs = useMemo(() => {
    const present = new Set(lines.map((l) => l.fsc));
    const known = CATEGORIES.filter((c) => present.has(c.fsc)).map((c) => ({ fsc: c.fsc, label: c.title }));
    const other = Array.from(present)
      .filter((f) => !CATEGORIES.some((c) => c.fsc === f))
      .sort()
      .map((f) => ({ fsc: f, label: fscLabel(f) }));
    return [...known, ...other];
  }, [lines]);
  // A category with no open lines (an old link) falls back to all categories instead of an empty list.
  const fsc = fscs.some((c) => c.fsc === fscParam) ? fscParam : "";

  const visible = useMemo(() => {
    const t = searchKey(search);
    const inTab = tabLines(lines, tab).filter(
      (l) => (!fsc || l.fsc === fsc) && (!t || searchKey(`${l.solicitation_number} ${l.nsn} ${l.nomenclature ?? ""}`).includes(t)),
    );
    // Lanes come pre-ordered by urgency; "best match" keeps that order, any other sort re-orders.
    return tab === "best" || sort !== "best" ? sortLines(inTab, sort) : inTab;
  }, [lines, tab, fsc, search, sort]);

  function pickTab(k: TabKey) {
    setParams({ tab: k === "best" ? null : k, sort: null });
  }

  const s = q.data?.summary;
  const best = tabLines(lines, "best");
  const profit = best.reduce((t, l) => t + (l.expected_profit ?? 0), 0);
  const estimated = best.some((l) => l.flags.provisional);
  const active = TABS.find((t) => t.key === tab)!;

  return (
    <div>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight">Bids</h1>
          <p className="mt-1.5 max-w-2xl text-[15px] text-muted-foreground">
            Each row is a part DLA wants to buy. We suggest a price and show your chance of winning at it. Open a row to see why.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={!visible.length}
            onClick={() => downloadCsv(`dibbs-lines-${s?.as_of ?? "today"}.csv`, linesToCsv(visible, window.location.origin))}
            data-testid="export-csv"
          >
            <Download /> CSV
          </Button>
          <DibbsExportButton label="DIBBS upload file" />
        </div>
      </header>

      <OnboardingChecklist />

      {q.isLoading ? (
        <Loading label="Loading today's DIBBS lines…" />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : (
        <>
          <section className="mb-8 grid grid-cols-3 gap-2 sm:gap-3" aria-label="Summary">
            <Summary
              label="Worth bidding"
              value={num(counts.best)}
              hint={s ? `of ${plural(s.lines, "open line")} · DIBBS updated ${timeAgo(s.last_ingest_at ?? null)}` : undefined}
            />
            <Summary label="Worth bidding, due in 3 days" value={num(counts.closing)} hint="Bid these first" />
            <Summary
              label={estimated ? "Expected profit (estimate)" : "Expected profit"}
              value={<span className="text-gradient">{estimated ? "~" : ""}{money(profit, { compact: true, digits: 0 })}</span>}
              hint={estimated ? "Chance to win × margin on every line worth bidding. Costs are assumed until suppliers quote." : "Chance to win × margin, if you bid every line worth bidding"}
            />
          </section>

          <div className="-mx-4 mb-4 flex items-center gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="Which lines">
            {TABS.filter((t) => !t.hideWhenEmpty || counts[t.key] > 0 || t.key === tab).map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={t.key === tab}
                onClick={() => pickTab(t.key)}
                data-testid={`tab-${t.key}`}
                className={cn(
                  "relative -mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                  t.key === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                <span
                  className={cn(
                    "num rounded-full px-1.5 py-px text-[11px]",
                    t.key === tab ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {num(counts[t.key])}
                </span>
              </button>
            ))}
          </div>

          <p className="mb-4 text-sm text-muted-foreground">{active.hint}</p>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                className="h-9 w-full rounded-lg border bg-card pl-9 pr-3 text-sm shadow-card outline-none placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-ring/15"
                placeholder="Search item, NSN or solicitation"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search"
                data-testid="quick-find"
              />
            </div>
            <NativeSelect aria-label="Category" value={fsc} onChange={(e) => setParams({ fsc: e.target.value || null })} data-testid="category">
              <option value="">All categories</option>
              {fscs.map((c) => (
                <option key={c.fsc} value={c.fsc}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Sort" className="sm:ml-auto" value={sort} onChange={(e) => setParams({ sort: e.target.value === "best" ? null : e.target.value })}>
              {sortOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  Sort: {o.label}
                </option>
              ))}
            </NativeSelect>
          </div>

          {visible.length ? (
            <>
              <LinesTable lines={visible.slice(0, shown)} skip={tab === "skip"} />
              <LineCards lines={visible.slice(0, shown)} skip={tab === "skip"} />
              <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
                <span>
                  Showing {num(Math.min(shown, visible.length))} of {num(visible.length)}
                </span>
                {visible.length > shown && (
                  <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                    Show {Math.min(PAGE, visible.length - shown)} more
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card/50 py-14 text-center">
              <p className="text-sm font-medium">Nothing here right now</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                {search || fsc ? "No lines match your search or category." : "Try another tab."}
              </p>
              {tab !== "best" && (
                <button className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" onClick={() => pickTab("best")}>
                  See best bets <ArrowUpRight className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function BidsPage() {
  return (
    <Suspense>
      <Bids />
    </Suspense>
  );
}
