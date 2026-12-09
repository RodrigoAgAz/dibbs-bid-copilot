"""DIBBS batch quote file: the broker's bids in the 121-column layout DIBBS accepts for batch quoting.

The app never submits anything. This builds the file; the broker logs into DIBBS, uploads it and submits there,
making the representations themselves. DIBBS validates the file on upload and names any row it rejects.

Each row starts from DIBBS's own pre-filled row for the line (the bqYYMMDD.txt file posted with the RFQ: the RFQ
columns are filled in, the vendor columns are blank), then adds:
  * the broker's company-level answers from Settings (CAGE, business size, the standard representations), and
  * the line's price (the broker's recorded bid, else the recommended bid), delivery days and the approved source.
Column numbers are 1-based as in DIBBS's BatchFormat.aspx (fixture tests/fixtures/dibbs/rfq_dates/batch_quote_format.html).
"""
from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.connectors.dibbs import get_dibbs_source
from app.connectors.parsers.dibbs_files import parse_bq_zip
from app.models.dibbs import ApprovedSource, Solicitation, SolicitationLine
from app.models.pricing import Recommendation

N_COLS = 121

# The broker's company-level answers. Required ones are legal representations or facts only the broker knows,
# so they are never defaulted.
PROFILE_FIELDS: dict[str, dict] = {
    "quoter_cage": {"col": 6, "required": True},
    "quote_for_cage": {"col": 7, "required": False},  # defaults to the quoter CAGE
    "business_code": {"col": 13, "required": True, "codes": ["A", "B", "C", "E", "F", "G", "M", "P", "X"]},
    "affirmative_action": {"col": 21, "required": True, "codes": ["Y6", "N6", "NH", "NA"]},
    "previous_contracts": {"col": 22, "required": True, "codes": ["Y4", "Y5", "N4", "NA"]},
    "adr": {"col": 23, "required": True, "codes": ["A", "B"]},
    "discount_terms": {"col": 25, "required": False, "default": "1", "codes": ["1", "10", "3", "6", "8"]},
    "days_valid": {"col": 27, "required": False, "default": "90"},
    "meets_packaging": {"col": 28, "required": False, "default": "Y", "codes": ["Y", "N"]},
    "hazmat": {"col": 65, "required": True, "codes": ["N", "Y"]},
    "material": {"col": 67, "required": True, "codes": ["0", "1", "2", "3", "4"]},
    "end_product": {"col": 70, "required": True, "codes": ["D", "Q", "NQ", "N", "QA", "QE", "C", "O"]},
    "end_product_country": {"col": 72, "required": False},
    "manufacturer_dealer": {"col": 102, "required": True, "codes": ["DD", "MM", "QD", "QM"]},
    "child_labor": {"col": 120, "required": True, "codes": ["N", "U", "Y"]},
}


class ExportError(ValueError):
    pass


@dataclass
class Export:
    filename: str
    content: str
    lines: int
    warnings: list[str] = field(default_factory=list)


def missing_profile_fields(profile: dict | None) -> list[str]:
    p = profile or {}
    return [k for k, f in PROFILE_FIELDS.items() if f["required"] and not str(p.get(k) or "").strip()]


def clean_profile(raw: dict) -> dict:
    """Keep known fields, upper-case codes, check them against DIBBS's code lists."""
    out: dict = {}
    for k, f in PROFILE_FIELDS.items():
        v = str(raw.get(k) or "").strip().upper()
        if not v:
            continue
        if "codes" in f and v not in f["codes"]:
            raise ExportError(f"{k}: {v!r} is not a DIBBS code ({', '.join(f['codes'])})")
        if k in ("quoter_cage", "quote_for_cage") and (len(v) != 5 or not v.isalnum()):
            raise ExportError(f"{k}: a CAGE code is 5 letters or digits")
        if k == "days_valid" and not v.isdigit():
            raise ExportError("days_valid: a whole number of days")
        out[k] = v
    return out


def _base_row(sol: Solicitation, line: SolicitationLine) -> list[str] | None:
    """DIBBS's pre-filled row for this line: stored at ingest, else re-read from that posting date's bq file."""
    raw = sol.raw_json or {}
    row = (raw.get("bq_rows") or {}).get(line.purchase_request or "")
    if row:
        return list(row)
    dates = sorted({x.get("post_date") for x in raw.get("index", []) if x.get("pr") == line.purchase_request and x.get("post_date")})
    src = get_dibbs_source()
    for d in reversed(dates):
        data = src.batch_quote(date.fromisoformat(d))
        if not data:
            continue
        rows, _ = parse_bq_zip(data)
        for r in rows:
            if r.solicitation_number == sol.solicitation_number and r.purchase_request == line.purchase_request:
                return list(r.raw)
    return None


