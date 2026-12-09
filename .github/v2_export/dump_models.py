"""Read-only: save the production pricing model runs (metrics + the active run's saved model) for the class
project's v2 comparison (B7). Writes to .github/v2_export/data/ (uploaded as a short-lived artifact, never committed).
"""
import json
import os
import sys
from pathlib import Path

import psycopg

OUT = Path(__file__).with_name("data")
url = os.environ.get("DATABASE_PUBLIC_URL", "").replace("postgresql+psycopg://", "postgresql://", 1)
if not url:
    sys.exit("DATABASE_PUBLIC_URL is not set.")
try:
    conn = psycopg.connect(url, connect_timeout=15, options="-c default_transaction_read_only=on")
except psycopg.Error as exc:
    sys.exit(f"Could not connect to the database ({type(exc).__name__}).")
with conn, conn.cursor() as cur:
    cur.execute("SET TRANSACTION READ ONLY")
    cur.execute("SELECT id, created_at, model_type, train_window, test_window, is_active, metrics, notes "
                "FROM model_runs ORDER BY id")
    runs = [dict(zip([d.name for d in cur.description], r)) for r in cur.fetchall()]
    cur.execute("SELECT id, artifact_blob FROM model_runs WHERE is_active AND artifact_blob IS NOT NULL")
    active = cur.fetchone()
OUT.mkdir(exist_ok=True)
(OUT / "model_runs.json").write_text(json.dumps(runs, default=str, indent=1))
if active:
    (OUT / f"model_run_{active[0]}.bin").write_bytes(active[1])
print(f"model runs: {len(runs)}; active run with saved model: {active[0] if active else None}")
