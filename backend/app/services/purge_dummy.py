"""Remove every made-up row from a live database: the original demo seed and the demo refresher's output.

Runs at container start (`cli bootstrap`) in live mode, so a deployment that began from `make seed` ends up with
real DIBBS data only. Idempotent: once the rows are gone each run deletes nothing.

What goes:
  * synthetic public data: SPEZZ* solicitations (their lines, predictions, recommendations, quotes cascade),
    award history / approved sources / companies with source 'synthetic', and NSN items only they referenced;
  * every demo organization except the one behind the public demo, with its accounts;
  * in the public demo workspace: all supplier contacts (fictional companies, example.com addresses), quote requests,
    supplier quotes, emails, call logs and the snapshots of recommendations built on them. Its recommendations are
    recomputed from real data by the engine refresh (recommendations.ENGINE_VERSION).
The workspace is renamed from the fictional "Atlas Federal Supply (demo)" and its placeholder CAGE is cleared.
"""
from __future__ import annotations

import logging
from datetime import UTC, datetime

from sqlalchemy import delete, func, select, union
from sqlalchemy.orm import Session

from app.models import (
    ApprovedSource,
    AwardHistory,
    CallLog,
    Company,
    EmailMessage,
    NsnItem,
    Organization,
    QuoteRequest,
    RecommendationSnapshot,
    Solicitation,
    SolicitationLine,
    SupplierContact,
)
from app.services.accounts import DEMO_VIEWER_ORG

log = logging.getLogger(__name__)

SYNTHETIC_PREFIX = "SPEZZ"
LEGACY_DEMO_ORG = "Atlas Federal Supply (demo)"
SEED_DEMO_CAGE = "9ZDM1"  # the seed's made-up CAGE for the public demo company
# The clean-up first went live on 9 Dec 2026 (UTC). Rows in the demo workspace from before then are the seed's
# made-up suppliers, quotes and emails; anything created since is real use and is never touched.
SEEDED_BEFORE = datetime(2026, 12, 9, 21, 0, tzinfo=UTC)


def _count(db: Session, model, *where) -> int:
    return db.execute(select(func.count()).select_from(model).where(*where)).scalar_one()


def purge_dummy_data(db: Session) -> dict[str, int]:
    out: dict[str, int] = {}

    # --- synthetic public data
    spezz = Solicitation.solicitation_number.like(f"{SYNTHETIC_PREFIX}%")
    candidate_nsns = set(
        db.execute(
            union(
                select(AwardHistory.nsn).where(AwardHistory.source == "synthetic"),
                select(SolicitationLine.nsn).join(Solicitation).where(spezz),
            )
        ).scalars()
    )
    out["solicitations"] = _count(db, Solicitation, spezz)
    db.execute(delete(Solicitation).where(spezz))  # core DELETE: the database cascades lines and what hangs off them
    for name, model in (("award_history", AwardHistory), ("approved_sources", ApprovedSource), ("companies", Company)):
        out[name] = _count(db, model, model.source == "synthetic")
        db.execute(delete(model).where(model.source == "synthetic"))
    if candidate_nsns:
        still_real = set(
            db.execute(
                union(
                    select(AwardHistory.nsn).where(AwardHistory.nsn.in_(candidate_nsns)),
                    select(SolicitationLine.nsn).where(SolicitationLine.nsn.in_(candidate_nsns)),
                    select(ApprovedSource.nsn).where(ApprovedSource.nsn.in_(candidate_nsns)),
                )
            ).scalars()
        )
        orphan = candidate_nsns - still_real
        out["nsn_items"] = _count(db, NsnItem, NsnItem.nsn.in_(orphan)) if orphan else 0
        if orphan:
            db.execute(delete(NsnItem).where(NsnItem.nsn.in_(orphan)))

    # --- demo organizations
    demo_orgs = db.execute(select(Organization).where(Organization.plan == "demo")).scalars().all()
    keep = next((o for o in demo_orgs if o.name in (DEMO_VIEWER_ORG, LEGACY_DEMO_ORG)), None)
    others = [o.id for o in demo_orgs if o is not keep]
    out["demo_orgs"] = len(others)
    if others:
        db.execute(delete(Organization).where(Organization.id.in_(others)))  # cascades users, contacts, quotes...
    if keep is not None:
        keep.name = DEMO_VIEWER_ORG
        if keep.cage_code == SEED_DEMO_CAGE:
            keep.cage_code = None
        org = keep.id
        # Only rows from before this clean-up first went live are the seed's made-up ones. Anything created in the
        # demo workspace since then is real use and stays.
        old = SEEDED_BEFORE
        out["supplier_contacts"] = _count(db, SupplierContact, SupplierContact.organization_id == org, SupplierContact.created_at < old)
        out["quote_requests"] = _count(db, QuoteRequest, QuoteRequest.organization_id == org, QuoteRequest.created_at < old)
        out["emails"] = _count(db, EmailMessage, EmailMessage.organization_id == org, EmailMessage.created_at < old)
        out["snapshots"] = _count(db, RecommendationSnapshot, RecommendationSnapshot.organization_id == org,
                                  RecommendationSnapshot.created_at < old)
        db.execute(delete(CallLog).where(CallLog.organization_id == org, CallLog.started_at < old))
        db.execute(delete(EmailMessage).where(EmailMessage.organization_id == org, EmailMessage.created_at < old))
        db.execute(delete(QuoteRequest).where(QuoteRequest.organization_id == org, QuoteRequest.created_at < old))  # cascades quotes
        db.execute(delete(SupplierContact).where(SupplierContact.organization_id == org, SupplierContact.created_at < old))
        db.execute(delete(RecommendationSnapshot).where(RecommendationSnapshot.organization_id == org,
                                                        RecommendationSnapshot.created_at < old))
    db.flush()
    removed = {k: v for k, v in out.items() if v}
    if removed:
        log.info("purged made-up data: %s", removed)
    return removed
