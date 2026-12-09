"""TEMPORARY: read-only audit of the live award_history table (is the price data correct?).

Run by .github/workflows/audit-award-history.yml with DATABASE_URL from the DATABASE_PUBLIC_URL secret.
The database session is opened READ ONLY: nothing is written. Part 2 re-downloads a small sample of RFQ PDFs
from DIBBS (1 request/second, the app's own connector) and compares them with what the database holds.

Prints a markdown report (also written to award_audit.md and the job summary). Delete with the workflow.
"""

from __future__ import annotations

import os
import re
import sys
from datetime import date, timedelta
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(REPO / "backend"), str(REPO / "ml")]
url = os.environ.get("DATABASE_URL", "")
if not url.startswith(("postgres://", "postgresql")):
    sys.exit("The DATABASE_PUBLIC_URL secret is missing. Add it in Settings > Secrets and variables > Actions.")
if ".railway.internal" in url:
    sys.exit("The secret holds Railway's internal URL; use DATABASE_PUBLIC_URL (the *.proxy.rlwy.net one).")
for prefix in ("postgres://", "postgresql://"):
    if url.startswith(prefix):
        url = "postgresql+psycopg://" + url[len(prefix):]

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

CATALOG = ["2530", "1005", "1010", "1055", "5855"]
RELIABLE = ("rfq_pdf_history", "award_pdf")
DERIVED = ("award_listing", "record_page")
TODAY = date.today()
PDF_SAMPLE = int(os.environ.get("AUDIT_PDF_SAMPLE", "40"))

engine = create_engine(url, connect_args={"options": "-c default_transaction_read_only=on"})
out: list[str] = []


def say(s: str = "") -> None:
    out.append(s)
    print(s, flush=True)


def table(df: pd.DataFrame, floatfmt: str = "{:,.2f}") -> None:
    if df.empty:
        say("_(none)_")
        return
    cols = list(df.columns)
    say("| " + " | ".join(str(c) for c in cols) + " |")
    say("|" + "---|" * len(cols))
    for _, r in df.iterrows():
        cells = []
        for c in cols:
            v = r[c]
            if isinstance(v, float):
                cells.append(floatfmt.format(v) if pd.notna(v) else "")
            elif isinstance(v, int):
                cells.append(f"{v:,}")
            else:
                cells.append(str(v))
        say("| " + " | ".join(cells) + " |")
    say()


def pct(a: float, b: float) -> str:
    return f"{100 * a / b:.1f}%" if b else "n/a"


with engine.connect() as conn:
    conn.execute(text("SET TRANSACTION READ ONLY"))
    aw = pd.read_sql(text(
        "SELECT id, nsn, award_date, contract_number, awardee_cage, quantity, unit_of_issue, unit_price, "
        "total_value, solicitation_number, source, created_at FROM award_history"), conn)
    appr = pd.read_sql(text("SELECT DISTINCT nsn, cage_code FROM approved_sources"), conn)
    sols = pd.read_sql(text(
        "SELECT s.solicitation_number, s.type_code, s.issue_date, s.return_by_date, s.details_fetched_at, "
        "l.nsn FROM solicitations s JOIN solicitation_lines l ON l.solicitation_id = s.id"), conn)
    runs = pd.read_sql(text(
        "SELECT id, created_at, model_type, test_window, is_active, metrics FROM model_runs ORDER BY id DESC LIMIT 6"),
        conn)

aw["award_date"] = pd.to_datetime(aw["award_date"])
aw["created_at"] = pd.to_datetime(aw["created_at"], utc=True)
aw["fsc"] = aw["nsn"].str[:4]
real = aw[aw["source"] != "synthetic"].copy()


def contract_base(c: str) -> str:
    """One award, one key: drop a modification suffix (SPE4A626F341F + P00001) and keep the order number of a
    contract + delivery order pair (SPE4AX20D9412 + SPE4A226F1602)."""
    c = (c or "").replace("-", "").replace(" ", "").upper()
    if m := re.fullmatch(r"(.{13})P\d{5}", c):
        return m.group(1)
    if len(c) == 26:
        return c[13:]
    return c


