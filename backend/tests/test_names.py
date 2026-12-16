"""Item names: a clause title from the daily index ("CONTRACTOR FIRST ARTIC") never wins over the part's real name."""
from __future__ import annotations

from datetime import timedelta
from pathlib import Path

from app.connectors.parsers.dibbs_pdf import parse_rfq_pdf_text
from app.core.timeutil import today_et
from app.models import NsnItem, Solicitation, SolicitationLine
from app.pipelines.names import better_name, is_placeholder_name, repair_placeholder_names

FIXTURES = Path(__file__).parent / "fixtures" / "dibbs" / "rfq_pdf"


def test_placeholder_names_lose_to_real_ones():
    assert is_placeholder_name("CONTRACTOR FIRST ARTIC")
    assert is_placeholder_name("GOVERNMENT FIRST ARTIC")
    assert is_placeholder_name("PRODUCTION LOT TESTING")
    assert not is_placeholder_name("BUSHING,SLEEVE")
    assert better_name("CONTRACTOR FIRST ARTIC", "GASKET") == "GASKET"
    assert better_name("GASKET", "CONTRACTOR FIRST ARTIC") == "GASKET"
    assert better_name("GASKET", "GASKET,RUBBER") == "GASKET,RUBBER"  # same kind: longer wins
    assert better_name(None, "GASKET") == "GASKET"
    assert better_name("GASKET", None) == "GASKET"


def test_rfq_pdf_gives_each_nsn_its_item_description():
    pdf = parse_rfq_pdf_text((FIXTURES / "SPE7L127T0501.txt").read_text())
    assert pdf.descriptions.get("5330016630871") == "GASKET"


def test_repair_renames_from_known_items_and_refetches_the_rest(db):
    future = today_et() + timedelta(days=5)
    known = Solicitation(solicitation_number="SPE7L127T9001", return_by_date=future, details_fetched_at=None)
    unknown = Solicitation(solicitation_number="SPE7L127T9002", return_by_date=future)
    db.add_all([known, unknown, NsnItem(nsn="1005015228133", fsc="1005", nomenclature="INDICATOR,SAFETY")])
    db.flush()
    from datetime import UTC, datetime

    unknown.details_fetched_at = datetime.now(UTC)
    db.add_all([
        SolicitationLine(solicitation_id=known.id, line_no=1, nsn="1005015228133", fsc="1005", niin="015228133", quantity=5,
                         nomenclature="CONTRACTOR FIRST ARTIC"),
        SolicitationLine(solicitation_id=unknown.id, line_no=1, nsn="1005019999999", fsc="1005", niin="019999999", quantity=5,
                         nomenclature="GOVERNMENT FIRST ARTIC"),
    ])
    db.commit()

    assert repair_placeholder_names(db) == {"renamed": 1, "pdf_refetch": 1}
    db.commit()
    lines = {ln.nsn: ln for ln in db.query(SolicitationLine).all()}
    assert lines["1005015228133"].nomenclature == "INDICATOR,SAFETY"
    db.refresh(unknown)
    assert unknown.details_fetched_at is None and unknown.raw_json["names_refetch"] is True
    # Idempotent: the re-fetch is asked for once.
    assert repair_placeholder_names(db) == {}


def test_a_contract_modification_is_the_same_award(db):
    from datetime import date

    from app.models import AwardHistory
    from app.pipelines.names import contract_base
    from app.pipelines.upserts import upsert_awards

    assert contract_base("SPE7L127P0942P00001") == "SPE7L127P0942"
    assert contract_base("SPE7L127P0942") == "SPE7L127P0942"
    row = {"nsn": "1005015228133", "award_date": date(2026, 10, 27), "contract_number": "SPE7L127P0942",
           "awardee_cage": "1ABC2", "quantity": 27, "unit_price": 2615.0, "total_value": 70605.0, "source": "award_pdf"}
    assert upsert_awards(db, [row]) == 1
    assert upsert_awards(db, [{**row, "contract_number": "SPE7L127P0942P00001", "source": "rfq_pdf_history"}]) == 0
    assert db.query(AwardHistory).count() == 1
