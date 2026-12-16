"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, UserPlus, X } from "lucide-react";
import { ErrorState, Loading, PageHeader, WriteGuard } from "@/components/common";
import { FormError, FormNotice } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Badge, Label, Switch } from "@/components/ui/misc";
import { Checkbox, NativeSelect } from "@/components/ui/overlay";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { api, errorMessage, unwrap, type Schemas } from "@/lib/api/client";
import { FSC_NAMES, formatDateTime } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import { cn } from "@/lib/utils";

type S = Schemas["SettingsOut"];
const SET_ASIDES = [
  ["SB", "Small business"],
  ["WOSB", "Women-owned SB"],
  ["EDWOSB", "Econ. disadvantaged WOSB"],
  ["SDVOSB", "Service-disabled veteran-owned SB"],
  ["HUBZONE", "HUBZone"],
  ["8A", "8(a)"],
] as const;

function NumberField({ label, value, onChange, step = "0.01", suffix, hint }: { label: string; value: number; onChange: (v: number) => void; step?: string; suffix?: string; hint?: string }) {
  const id = label.replace(/\W+/g, "-").toLowerCase();
  // The text is kept while typing: clearing the field must not snap it to 0. Invalid/empty reverts on blur.
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : "");
  useEffect(() => setText(Number.isFinite(value) ? String(value) : ""), [value]);
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id} className="flex min-h-[2rem] items-end leading-tight">
        {label}
      </Label>
      <div className="flex items-center gap-1.5">
        <Input
          id={id}
          type="number"
          step={step}
          min="0"
          className="h-8 w-28 text-xs sm:w-32"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.trim() !== "" && Number.isFinite(Number(e.target.value))) onChange(Number(e.target.value));
          }}
          onBlur={() => setText(Number.isFinite(value) ? String(value) : "")}
        />
        {suffix && <span className="text-xs text-muted-foreground">{suffix}</span>}
      </div>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Team() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const members = useQuery({ queryKey: ["members"], queryFn: async () => unwrap(await api.GET("/api/org/members")) });
  const invites = useQuery({ queryKey: ["invites"], queryFn: async () => unwrap(await api.GET("/api/org/invitations")) });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "owner" | "viewer">("member");
  const [link, setLink] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/org/invitations", { body: { email, role } })),
    onSuccess: (r) => {
      setLink(r.invite_url);
      setEmail("");
      qc.invalidateQueries({ queryKey: ["invites"] });
    },
  });
  const owner = me?.user.role === "owner";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Team</CardTitle>
        <CardDescription>Everyone in your organization sees the same watchlist, quotes and recommendations.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Table>
          <THead>
            <tr>
              <TH>Email</TH>
              <TH>Name</TH>
              <TH>Role</TH>
              <TH>Last login</TH>
            </tr>
          </THead>
          <TBody>
            {(members.data ?? []).map((m) => (
              <TR key={m.id}>
                <TD>{m.email}</TD>
                <TD>{m.full_name ?? "—"}</TD>
                <TD>
                  <Badge variant={m.role === "owner" ? "default" : "secondary"}>{m.role}</Badge>
                </TD>
                <TD className="text-[12px] text-muted-foreground">{formatDateTime(m.last_login_at)}</TD>
              </TR>
            ))}
            {(invites.data ?? [])
              .filter((i) => !i.accepted_at)
              .map((i) => (
                <TR key={`i${i.id}`}>
                  <TD className="text-muted-foreground">{i.email}</TD>
                  <TD className="text-muted-foreground">invited</TD>
                  <TD>
                    <Badge variant="outline">{i.role}</Badge>
                  </TD>
                  <TD className="text-[12px] text-muted-foreground">expires {formatDateTime(i.expires_at)}</TD>
                </TR>
              ))}
          </TBody>
        </Table>
        {owner ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              invite.mutate();
            }}
          >
            <div className="grid gap-1">
              <Label htmlFor="invite-email">Invite by email</Label>
              <Input id="invite-email" type="email" required className="h-8 w-full text-xs sm:w-64" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <NativeSelect value={role} onChange={(e) => setRole(e.target.value as "member" | "owner" | "viewer")} aria-label="Role">
              <option value="member">Member</option>
              <option value="viewer">Viewer (read-only)</option>
              <option value="owner">Owner</option>
            </NativeSelect>
            <Button size="sm" type="submit" disabled={invite.isPending}>
              <UserPlus /> Send invite
            </Button>
          </form>
        ) : (
          <p className="text-xs text-muted-foreground">Only owners can invite teammates.</p>
        )}
        <FormError message={invite.error ? errorMessage(invite.error) : null} />
        {link && (
          <FormNotice message={`Invitation sent. With the console email provider you can share this link directly: ${link}`} />
        )}
      </CardContent>
    </Card>
  );
}