real["cbase"] = real["contract_number"].map(contract_base)

say(f"# Award history audit ({TODAY})")
say()
say("Read-only. Public DIBBS award data only; no tenant data is read.")
say()

# ---------------------------------------------------------------- 1. inventory
say("## 1. What is in the table")
say()
say(f"Total rows {len(aw):,}; real (non-synthetic) {len(real):,}; distinct NSNs (real) {real['nsn'].nunique():,}; "
    f"award dates {real['award_date'].min():%Y-%m-%d} .. {real['award_date'].max():%Y-%m-%d}.")
say()
by_src = real.groupby("source").agg(rows=("id", "size"), nsns=("nsn", "nunique"),
                                    first=("award_date", "min"), last=("award_date", "max")).reset_index()
by_src["first"] = by_src["first"].dt.strftime("%Y-%m-%d")
by_src["last"] = by_src["last"].dt.strftime("%Y-%m-%d")
table(by_src)

real["catalog"] = real["fsc"].isin(CATALOG)
say(f"Catalog classes ({', '.join(CATALOG)}): {int(real['catalog'].sum()):,} rows "
    f"({pct(real['catalog'].sum(), len(real))}); everything else (mostly the old fastener classes): "
    f"{int((~real['catalog']).sum()):,}.")
say()
since = pd.Timestamp("2026-11-18", tz="UTC")
cat = real[real["catalog"]]
per_fsc = cat.groupby("fsc").agg(
    rows=("id", "size"), nsns=("nsn", "nunique"),
    verified=("source", lambda s: int(s.isin(RELIABLE).sum())),
    added_since_nov18=("created_at", lambda s: int((s >= since).sum())),
    last_award=("award_date", "max")).reindex(CATALOG).reset_index()
nsn_counts = cat[cat["source"].isin(RELIABLE)].groupby(["fsc", "nsn"]).size()
three_plus = (nsn_counts >= 3).groupby(level="fsc").sum() if len(nsn_counts) else pd.Series(dtype=int)
per_fsc["nsns_3plus_verified"] = [int(three_plus.get(f, 0)) for f in per_fsc["fsc"]]
per_fsc["last_award"] = per_fsc["last_award"].dt.strftime("%Y-%m-%d").fillna("none")
for c in ("rows", "nsns", "verified", "added_since_nov18"):
    per_fsc[c] = per_fsc[c].fillna(0).astype(int)
table(per_fsc)
say("`added_since_nov18` > 0 means the catalog backfill queued on 2026-11-18 actually ran.")
say()
if not runs.empty:
    say("Latest model runs (pinball loss on each run's own test window, lower is better; coverage = share of "
        "winning prices inside the 80% range):")
    say()
    mrows = []
    for r in runs.itertuples():
        m = r.metrics or {}
        mod, base = m.get("model") or {}, m.get("baseline") or {}
        cm, cb = mod.get("catalog") or {}, base.get("catalog") or {}
        mrows.append({
            "run": r.id, "created": str(r.created_at)[:10], "active": "yes" if r.is_active else "",
            "code": m.get("model_code_version", r.model_type), "test window": r.test_window,
            "test rows": (m.get("rows") or {}).get("test", ""),
            "pinball model / baseline": f"{mod.get('pinball_mean', float('nan')):.4f} / "
                                        f"{base.get('pinball_mean', float('nan')):.4f}",
            "80% cov": f"{mod.get('coverage_80', float('nan')):.0%}",
            "catalog rows": cm.get("n", ""),
            "catalog pinball model / baseline": (f"{cm['pinball_mean']:.4f} / {cb.get('pinball_mean', float('nan')):.4f}"
                                                 if cm else "not scored"),
            "catalog 80% cov": f"{cm['coverage_80']:.0%}" if cm.get("coverage_80") is not None else "",
        })
    table(pd.DataFrame(mrows))
    for r in runs.itertuples():
        if r.is_active:
            byf = ((r.metrics or {}).get("model") or {}).get("by_fsc") or {}
            bbf = ((r.metrics or {}).get("baseline") or {}).get("by_fsc") or {}
            if byf:
                say("Active run, per catalog class:")
                table(pd.DataFrame([{"fsc": f, "test rows": v.get("n"),
                                     "pinball model": v.get("pinball_mean"),
                                     "pinball baseline": (bbf.get(f) or {}).get("pinball_mean"),
                                     "80% cov": v.get("coverage_80")} for f, v in byf.items()]), "{:,.4f}")

