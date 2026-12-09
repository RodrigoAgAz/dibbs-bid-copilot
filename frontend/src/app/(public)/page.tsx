"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, BadgeDollarSign, Check, Lock, MailCheck, Radar, ShieldCheck, Sparkles, Target } from "lucide-react";
import { CATEGORY_ICON } from "@/components/categories";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api/client";
import { CATEGORIES } from "@/lib/format";
import { AUTH_PAGES } from "@/lib/flags";
import { useAuthOptions } from "@/lib/hooks";

/** Sign-up while it is open; otherwise the login page, so the buttons never come up empty. */
const ACCOUNT = AUTH_PAGES ? { href: "/signup", label: "Create your account" } : { href: "/login", label: "Log in" };

const STEPS = [
  {
    icon: Radar,
    title: "It reads every solicitation",
    body: "New DIBBS postings in your categories are pulled in the moment they land, with the part's full award history attached.",
  },
  {
    icon: Sparkles,
    title: "It predicts the winning price",
    body: "A model trained on real DLA awards tells you where the price will land and how likely you are to win at each bid.",
  },
  {
    icon: Target,
    title: "You bid with confidence",
    body: "Your supplier cost in, the most profitable bid out. You review it and submit on DIBBS yourself.",
  },
];

const FEATURES = [
  {
    icon: MailCheck,
    title: "Supplier quotes on autopilot",
    body: "RFQ emails to approved sources in one click. Replies are read for you: price, lead time, minimums.",
  },
  {
    icon: BadgeDollarSign,
    title: "Real landed cost",
    body: "Freight, packaging, inspection and financing folded in, with your minimum margin enforced on every line.",
  },
  {
    icon: ShieldCheck,
    title: "You stay in control",
    body: "Nothing is ever submitted for you. Every recommendation explains itself, so you can check it in seconds.",
  },
  {
    icon: Lock,
    title: "Your data stays yours",
    body: "Suppliers, quotes and bid history are private to your company. Only public DLA data is shared.",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const options = useAuthOptions();
  const demo = !!options.data?.public_demo;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exploreDemo() {
    setBusy(true);
    setError(null);
    const { error } = await api.POST("/api/auth/demo");
    setBusy(false);
    if (error) return setError(errorMessage(error));
    router.replace("/dashboard");
    router.refresh();
  }

  const ctas = (
    <div className="flex flex-wrap items-center justify-center gap-3 lg:justify-start">
      {demo && (
        <Button size="lg" onClick={exploreDemo} disabled={busy} data-testid="landing-demo" className="gap-2">
          {busy ? "Opening the demo…" : "Try the live demo"}
          {!busy && <ArrowRight className="h-4 w-4" />}
        </Button>
      )}
      <Button size="lg" variant={demo ? "outline" : "default"} asChild>
        <Link href={ACCOUNT.href}>{ACCOUNT.label}</Link>
      </Button>
    </div>
  );

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden border-b">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(60% 50% at 75% 20%, hsl(var(--brand-gold) / 0.18), transparent 70%), radial-gradient(50% 60% at 10% 90%, hsl(var(--primary) / 0.12), transparent 70%)",
          }}
        />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-20 sm:py-28 lg:grid-cols-[1.25fr_1fr]">
          <div className="text-center lg:text-left">
            <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur lg:mx-0">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              AI pricing for DLA suppliers
            </p>
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl sm:leading-[1.1]">
              Know the winning price
              <span className="block text-primary">before you bid.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground lg:mx-0">
              The Invisible Hand reads every DIBBS solicitation in your categories, predicts what DLA will pay, and tells you the bid
              that earns the most. Minutes per line, not hours.
            </p>
            <div className="mt-9">{ctas}</div>
            {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
            <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground lg:justify-start">
              {["No setup to try", "Never submits bids", "Built on real DLA awards"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-primary" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <ProductPreview />
        </div>
      </section>

      {/* Categories */}
      <section className="border-b bg-muted/30" aria-label="What it prices">
        <div className="mx-auto max-w-6xl px-4 py-8">
          <p className="text-center text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Spare parts for the systems DLA buys every day
          </p>
          <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
            {CATEGORIES.map((c) => {
              const Icon = CATEGORY_ICON[c.fsc];
              return (
                <li key={c.fsc} className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  {Icon && <Icon className="h-5 w-5" />}
                  {c.title}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 py-24">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">From posting to price in three steps</h2>
          <p className="mt-4 text-muted-foreground">The research a broker does by hand, done for every line, every day.</p>
        </div>
        <ol className="mt-14 grid gap-6 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="relative rounded-2xl border bg-card p-7 shadow-sm">
              <span className="absolute right-6 top-6 text-5xl font-semibold text-muted-foreground/15">{i + 1}</span>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-5 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Features */}
      <section className="border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-24">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Everything between the RFQ and the bid</h2>
          </div>
          <div className="mt-14 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-card text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="mx-auto max-w-6xl px-4 py-24">
        <div
          className="rounded-3xl px-6 py-16 text-center text-white sm:px-16"
          style={{ background: "linear-gradient(135deg, hsl(var(--brand-ink-2)), hsl(var(--brand-ink)))" }}
        >
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Stop guessing. Start winning the right lines.</h2>
          <p className="mx-auto mt-4 max-w-xl text-white/70">
            {demo ? "See today's solicitations priced in the demo, no sign-up needed." : "Today's solicitations, priced before your coffee cools."}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {demo && (
              <Button size="lg" onClick={exploreDemo} disabled={busy} className="gap-2 bg-white text-slate-900 hover:bg-white/90">
                Try the live demo <ArrowRight className="h-4 w-4" />
              </Button>
            )}
            <Button size="lg" variant="outline" asChild className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
              <Link href={ACCOUNT.href}>{ACCOUNT.label}</Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** A stylised picture of one recommendation: illustrative, not live data. */
function ProductPreview() {
  const curve = "M0,8 C60,10 110,18 150,40 S230,96 300,104";
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-primary/20 via-transparent to-[hsl(var(--brand-gold)/0.25)] blur-2xl" />
      <div className="rounded-2xl border bg-card p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-muted-foreground">Track shoe assembly · Qty 40</div>
            <div className="mt-0.5 text-sm font-semibold">Recommendation</div>
          </div>
          <span className="rounded-full bg-success/15 px-2.5 py-1 text-xs font-semibold text-success">BID</span>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          <PreviewStat label="Bid" value="$412.50" strong />
          <PreviewStat label="Chance to win" value="64%" />
          <PreviewStat label="Expected profit" value="$2,180" />
        </div>
        <div className="mt-6 text-xs text-muted-foreground">Chance to win at each price</div>
        <svg viewBox="0 0 300 112" preserveAspectRatio="none" className="mt-2 h-28 w-full">
          <defs>
            <linearGradient id="lp-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="hsl(var(--primary))" stopOpacity="0.25" />
              <stop offset="1" stopColor="hsl(var(--primary))" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${curve} L300,112 L0,112 Z`} fill="url(#lp-fill)" />
          <path d={curve} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          <line x1="138" x2="138" y1="0" y2="112" stroke="hsl(var(--brand-gold))" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          
        </svg>
        <div className="mt-4 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Last two awards held at $415. Bidding just under keeps a strong chance at a healthy margin.
        </div>
      </div>
    </div>
  );
}

function PreviewStat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg border p-2.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={strong ? "mt-0.5 text-lg font-semibold text-primary" : "mt-0.5 text-lg font-semibold"}>{value}</div>
    </div>
  );
}
