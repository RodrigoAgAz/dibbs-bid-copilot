"""Item names: DLA's daily index sometimes names a line after a clause instead of the part."""

from __future__ import annotations

import re

# "CONTRACTOR FIRST ARTIC", "GOVERNMENT FIRST ARTIC", "PRODUCTION LOT TESTING": the index's 21-character name field
# holds the title of a first-article or lot-testing clause, not what DLA is buying.
_PLACEHOLDER = re.compile(r"FIRST ARTIC|LOT TEST", re.I)


def contract_base(contract: str | None) -> str:
    """"SPE7L127P0942P00001" (a modification) -> "SPE7L127P0942": a modification is the same award, not a new one."""
    c = (contract or "").strip().upper()
    return c[:13] if len(c) == 19 and c[13] == "P" and c[14:].isdigit() else c


def is_placeholder_name(name: str | None) -> bool:
    return bool(name and _PLACEHOLDER.search(name))


def better_name(current: str | None, candidate: str | None) -> str | None:
    """The name to keep: a real name beats a placeholder; between two of the same kind, the longer one."""
    if not candidate:
        return current
    if not current:
        return candidate
    if is_placeholder_name(current) != is_placeholder_name(candidate):
        return current if is_placeholder_name(candidate) else candidate
    return candidate if len(candidate) > len(current) else current


def repair_placeholder_names(db) -> dict:
    """Open lines still named after a clause: take the part's real name if one is known, otherwise have the next
    ingest fetch the solicitation's PDF again (its section B names the part). Each solicitation is re-fetched once."""
    from sqlalchemy import or_, select

    from app.core.timeutil import today_et
    from app.models import NsnItem, Solicitation, SolicitationLine

    rows = db.execute(
        select(SolicitationLine, Solicitation)
        .join(Solicitation)
        .where(
            Solicitation.return_by_date >= today_et(),
            or_(SolicitationLine.nomenclature.ilike("%FIRST ARTIC%"), SolicitationLine.nomenclature.ilike("%LOT TEST%")),
        )
    ).all()
    fixed = refetch = 0
    for ln, sol in rows:
        item = db.get(NsnItem, ln.nsn)
        if item is not None and item.nomenclature and not is_placeholder_name(item.nomenclature):
            ln.nomenclature = item.nomenclature
            fixed += 1
            continue
        raw = dict(sol.raw_json or {})
        if not raw.get("names_refetch"):
            raw["names_refetch"] = True
            sol.raw_json = raw
            sol.details_fetched_at = None
            refetch += 1
    db.flush()
    return {k: v for k, v in {"renamed": fixed, "pdf_refetch": refetch}.items() if v}