# ---------------------------------------------------------------- 2. basic validity
say("## 2. Basic validity (real rows)")
say()
checks = {
    "unit price <= 0": real["unit_price"] <= 0,
    "quantity <= 0": real["quantity"] <= 0,
    "NSN not 13 characters": real["nsn"].str.len() != 13,
    "award date in the future": real["award_date"].dt.date > TODAY,
    "award date before 1990": real["award_date"].dt.year < 1990,
    "unit price > $1,000,000": real["unit_price"] > 1_000_000,
    "unit price < $0.01": real["unit_price"] < 0.01,
    "total != unit x qty (>1%)": (real["total_value"].notna()
                                  & ((real["unit_price"] * real["quantity"] - real["total_value"]).abs()
                                     > 0.01 * real["total_value"].abs() + 0.02)),
    "no awardee CAGE": real["awardee_cage"].isna() | (real["awardee_cage"] == ""),
    "no unit of issue": real["unit_of_issue"].isna(),
}
rows = [{"check": k, "rows": int(v.sum()), "share": pct(v.sum(), len(real)),
         "catalog rows": int((v & real["catalog"]).sum())} for k, v in checks.items()]
table(pd.DataFrame(rows))

# record_page rows fall back to date.today() when the page has no award date
rp = real[real["source"] == "record_page"]
same_day = rp["award_date"].dt.date == rp["created_at"].dt.tz_convert("America/New_York").dt.date
say(f"record_page rows whose award date equals the day they were stored (possible `date.today()` fallback in "
    f"`apply_record`): {int(same_day.sum()):,} of {len(rp):,}.")
say()

# ---------------------------------------------------------------- 3. duplicates
say("## 3. Duplicates: one award stored more than once")
say()
say("The unique key is (NSN, contract, award date, quantity). The same award can arrive from the RFQ-PDF history "
    "(awarded quantity), the award PDF (awarded quantity) and the award listing (*requested* quantity), so a "
    "quantity difference or a date a day off creates a second row.")
say()
k = real.groupby(["nsn", "cbase"])
multi = real[k["id"].transform("size") > 1].copy()
multi["span_days"] = multi.groupby(["nsn", "cbase"])["award_date"].transform(lambda s: (s.max() - s.min()).days)
multi["n_sources"] = multi.groupby(["nsn", "cbase"])["source"].transform("nunique")
multi["n_spellings"] = multi.groupby(["nsn", "cbase"])["contract_number"].transform("nunique")
same_contract_same_day = real.duplicated(["nsn", "contract_number", "award_date"], keep=False)
cross_src = multi[(multi["n_sources"] > 1) & (multi["span_days"] <= 7)]
spell = multi[(multi["n_spellings"] > 1) & (multi["span_days"] <= 30)]
say(f"- Same NSN + contract + date, different quantity: {int(same_contract_same_day.sum()):,} rows "
    f"in {real[same_contract_same_day].groupby(['nsn', 'contract_number', 'award_date']).ngroups:,} groups.")
say(f"- Same NSN + contract from two or more sources within 7 days: {len(cross_src):,} rows in "
    f"{cross_src.groupby(['nsn', 'cbase']).ngroups:,} groups. Training sees these as separate awards.")