type SettingsTab = "sell" | "costs" | "dibbs" | "outreach" | "team";
const SETTINGS_TABS: { key: SettingsTab; label: string }[] = [
  { key: "sell", label: "What you sell" },
  { key: "costs", label: "Costs & margins" },
  { key: "dibbs", label: "DIBBS profile" },
  { key: "outreach", label: "Suppliers & alerts" },
  { key: "team", label: "Team" },
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["settings"], queryFn: async () => unwrap(await api.GET("/api/settings")) });
  const [s, setS] = useState<S | null>(null);
  const [fscInput, setFscInput] = useState("");
  const [fscError, setFscError] = useState<string | null>(null);
  const [tab, setTab] = useState<SettingsTab>("sell");
  useEffect(() => {
    if (q.data) setS(q.data);
  }, [q.data]);
  const save = useMutation({
    mutationFn: async (body: S) => unwrap(await api.PUT("/api/settings", { body })),
    onSuccess: (data) => {
      setS(data);
      qc.setQueryData(["settings"], data);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
  if (q.isLoading || !s) return q.error ? <ErrorState error={q.error} /> : <Loading />;
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((cur) => (cur ? { ...cur, [k]: v } : cur));
  const addFsc = () => {
    const tokens = fscInput.split(/[,\s]+/).filter(Boolean);
    const parts = tokens.filter((x) => /^\d{4}$/.test(x));
    const bad = tokens.filter((x) => !/^\d{4}$/.test(x));
    if (parts.length) set("fsc_watchlist", Array.from(new Set([...s.fsc_watchlist, ...parts])).sort());
    setFscError(bad.length ? `Not a 4-digit FSC: ${bad.join(", ")}` : null);
    setFscInput(bad.join(" "));
  };

  return (
    <>
    <WriteGuard>
      <PageHeader
        title="Settings"
        description="Saving recalculates costs and suggested bids for today's lines."
        actions={
          <Button onClick={() => save.mutate(s)} disabled={save.isPending} data-testid="save-settings">
            {save.isSuccess ? <Check /> : null} Save settings
          </Button>
        }
      />
      <FormError message={save.error ? errorMessage(save.error) : null} />
      {save.data && (save.data.loading_fscs?.length || save.data.recomputing_lines) ? (
        <p className="mb-4 rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground" data-testid="settings-notice">
          {save.data.loading_fscs?.length
            ? `Loading the last 10 days of RFQs for FSC ${save.data.loading_fscs.join(", ")}: they appear on Today within a few minutes. `
            : ""}
          {save.data.recomputing_lines
            ? `The most urgent lines are already updated; ${save.data.recomputing_lines.toLocaleString()} more are being recomputed in the background.`
            : ""}
        </p>
      ) : null}
    </WriteGuard>
      <div className="-mx-4 mb-6 flex items-center gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0" role="tablist">
        {SETTINGS_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
    <WriteGuard>
      <div className="grid gap-4 lg:grid-cols-2">
        {tab === "sell" && (
        <Card>
          <CardHeader>
            <CardTitle>Supply classes you sell</CardTitle>
            <CardDescription>The Federal Supply Classes (FSCs) you quote. New solicitations in these classes appear on Bids every morning.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {s.fsc_watchlist.map((f) => (
                <span key={f} className="inline-flex items-center gap-1 rounded-md border bg-muted px-2 py-0.5 text-xs">
                  <b>{f}</b> {FSC_NAMES[f] ?? ""}
                  <button
                    aria-label={`Remove ${f}`}
                    className="rounded hover:text-destructive disabled:pointer-events-none disabled:opacity-40"
                    onClick={() => set("fsc_watchlist", s.fsc_watchlist.filter((x) => x !== f))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input className="h-8 w-48 text-xs" placeholder="Add FSC, e.g. 5365" value={fscInput} onChange={(e) => setFscInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addFsc())} />
              <Button size="sm" variant="outline" onClick={addFsc}>
                Add
              </Button>
            </div>
            {fscError && <p className="text-xs text-destructive" data-testid="fsc-error">{fscError}</p>}
          </CardContent>
        </Card>
        )}

        {tab === "costs" && (
        <Card>
          <CardHeader>
            <CardTitle>Margins &amp; limits</CardTitle>
            <CardDescription>Bids are never recommended below landed cost × (1 + minimum margin).</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberField label="Minimum margin" value={Math.round(s.min_margin_pct * 1000) / 10} onChange={(v) => set("min_margin_pct", v / 100)} step="0.5" suffix="%" />
            <NumberField label="Max line value" value={s.max_line_value} onChange={(v) => set("max_line_value", v)} step="100" suffix="$" hint="No-bid above this" />
            <NumberField label="Minimum expected profit" value={s.min_expected_profit} onChange={(v) => set("min_expected_profit", v)} step="1" suffix="$" hint="No-bid below this" />
            <NumberField
              label="Minimum chance to win"
              value={Math.round(s.min_p_win * 100)}
              onChange={(v) => set("min_p_win", v / 100)}
              step="5"
              suffix="%"
              hint="Never recommend long-shot bids"
            />
            <NumberField
              label="Assumed supplier cost (no quote yet)"
              value={Math.round(s.provisional_cost_fraction * 100)}
              onChange={(v) => set("provisional_cost_fraction", v / 100)}
              step="1"
              suffix="% of predicted price"
              hint="Starting assumption; your own quotes replace it as they come in"
            />
            <NumberField
              label="Effort per line pursued"
              value={s.pursuit_cost_per_line}
              onChange={(v) => set("pursuit_cost_per_line", v)}
              step="1"
              suffix="$"
              hint="What chasing one line costs you in time (research, quote requests). Lines worth less than this sink in the list."
            />
          </CardContent>
        </Card>
        )}

        {tab === "costs" && (
        <Card>
          <CardHeader>
            <CardTitle>Portfolio &amp; risk</CardTitle>
            <CardDescription>Limits for the whole book. Lines beyond them are held back, not dropped, and the Bids page says why.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberField
              label="Working capital limit"
              value={s.working_capital_limit ?? 0}
              onChange={(v) => set("working_capital_limit", v > 0 ? v : null)}
              step="1000"
              suffix="$"
              hint="Expected cash tied up in won lines (supplier paid before DLA pays); 0 = no limit"
            />
            <NumberField
              label="Awards you can fulfil at once"
              value={s.max_open_awards ?? 0}
              onChange={(v) => set("max_open_awards", v > 0 ? Math.round(v) : null)}
              step="1"
              hint="Expected concurrent awards; 0 = no limit"
            />
            <NumberField
              label="Sourcing hours per week"
              value={s.weekly_sourcing_hours ?? 0}
              onChange={(v) => set("weekly_sourcing_hours", v > 0 ? v : null)}
              step="1"
              suffix="h"
              hint="Time for pursuing unquoted lines; 0 = no limit"
            />
            <NumberField
              label="Hours per line pursued"
              value={s.pursuit_hours_per_line}
              onChange={(v) => set("pursuit_hours_per_line", v)}
              step="0.05"
              suffix="h"
              hint="Research, requests and quote entry for one line"
            />
            <NumberField
              label="Most money with any one supplier"
              value={Math.round(s.max_supplier_share * 100)}
              onChange={(v) => set("max_supplier_share", v / 100)}
              step="5"
              suffix="% of expected capital"
              hint="Flagged when one supplier carries more of the book"
            />
            <NumberField
              label="Fulfilment losses"
              value={Math.round(s.fulfilment_loss_pct * 1000) / 10}
              onChange={(v) => set("fulfilment_loss_pct", v / 100)}
              step="0.5"
              suffix="% of the bid"
              hint="Rejections, expediting, replacements; comes off every won line's profit"
            />
          </CardContent>
        </Card>
        )}

        {tab === "costs" && (
        <Card>
          <CardHeader>
            <CardTitle>Cost inputs</CardTitle>
            <CardDescription>Your real cost per part is the supplier&apos;s price plus these. We use them on every line.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberField label="Overhead" value={Math.round(s.default_overhead_pct * 1000) / 10} onChange={(v) => set("default_overhead_pct", v / 100)} step="0.5" suffix="% of supplier price" />
            <NumberField label="Packaging per line" value={s.packaging_cost_per_line} onChange={(v) => set("packaging_cost_per_line", v)} suffix="$" />
            <NumberField label="Default freight per line" value={s.default_freight_per_line} onChange={(v) => set("default_freight_per_line", v)} suffix="$" hint="When the quote has no freight" />
            <NumberField label="Inspection allowance per line" value={s.inspection_allowance_per_line} onChange={(v) => set("inspection_allowance_per_line", v)} suffix="$" />
            <NumberField label="Extra when DLA inspects at origin" value={s.origin_inspection_allowance_per_line} onChange={(v) => set("origin_inspection_allowance_per_line", v)} suffix="$" hint="Per line, added when the RFQ says inspection at origin" />
            <NumberField label="First article allowance" value={s.first_article_allowance_per_line} onChange={(v) => set("first_article_allowance_per_line", v)} suffix="$ per line" />
            <NumberField label="Payment terms" value={s.payment_terms_days} onChange={(v) => set("payment_terms_days", Math.round(v))} step="1" suffix="days" />
            <NumberField
              label="Handling days"
              value={s.handling_days}
              onChange={(v) => set("handling_days", Math.round(v))}
              step="1"
              suffix="days"
              hint="Between receiving the part and DLA's required delivery; a quote must fit lead time + handling"
            />
            <NumberField label="Cost of capital" value={Math.round(s.cost_of_capital_pct * 1000) / 10} onChange={(v) => set("cost_of_capital_pct", v / 100)} step="0.5" suffix="% / year" />
          </CardContent>
        </Card>
        )}

        {tab === "sell" && (
        <Card>
          <CardHeader>
            <CardTitle>Set-aside eligibility</CardTitle>
            <CardDescription>Lines set aside for programs you&apos;re not eligible for are marked no-bid.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SET_ASIDES.map(([code, label]) => (
              <Checkbox
                key={code}
                label={label}
                checked={s.set_aside_eligibility.includes(code)}
                onChange={(e) =>
                  set("set_aside_eligibility", e.target.checked ? [...s.set_aside_eligibility, code] : s.set_aside_eligibility.filter((x) => x !== code))
                }
              />
            ))}
          </CardContent>
        </Card>
        )}

        {tab === "outreach" && (
        <Card>
          <CardHeader>
            <CardTitle>Supplier outreach</CardTitle>
            <CardDescription>RFQ emails go out with a unique reply-to address per request, so replies parse automatically.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-1.5">
              <Label htmlFor="sender">Sender name</Label>
              <Input id="sender" className="h-8 text-xs" value={s.email_sender_name ?? ""} onChange={(e) => set("email_sender_name", e.target.value || null)} placeholder={me?.organization.name} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="signature">Email signature</Label>
              <Textarea id="signature" className="min-h-[70px] text-xs" value={s.email_signature ?? ""} onChange={(e) => set("email_signature", e.target.value || null)} />
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                Auto-send RFQ emails
                <span className="block text-xs text-muted-foreground">
                  Send to candidate suppliers with an email address as soon as new lines arrive. Off: draft and send from each RFQ page.
                </span>
              </span>
              <Switch checked={s.auto_send_rfq} onCheckedChange={(v) => set("auto_send_rfq", v)} aria-label="Auto-send RFQ emails" />
            </label>
            {me?.voice_globally_enabled && (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>
                  AI voice calls
                  <span className="block text-xs text-muted-foreground">
                    Landlines or consenting contacts only, supplier business hours, max one call per supplier per day. The assistant discloses it&apos;s an AI.
                  </span>
                </span>
                <Switch checked={s.voice_enabled} onCheckedChange={(v) => set("voice_enabled", v)} aria-label="AI voice calls" />
              </label>
            )}
          </CardContent>
        </Card>
        )}

        {tab === "dibbs" && <DibbsProfile value={(s.dibbs_profile ?? null) as Profile | null} onChange={(v) => set("dibbs_profile", v)} />}
        {tab === "outreach" && <Notifications />}
        {tab === "team" && <Team />}
      </div>
    </WriteGuard>
    </>
  );
}

type Profile = Record<string, string>;
type ProfileField = { key: string; label: string; options?: [string, string][]; placeholder?: string; hint?: string };

/** DIBBS's own codes (BatchFormat.aspx). These are the representations DIBBS asks on every quote. */
const PROFILE_FIELDS: ProfileField[] = [
  { key: "quoter_cage", label: "Your CAGE code", placeholder: "5 characters" },
  { key: "quote_for_cage", label: "Quoting for CAGE (if different)", placeholder: "Same as yours" },
  {
    key: "business_code",
    label: "Business size and type",
    options: [["B", "Small business"], ["M", "Small disadvantaged business"], ["A", "Large / other business"], ["C", "Nonprofit"], ["E", "Educational institution"], ["F", "HBCU"], ["G", "JWOD nonprofit agency"], ["P", "Minority institution"], ["X", "Intragovernmental"]],
  },
  { key: "manufacturer_dealer", label: "You are a", options: [["DD", "Dealer"], ["MM", "Manufacturer"], ["QD", "Qualified supplier list dealer"], ["QM", "Qualified supplier list manufacturer"]] },
  {
    key: "end_product",
    label: "Buy American end product",
    options: [["D", "Domestic end products"], ["Q", "Qualifying country"], ["QA", "Qualifying country (FTA, not CA/AU)"], ["QE", "Qualifying country (FTA alt.)"], ["N", "Free Trade Agreement country"], ["C", "Canadian"], ["NQ", "Non-qualifying country"], ["O", "Other foreign"]],
  },
  { key: "end_product_country", label: "End product country (2 letters)", placeholder: "Only for qualifying / FTA countries" },
  { key: "affirmative_action", label: "Affirmative action program", options: [["Y6", "Developed and on file"], ["N6", "Not developed / not on file"], ["NH", "No previous contracts subject to it"], ["NA", "Not applicable"]] },
  { key: "previous_contracts", label: "Previous contracts and compliance reports", options: [["Y4", "Participated and filed"], ["Y5", "Participated, not filed"], ["N4", "Not participated"], ["NA", "Not applicable"]] },
  { key: "adr", label: "Alternate dispute resolution (DLAD 5452.233-9001)", options: [["A", "Agree"], ["B", "Do not agree"]] },
  { key: "hazmat", label: "Hazardous material delivered", options: [["N", "No"], ["Y", "Yes"]] },
  { key: "material", label: "Material offered", options: [["0", "New"], ["1", "Used"], ["2", "Reconditioned"], ["3", "Remanufactured"], ["4", "Unused former government surplus"]] },
  { key: "child_labor", label: "Forced or indentured child labor (FAR 52.222-18)", options: [["N", "No"], ["U", "May supply, not aware of any use"], ["Y", "Yes"]] },
  { key: "discount_terms", label: "Prompt payment discount", options: [["1", "Net 30"], ["10", "2% 10 days"], ["3", "1/2% 20 days"], ["6", "1/2% 10 days"], ["8", "1/4% 20 days"]] },
  { key: "days_valid", label: "Days your quote is valid", placeholder: "90" },
];

/** The broker's company-level answers for the DIBBS batch quote file (saved with the other settings). */
function DibbsProfile({ value, onChange }: { value: Profile | null; onChange: (v: Profile) => void }) {
  const p = value ?? {};
  const put = (k: string, v: string) => onChange({ ...p, [k]: v });
  return (
    <Card className="lg:col-span-2" data-testid="dibbs-profile">
      <CardHeader>
        <CardTitle>DIBBS quoting profile</CardTitle>
        <CardDescription>
          Your answers to the questions DIBBS asks on every quote. They fill in the batch quote file you export from the lines list
          and upload on DIBBS yourself. You remain responsible for them: check each one, nothing here is a default.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {PROFILE_FIELDS.map((f) => (
          <div key={f.key} className="grid gap-1.5">
            <Label htmlFor={`dibbs-${f.key}`}>{f.label}</Label>
            {f.options ? (
              <NativeSelect id={`dibbs-${f.key}`} className="h-8 text-xs" value={p[f.key] ?? ""} onChange={(e) => put(f.key, e.target.value)}>
                <option value="">Choose…</option>
                {f.options.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <Input
                id={`dibbs-${f.key}`}
                className="h-8 text-xs uppercase"
                value={p[f.key] ?? ""}
                placeholder={f.placeholder}
                onChange={(e) => put(f.key, e.target.value.toUpperCase())}
              />
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Personal preferences (saved immediately, per user). */
function Notifications() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const save = useMutation({
    mutationFn: async (email_digest: boolean) => unwrap(await api.PUT("/api/auth/me/preferences", { body: { email_digest } })),
    onSuccess: (data) => qc.setQueryData(["me"], data),
  });
  if (!me) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Your personal email preferences.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Daily digest email
            <span className="block text-xs text-muted-foreground">
              Weekday mornings: the most profitable new lines, bid-worthy lines closing within two days, and quotes waiting for review.
            </span>
          </span>
          <Switch
            checked={me.user.email_digest ?? true}
            onCheckedChange={(v) => save.mutate(v)}
            disabled={save.isPending}
            aria-label="Daily digest email"
          />
        </label>
        <FormError message={save.error ? errorMessage(save.error) : null} />
      </CardContent>
    </Card>
  );
}
