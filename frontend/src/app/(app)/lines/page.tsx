import { redirect } from "next/navigation";

/** The old "All lines" page is now a tab of /dashboard (Bids). Old links and bookmarks land on the matching tab. */
export default async function LinesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const out = new URLSearchParams();
  const status = one("status");
  const tab =
    status === "quoted" ? "ready" : status === "needs_review" ? "review" : status === "not_started" ? "quote" : one("flag") === "needs_quote" ? "new" : one("due") ? "closing" : null;
  if (tab) out.set("tab", tab);
  const fsc = one("fsc");
  if (fsc && /^\d{4}$/.test(fsc)) out.set("fsc", fsc);
  const q = one("q");
  if (q) out.set("q", q);
  redirect(`/dashboard${out.toString() ? `?${out}` : ""}`);
}