say(f"- Same award under two spellings of its contract number (with/without a P0000x modification suffix, or "
    f"contract + order vs order alone), within 30 days: {len(spell):,} rows in "
    f"{spell.groupby(['nsn', 'cbase']).ngroups:,} groups.")
say(f"- Same NSN + contract on dates further apart (delivery orders on a long-term contract are legitimate): "
    f"{len(multi[multi['span_days'] > 7]):,} rows.")
say()
# Contract number formats: hyphens/spaces would defeat the unique key
fmt = real["contract_number"].fillna("")
say(f"Contract numbers with a modification suffix (P0000x): {int(fmt.str.fullmatch(r'.{13}P[0-9]{5}').sum()):,}; "
    f"containing a hyphen or space: {int(fmt.str.contains(r'[- ]').sum()):,}; "
    f"length distribution: {fmt.str.len().value_counts().sort_index().to_dict()}.")
say()

# ---------------------------------------------------------------- 4. cross-source agreement
say("## 4. Do independent sources agree on the price of the same award?")
say()
say("Where an award exists both in the RFQ-PDF history and in another source (same NSN + contract, dates within "
    "7 days), the two unit prices were parsed from different documents. Agreement is the best internal evidence "
    "that the parsing is right.")
say()
ref = real[real["source"] == "rfq_pdf_history"][["nsn", "cbase", "award_date", "unit_price", "quantity"]]
pairs_out = []
bad_award_pdf = pd.DataFrame()
for other in ("award_pdf", "award_listing", "record_page"):
    o = real[real["source"] == other][["nsn", "cbase", "contract_number", "award_date", "unit_price", "quantity",
                                         "fsc"]]
    m = o.merge(ref, on=["nsn", "cbase"], suffixes=("", "_hist"))
    m = m[(m["award_date"] - m["award_date_hist"]).abs() <= pd.Timedelta(days=7)]
    m = m.drop_duplicates(["nsn", "cbase", "award_date"])
    if m.empty:
        pairs_out.append({"source vs rfq_pdf_history": other, "pairs": 0})
        continue
    r = m["unit_price"] / m["unit_price_hist"]
    pairs_out.append({
        "source vs rfq_pdf_history": other, "pairs": len(m),
        "price within 1%": pct((r.sub(1).abs() <= 0.01).sum(), len(m)),
        "within 10%": pct((r.sub(1).abs() <= 0.10).sum(), len(m)),
        "off by >2x": pct(((r > 2) | (r < 0.5)).sum(), len(m)),
        "same quantity": pct((m["quantity"] == m["quantity_hist"]).sum(), len(m)),
        "catalog pairs": int(m["fsc"].isin(CATALOG).sum()),
    })
    if other == "award_pdf":
        bad = m.assign(ratio=r)[(r > 1.1) | (r < 1 / 1.1)]
        bad_award_pdf = bad.assign(dev=np.log(bad["ratio"]).abs()).sort_values("dev", ascending=False).head(15)
table(pd.DataFrame(pairs_out))
if not bad_award_pdf.empty:
    say("Largest award-PDF vs RFQ-PDF disagreements:")
    bad_award_pdf = bad_award_pdf.assign(award_date=bad_award_pdf["award_date"].dt.strftime("%Y-%m-%d"))
    table(bad_award_pdf[["nsn", "contract_number", "award_date", "quantity", "unit_price", "quantity_hist",
                         "unit_price_hist", "ratio"]])

# ---------------------------------------------------------------- 5. within-NSN outliers
say("## 5. Verified prices that disagree with the rest of their own part's history")
say()
say("The training filter only checks *derived* prices against the NSN median. Verified rows (RFQ-PDF history, award "
    "PDF) are never checked. A verified price far from the other verified prices for the same NSN is either a real "
    "price change (unit of issue changed, a kit vs a single part) or a parsing error. Both hurt the model.")
