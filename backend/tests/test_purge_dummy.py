"""A live database keeps real DIBBS data only: the demo seed's and the old demo refresher's rows are purged."""
from __future__ import annotations

from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    AwardHistory,
    Company,
    Organization,
    QuoteRequest,
    Solicitation,
    SolicitationLine,
    SupplierContact,
    User,
)
from app.services.accounts import DEMO_VIEWER_ORG
from app.services.purge_dummy import LEGACY_DEMO_ORG, purge_dummy_data
from tests.helpers import build_world


def _n(db, model, *where) -> int:
    return db.execute(select(func.count()).select_from(model).where(*where)).scalar_one()


def test_purge_removes_made_up_rows_and_keeps_real_ones(engine):
    # Production (Postgres) cascades deletes. SQLite only does when foreign keys are switched on, per connection
    # and outside a transaction, so the test runs on one dedicated connection with them on.
    conn = engine.connect()
    if engine.dialect.name == "sqlite":
        conn.exec_driver_sql("PRAGMA foreign_keys=ON")
    db = Session(bind=conn)
    try:
        _run(db)
    finally:
        db.close()
        conn.close()


def _run(db):
    build_world(db)
    assert _n(db, AwardHistory, AwardHistory.source == "synthetic") > 0
    # A real award and a real customer, which must survive.
    db.add(AwardHistory(nsn="2530014705919", award_date=date(2026, 9, 1), unit_price=375.0, quantity=2,
                        contract_number="SPE7L326P1234", source="award_pdf"))
    real = Organization(name="Real Broker LLC", plan="trial")
    demo = Organization(name=LEGACY_DEMO_ORG, cage_code="9ZDM1", plan="demo")
    other_demo = Organization(name="Bluewater Parts Co. (demo)", cage_code="9ZDM2", plan="demo")
    db.add_all([real, demo, other_demo])
    db.flush()
    db.add(User(organization_id=other_demo.id, email="owner@bluewater-demo.example.com", password_hash="x"))
    real_contact = SupplierContact(organization_id=real.id, cage_code="1ABC2", company_name="Real Supplier",
                                   email="sales@real.example")
    seeded = datetime(2026, 11, 1, tzinfo=UTC)  # the seed ran before the clean-up went live
    fake = SupplierContact(organization_id=demo.id, cage_code="ZZD01", company_name="Harbor Armament Supply (demo)",
                           email="quotes@harbor.example.com", created_at=seeded)
    # Added in the demo workspace after the clean-up went live: real use, never purged.
    later = SupplierContact(organization_id=demo.id, cage_code="7XYZ9", company_name="Teammate Supplier",
                            email="buyer@supplier.example.com")
    db.add_all([real_contact, fake, later])
    db.flush()
    line = db.execute(select(SolicitationLine).limit(1)).scalar_one()
    db.add(QuoteRequest(organization_id=demo.id, solicitation_line_id=line.id, supplier_contact_id=fake.id,
                        cage_code="ZZD01", reply_token="tok-demo", created_at=seeded))
    db.commit()

    removed = purge_dummy_data(db)
    db.commit()
    assert removed["solicitations"] > 0 and removed["award_history"] > 0 and removed["demo_orgs"] == 1
    assert _n(db, Solicitation, Solicitation.solicitation_number.like("SPEZZ%")) == 0
    assert _n(db, AwardHistory, AwardHistory.source == "synthetic") == 0
    assert _n(db, Company, Company.source == "synthetic") == 0
    assert _n(db, AwardHistory, AwardHistory.source == "award_pdf") == 1
    # The public demo workspace stays, emptied of made-up suppliers and quotes and renamed.
    demo = db.get(Organization, demo.id)
    assert demo.name == DEMO_VIEWER_ORG and demo.cage_code is None
    assert [c.cage_code for c in db.query(SupplierContact).filter(SupplierContact.organization_id == demo.id)] == ["7XYZ9"]
    assert _n(db, QuoteRequest) == 0  # the seed's request (and anything on synthetic lines) is gone
    assert db.get(Organization, other_demo.id) is None
    assert _n(db, User, User.email == "owner@bluewater-demo.example.com") == 0
    # Real customers are untouched.
    assert _n(db, SupplierContact, SupplierContact.organization_id == real.id) == 1

    # Idempotent.
    assert purge_dummy_data(db) == {}
