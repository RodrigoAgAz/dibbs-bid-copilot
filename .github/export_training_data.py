"""TEMPORARY: export the real training data from Railway Postgres to training_data.csv. Read-only.

Run by .github/workflows/export-training-data.yml with DATABASE_URL from the DATABASE_PUBLIC_URL secret.
Delete this file and the workflow once the CSV has been downloaded.
"""

import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(REPO / "backend"), str(REPO / "ml")]
url = os.environ.get("DATABASE_URL", "")
if not url.startswith(("postgres://", "postgresql")):
    sys.exit("The DATABASE_PUBLIC_URL secret is missing. Add it in Settings > Secrets and variables > Actions.")
if ".railway.internal" in url:
    sys.exit("The secret holds Railway's internal URL; use DATABASE_PUBLIC_URL (the *.proxy.rlwy.net one).")

from app.db import SessionLocal  # noqa: E402
from app.services.item_index import build_item_index  # noqa: E402
from app.services.training import load_awards_frame  # noqa: E402
from dibbs_ml.features import NUM_FEATURES, build_training_frame  # noqa: E402
from dibbs_ml.inflation import default_ppi  # noqa: E402

db = SessionLocal()
try:
    print("reading award_history ...", flush=True)
    awards = load_awards_frame(db)  # excludes synthetic rows once there are >= 500 real ones
    print(f"{len(awards):,} award rows; building the similar-parts index ...", flush=True)
    items = build_item_index(db)
finally:
    db.rollback()
    db.close()

print("computing features ...", flush=True)
frame = build_training_frame(awards, default_ppi(), items=items)
cols = ["nsn", "award_date", "unit_price", "quantity", "ref_price", "y", *NUM_FEATURES]
out = frame[cols].sort_values(["award_date", "nsn"]).round(6)
out.to_csv(REPO / "training_data.csv", index=False)
print(f"wrote training_data.csv: rows={len(out):,} dates={out['award_date'].min()}..{out['award_date'].max()}")