say()
ver = real[real["source"].isin(RELIABLE)].copy()
ver = ver.drop_duplicates(["nsn", "contract_number", "award_date", "unit_price"])
g = ver.groupby("nsn")["unit_price"]
ver["n_nsn"] = g.transform("size")
ver["nsn_median"] = g.transform("median")
ver["ratio"] = ver["unit_price"] / ver["nsn_median"]
v3 = ver[ver["n_nsn"] >= 3]
rows = []
for label, sub in (("all", v3), ("catalog", v3[v3["fsc"].isin(CATALOG)])):
    n = len(sub)
    rows.append({"rows (NSNs with 3+ verified)": label, "n": n,
                 ">3x or <1/3 median": pct(((sub["ratio"] > 3) | (sub["ratio"] < 1 / 3)).sum(), n),
                 ">10x or <1/10": pct(((sub["ratio"] > 10) | (sub["ratio"] < 0.1)).sum(), n),
                 "NSNs with a 10x spread": int(sub.groupby("nsn")["unit_price"].agg(lambda s: s.max() / s.min() >= 10)
                                               .sum())})
table(pd.DataFrame(rows))
worst = v3.assign(dev=np.log(v3["ratio"]).abs()).sort_values("dev", ascending=False)
worst = worst.head(20).assign(award_date=lambda d: d["award_date"].dt.strftime("%Y-%m-%d"))
say("Twenty most extreme verified rows (check a few by hand on DIBBS):")
table(worst[["nsn", "contract_number", "award_date", "quantity", "unit_price", "nsn_median", "ratio", "source"]])

# ---------------------------------------------------------------- 6. what training actually uses
say("## 6. What the training filter keeps")
say()
from app.services.data_quality import filter_awards  # noqa: E402

kept, counts = filter_awards(real[(real["unit_price"] > 0) & (real["quantity"] > 0)])
say(f"Filter counts (all classes): {counts}.")
kc = kept[kept["fsc"].isin(CATALOG)]
say(f"Catalog classes after the filter: {len(kc):,} rows, {kc['nsn'].nunique():,} NSNs; per class: "
    f"{kc.groupby('fsc').size().reindex(CATALOG).fillna(0).astype(int).to_dict()}.")
say()

# ---------------------------------------------------------------- 7. who wins the catalog parts
say("## 7. Can a broker win these parts? (catalog classes, last 3 years)")
say()
say("An award won by a CAGE that is an approved source for that NSN is treated as won by the manufacturer. "
    "Everyone else is a reseller or distributor, the position your customers are in. NSNs with no approved-source "
    "list on file are counted separately.")
say()
recent = kept[(kept["fsc"].isin(CATALOG)) & (kept["award_date"] >= pd.Timestamp(TODAY - timedelta(days=3 * 365)))]
recent = recent.drop_duplicates(["nsn", "contract_number", "award_date"])
appr_set = set(zip(appr["nsn"], appr["cage_code"], strict=False))
has_list = set(appr["nsn"])
recent = recent.assign(
    listed=recent["nsn"].isin(has_list),
    mfr=[(n, c) in appr_set for n, c in zip(recent["nsn"], recent["awardee_cage"], strict=False)])
rows = []
for f in CATALOG:
    s = recent[recent["fsc"] == f]
    sl = s[s["listed"]]
    top = s["awardee_cage"].value_counts()
    rows.append({"fsc": f, "awards": len(s), "with approved-source list": len(sl),
                 "won by approved source": pct(sl["mfr"].sum(), len(sl)),
                 "won by others (resellers)": pct((~sl["mfr"]).sum(), len(sl)),
                 "distinct winners": s["awardee_cage"].nunique(),
                 "top-3 winner share": pct(top.head(3).sum(), len(s))})
table(pd.DataFrame(rows))

