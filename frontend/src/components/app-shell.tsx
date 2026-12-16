"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CirclePlay, Eye, LogOut, Settings, ShieldCheck, Target, TrendingUp, Users } from "lucide-react";
import { Brand, HandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/misc";
import { api } from "@/lib/api/client";
import { formatDate, timeAgo } from "@/lib/format";
import { useDataHealth, useMe } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Bids", icon: Target, match: ["/dashboard", "/lines", "/rfq"] },
  { href: "/suppliers", label: "Suppliers", icon: Users, match: ["/suppliers"] },
  { href: "/history", label: "Results", icon: TrendingUp, match: ["/history"] },
  { href: "/settings", label: "Settings", icon: Settings, match: ["/settings"] },
];

type NavItem = (typeof NAV)[number];

function isActive(pathname: string, item: NavItem) {
  return item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

function NavLink({ item, pathname, compact }: { item: NavItem; pathname: string; compact?: boolean }) {
  const active = isActive(pathname, item);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={item.label}
      className={cn(
        "group flex items-center gap-3 rounded-lg text-sm font-medium transition-colors",
        compact ? "px-2.5 py-2" : "px-3 py-2",
        active ? "bg-card text-foreground shadow-card ring-1 ring-border" : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
      )}
    >
      <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
      <span className={cn(compact && "sr-only sm:not-sr-only")}>{item.label}</span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me } = useMe();

  async function endSession(to: string) {
    await api.POST("/api/auth/logout");
    qc.clear();
    router.replace(to);
    router.refresh();
  }
  const logout = () => endSession("/login");

  const nav: NavItem[] = me?.user.is_superadmin ? [...NAV, { href: "/admin", label: "Admin", icon: ShieldCheck, match: ["/admin"] }] : NAV;
  const demo = me?.organization.plan === "demo";

  return (
    <div className="min-h-screen lg:pl-60">
      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-sidebar px-3 py-4 lg:flex" aria-label="Sidebar">
        {/* A full page load, not client navigation: the client router may hold an old "/ -> /dashboard" redirect. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="mb-6 flex items-center px-2" aria-label="Invisible Hand: home">
          <Brand size="md" />
        </a>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {nav.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} />
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <Link
            href="/how-it-works"
            aria-current={pathname.startsWith("/how-it-works") ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              pathname.startsWith("/how-it-works") ? "bg-card text-foreground shadow-card ring-1 ring-border" : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
            )}
          >
            <CirclePlay className="h-[18px] w-[18px]" /> How it works
          </Link>
          <DataFreshness />
          {me && (
            <div className="rounded-xl border bg-card p-3 shadow-card" data-testid="org-name" title={me.user.email}>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-accent-foreground">
                  {initials(me.organization.name)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{me.organization.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{demo ? "Demo · read-only" : me.user.email}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Log out"
              >
                <LogOut className="h-3.5 w-3.5" /> Log out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Top bar (tablet and phone) */}
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur lg:hidden">
        <div className="flex h-14 items-center gap-2 px-3">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="mr-1 flex items-center" aria-label="Invisible Hand: home">
            <HandMark className="h-7 w-7" />
          </a>
          <nav className="flex min-w-0 items-center gap-1 overflow-x-auto" aria-label="Main">
            {nav.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} compact />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            {demo && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">Demo</span>}
            <Link href="/how-it-works" aria-label="How it works" title="How it works" className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
              <CirclePlay className="h-[18px] w-[18px]" />
            </Link>
            <Button variant="ghost" size="sm" onClick={logout} aria-label="Log out">
              <LogOut />
            </Button>
          </div>
        </div>
      </header>

      {me?.user.role === "viewer" && me.organization.plan !== "demo" && <ReadOnlyBanner org={me.organization.name} />}
      <main className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}

function initials(name: string) {
  const words = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

/** "DIBBS data 40 min ago" with the health checks in a tooltip (live connectors only). */
function DataFreshness() {
  const { data } = useDataHealth();
  if (!data || data.connector_mode === "fixture") return null;
  const ok = data.status === "ok";
  return (
    <Tip
      content={
        <div className="space-y-1">
          <div>Newest DIBBS posting: {formatDate(data.newest_rfq_posting_date)}</div>
          <div>
            {data.open_rfq_lines.toLocaleString()} open lines · {data.award_rows.toLocaleString()} award prices on file
          </div>
          {data.model?.real_data && data.model.median_abs_pct_error != null && (
            <div>
              Model: median price error {Math.round((data.model.with_history?.median_abs_pct_error ?? data.model.median_abs_pct_error) * 100)}%
              on parts with price history ({data.model.test_rows?.toLocaleString()} recent awards it never saw)
            </div>
          )}
          {data.checks
            .filter((c) => !c.ok)
            .map((c) => (
              <div key={c.name}>⚠ {c.name}</div>
            ))}
        </div>
      }
    >
      <span className="flex items-center gap-2 px-3 text-xs text-muted-foreground" data-testid="data-freshness">
        <span className="relative flex h-2 w-2">
          <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-40", ok ? "bg-success" : "bg-warning")} />
          <span className={cn("relative inline-flex h-2 w-2 rounded-full", ok ? "bg-success" : "bg-warning")} />
        </span>
        DIBBS data updated {timeAgo(data.runs["dibbs_rfq"]?.last_success_at ?? null)}
      </span>
    </Tip>
  );
}

function ReadOnlyBanner({ org }: { org: string }) {
  return (
    <div className="border-b bg-accent" data-testid="read-only-banner">
      <div className="mx-auto flex max-w-[1240px] items-center gap-3 px-4 py-2.5 text-sm sm:px-6 lg:px-10">
        <Eye className="h-4 w-4 text-primary" />
        <span>
          You have read-only access to <strong>{org}</strong>. Ask an owner for member access to make changes.
        </span>
      </div>
    </div>
  );
}
