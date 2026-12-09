"""Demo workspace helpers.

The public demo shows real DIBBS data only. Nothing here invents suppliers or quotes (the old refresher that did was
removed; services/purge_dummy.py deletes what it left behind).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import EmailMessage, QuoteRequest, SupplierQuote


def switch_demo_watchlists(db: Session) -> dict[int, list[str]]:
    """Demo orgs still watching the legacy fastener classes move to the weapon-system catalog (once: a demo org already
    on any other class is left alone). The narrow fastener niche becomes the narrow weapons niche. Returns the new
    watchlist per switched org; the caller loads the new classes' RFQs and history."""
    from app.config import DEFAULT_FSC_WATCHLIST, DEMO_MAX_LINE_VALUE, DEMO_NICHE_WATCHLIST, LEGACY_FSC_WATCHLIST
    from app.models import Organization, OrgSettings

    legacy = set(LEGACY_FSC_WATCHLIST)
    out: dict[int, list[str]] = {}
    for org in db.execute(select(Organization).where(Organization.plan == "demo")).scalars():
        s = db.get(OrgSettings, org.id)
        current = set(s.fsc_watchlist or []) if s else set()
        if not current or not current <= legacy:
            continue
        s.fsc_watchlist = list(DEFAULT_FSC_WATCHLIST if current == legacy else DEMO_NICHE_WATCHLIST)
        if s.max_line_value is not None and s.max_line_value < DEMO_MAX_LINE_VALUE:
            s.max_line_value = DEMO_MAX_LINE_VALUE
        out[org.id] = list(s.fsc_watchlist)
    db.flush()
    return out


def backdate_thread(db: Session, qr: QuoteRequest, sent_at: datetime, replied_at: datetime | None) -> None:
    """Simulated threads happen in one instant: give the RFQ email its send time and the reply a later one, so the
    request header, the thread and the parsed quote tell the same story."""
    db.flush()
    db.execute(update(EmailMessage).where(EmailMessage.quote_request_id == qr.id, EmailMessage.direction == "outbound")
               .values(created_at=sent_at))
    if replied_at is not None:
        db.execute(update(EmailMessage).where(EmailMessage.quote_request_id == qr.id, EmailMessage.direction == "inbound")
                   .values(created_at=replied_at))
        db.execute(update(SupplierQuote).where(SupplierQuote.quote_request_id == qr.id).values(parsed_at=replied_at))