# ---------------------------------------------------------------- 8. re-check against DIBBS itself
say("## 8. Spot check against DIBBS: re-download RFQ PDFs and compare")
say()
pdf_sols = sols[(sols["nsn"].str[:4].isin(CATALOG)) & sols["details_fetched_at"].notna()
                & sols["type_code"].isin(["T", "U"]) & ~sols["solicitation_number"].str.startswith("SPEZZ")]
pdf_sols = pdf_sols[pd.to_datetime(pdf_sols["issue_date"]) >= pd.Timestamp(TODAY - timedelta(days=45))]
pdf_sols = pdf_sols.drop_duplicates("solicitation_number")
sample = pdf_sols.sample(min(PDF_SAMPLE, len(pdf_sols)), random_state=7) if len(pdf_sols) else pdf_sols
say(f"{len(pdf_sols):,} catalog T/U solicitations issued in the last 45 days with a parsed PDF; sampling "
    f"{len(sample)}.")
say()
if len(sample):
    from app.connectors.dibbs import LiveDibbsSource
    from app.connectors.parsers.dibbs_pdf import HIST_HDR, parse_rfq_pdf_text, pdf_to_text

    loose = re.compile(r"^[0-9A-Z]{5} \S+.*\d{8}")
    src = LiveDibbsSource()
    db_keys = {(r.nsn, r.contract_number, r.award_date.date(), float(r.quantity)): r.unit_price
               for r in real[real["source"] == "rfq_pdf_history"].itertuples()}
    tot = dict(pdfs=0, fetched=0, rows=0, in_db=0, price_match=0, missing=0, price_diff=0, loose=0, strict=0)
    problems = []
    for sn in sample["solicitation_number"]:
        tot["pdfs"] += 1
        try:
            data = src.rfq_pdf(sn)
        except Exception as exc:  # noqa: BLE001
            problems.append(f"{sn}: fetch failed ({type(exc).__name__})")
            continue
        if not data:
            problems.append(f"{sn}: PDF no longer online")
            continue
        tot["fetched"] += 1
        txt = pdf_to_text(data)
        parsed = parse_rfq_pdf_text(txt)
        in_hist = False
        for ln in (x.strip() for x in txt.splitlines()):
            if HIST_HDR.match(ln):
                in_hist = True
            elif in_hist and loose.match(ln):
                tot["loose"] += 1
        tot["strict"] += len(parsed.history)
        for h in parsed.history:
            tot["rows"] += 1
            key = (h.nsn, h.contract_number, h.award_date, float(h.quantity))
            if key not in db_keys:
                tot["missing"] += 1
                if len(problems) < 25:
                    problems.append(f"{sn}: {h.nsn} {h.contract_number} {h.award_date} qty {h.quantity} "
                                    f"${h.unit_price} is in the PDF but not in the database")
                continue
            tot["in_db"] += 1
            if abs(db_keys[key] - h.unit_price) <= 0.005 + 1e-6 * h.unit_price:
                tot["price_match"] += 1
            else:
                tot["price_diff"] += 1
                problems.append(f"{sn}: {h.contract_number} PDF ${h.unit_price} vs DB ${db_keys[key]}")
    say(f"- PDFs fetched: {tot['fetched']} of {tot['pdfs']}.")
    say(f"- History rows in those PDFs: {tot['rows']:,}; found in the database: {tot['in_db']:,} "
        f"({pct(tot['in_db'], tot['rows'])}); same unit price: {tot['price_match']:,} "
        f"({pct(tot['price_match'], tot['in_db'])}); missing from the database: {tot['missing']:,}.")
    say(f"- Parser recall: lines in the history blocks that look like an award row: {tot['loose']:,}; "
        f"parsed by the strict pattern: {tot['strict']:,} (a gap means rows are silently dropped).")
    say()
    if problems:
        say("Details:")
        for p in problems[:40]:
            say(f"- {p}")
        say()

Path(REPO / "award_audit.md").write_text("\n".join(out) + "\n", encoding="utf-8")
if os.environ.get("GITHUB_STEP_SUMMARY"):
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as fh:
        fh.write("\n".join(out) + "\n")