def _money(x: float) -> str:
    return f"{x:.2f}"


def build_batch_file(db: Session, organization_id: int, profile: dict | None, line_ids: list[int]) -> Export:
    missing = missing_profile_fields(profile)
    if missing:
        raise ExportError("Fill in your DIBBS quoting profile in Settings first: " + ", ".join(missing))
    p = dict(profile or {})
    for k, f in PROFILE_FIELDS.items():
        if not p.get(k) and "default" in f:
            p[k] = f["default"]
    if not p.get("quote_for_cage"):
        p["quote_for_cage"] = p["quoter_cage"]

    lines = db.execute(select(SolicitationLine).where(SolicitationLine.id.in_(line_ids))).scalars().all()
    recs = {
        r.solicitation_line_id: r
        for r in db.execute(
            select(Recommendation).where(
                Recommendation.organization_id == organization_id, Recommendation.solicitation_line_id.in_(line_ids)
            )
        ).scalars()
    }
    out = io.StringIO()
    writer = csv.writer(out, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
    warnings: list[str] = []
    written = 0
    for line in sorted(lines, key=lambda ln: (ln.solicitation.solicitation_number, ln.line_no)):
        sol = line.solicitation
        sn = sol.solicitation_number
        rec = recs.get(line.id)
        price = (rec.actual_bid if rec and rec.actual_bid else None) or (rec.recommended_bid if rec else None)
        if not price or (rec and rec.no_bid and not rec.actual_bid):
            warnings.append(f"{sn}: skipped, no bid price (record your bid on the line first)")
            continue
        base = _base_row(sol, line)
        if base is None:
            warnings.append(f"{sn}: skipped, DIBBS's batch row for this line could not be found")
            continue
        row = (base + [""] * N_COLS)[:N_COLS]

        def put(col: int, value: object, row: list[str] = row) -> None:
            row[col - 1] = "" if value is None else str(value)

        def get(col: int, row: list[str] = row) -> str:
            return row[col - 1].strip()

        put(6, p["quoter_cage"])
        put(7, p["quote_for_cage"])
        for k in ("business_code", "affirmative_action", "previous_contracts", "adr", "discount_terms",
                  "meets_packaging", "hazmat", "material", "end_product", "manufacturer_dealer", "child_labor"):
            put(PROFILE_FIELDS[k]["col"], p[k])
        days_valid = int(p["days_valid"])
        if get(2) == "I":
            days_valid = max(days_valid, 90)
        put(27, days_valid)
        put(24, "BI")  # bid without exception: the quote matches the RFQ as posted
        put(29, "NAP")
        put(72, p.get("end_product_country", "") if p["end_product"] in ("Q", "QA", "QE", "N", "C") else "")
        if get(68) != "I":
            put(73, "N")
        put(96, "0")
        put(97, "0")
        if get(2) in ("F", "P", ""):
            put(98, "N")
            put(100, "N")
        elif get(2) == "I":
            put(100, "N")
        put(50, _money(price))
        if not get(51):
            if line.delivery_days:
                put(51, line.delivery_days)
            else:
                warnings.append(f"{sn}: delivery days not on the RFQ; set them in the file before uploading")

        approved = db.execute(
            select(ApprovedSource).where(ApprovedSource.nsn == line.nsn).order_by(ApprovedSource.id)
        ).scalars().first()
        if p["manufacturer_dealer"] in ("DD", "QD"):
            if approved:
                put(103, approved.cage_code)
            else:
                warnings.append(f"{sn}: no approved source on file; enter the manufacturer's CAGE (column 103)")
        idi = get(105)
        if idi in ("P", "B", "N"):
            if approved:
                put(106, "1")  # exact product
                put(107, approved.cage_code)
                put(108, approved.part_number)
            else:
                warnings.append(f"{sn}: part-numbered item but no approved part number on file (columns 106-108)")
        if idi in ("D", "B", "Q"):
            put(110, "1")  # supplies in accordance with the cited specs/drawings
        if idi == "Q":
            warnings.append(f"{sn}: qualified-products item; fill the qualification columns (112-116) before uploading")
        if get(117) not in ("", "N"):
            warnings.append(f"{sn}: higher-level quality standard required; fill column 118 before uploading")
        writer.writerow(row)
        written += 1

    if not written:
        raise ExportError("No line could be exported. " + " ".join(warnings))
    return Export(filename=f"dibbs_batch_quote_{date.today():%Y%m%d}.txt", content=out.getvalue(), lines=written,
                  warnings=warnings)
