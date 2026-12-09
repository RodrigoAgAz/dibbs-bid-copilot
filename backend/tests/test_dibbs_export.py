"""DIBBS batch quote export: DIBBS's own pre-filled row plus the broker's answers, in the 121-column layout."""
from __future__ import annotations

import csv
import io
from datetime import date

from sqlalchemy import select

from app.models import OrgSettings, Solicitation, User
from app.pipelines.ingest import run_daily_ingest
from tests.conftest import csrf, signup

PROFILE = {
    "quoter_cage": "1abc2",
    "business_code": "B",
    "affirmative_action": "NH",
    "previous_contracts": "N4",
    "adr": "A",
    "hazmat": "N",
    "material": "0",
    "end_product": "D",
    "manufacturer_dealer": "DD",
    "child_labor": "N",
}


def _setup(client, db, monkeypatch):
    monkeypatch.setattr("app.pipelines.ingest.today_et", lambda: date(2026, 10, 9))
    monkeypatch.setattr("app.services.recommendations.today_et", lambda: date(2026, 10, 9))
    monkeypatch.setattr("app.api.routes.rfq.today_et", lambda: date(2026, 10, 9))
    signup(client, "broker@example.com")
    org_id = db.execute(select(User.organization_id).where(User.email == "broker@example.com")).scalar_one()
    db.execute(select(OrgSettings).where(OrgSettings.organization_id == org_id)).scalar_one().fsc_watchlist = ["5330"]
    db.commit()
    run_daily_ingest(db, mode="fixture")
    sol = db.execute(select(Solicitation).where(Solicitation.solicitation_number == "SPE7L127T0501")).scalar_one()
    return sol.lines[0]


def test_export_needs_a_profile_then_fills_the_dibbs_row(client, db, monkeypatch):
    line = _setup(client, db, monkeypatch)
    r = client.post(f"/api/rfq/lines/{line.id}/actual-bid", json={"actual_bid": 12.345}, headers=csrf(client))
    assert r.status_code == 200, r.text

    # No profile yet: the export refuses and says what is missing.
    r = client.post("/api/rfq/dibbs-batch", json={}, headers=csrf(client))
    assert r.status_code == 400 and "quoter_cage" in r.json()["detail"]

    # A wrong code is rejected when the profile is saved.
    r = client.put("/api/settings", json={"dibbs_profile": {**PROFILE, "adr": "Z"}}, headers=csrf(client))
    assert r.status_code == 422
    r = client.put("/api/settings", json={"dibbs_profile": PROFILE}, headers=csrf(client))
    assert r.status_code == 200 and r.json()["dibbs_profile"]["quoter_cage"] == "1ABC2"

    r = client.post("/api/rfq/dibbs-batch", json={}, headers=csrf(client))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["lines"] == 1 and body["filename"].endswith(".txt")
    assert body["content"].endswith("\r\n") and body["content"].startswith('"SPE7L127T0501"')
    row = next(csv.reader(io.StringIO(body["content"])))
    col = lambda n: row[n - 1]  # noqa: E731 - 1-based as in DIBBS's BatchFormat.aspx
    assert len(row) == 121
    # From DIBBS's own row, untouched.
    assert col(1) == "SPE7L127T0501" and col(46) == line.purchase_request and col(47) == line.nsn
    # The broker's answers.
    assert (col(6), col(7), col(13), col(21), col(22), col(23)) == ("1ABC2", "1ABC2", "B", "NH", "N4", "A")
    assert (col(24), col(25), col(27), col(29)) == ("BI", "1", "90", "NAP")
    assert (col(65), col(67), col(70), col(102), col(120)) == ("N", "0", "D", "DD", "N")
    # The recorded bid, to the cent.
    assert col(50) == "12.35"
    assert col(51).isdigit()


def test_export_without_a_recorded_bid_says_so(client, db, monkeypatch):
    _setup(client, db, monkeypatch)
    client.put("/api/settings", json={"dibbs_profile": PROFILE}, headers=csrf(client))
    r = client.post("/api/rfq/dibbs-batch", json={}, headers=csrf(client))
    assert r.status_code == 400 and "recorded bid" in r.json()["detail"]
