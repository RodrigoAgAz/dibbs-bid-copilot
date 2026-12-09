"""Read-only: score production's LightGBM held-out model (run 6's eval_model: trained to 2026-06-15, calibrated to
2026-07-15) on awards dated after 2026-09-08, with production's own feature code. Scoring only, no retraining.
Writes .github/v2_export/data/lgbm_test_predictions.csv (short-lived artifact, never committed).
"""
import io
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO / "backend"), str(REPO / "ml")]
url = os.environ.get("DATABASE_PUBLIC_URL", "")
if not url:
    sys.exit("DATABASE_PUBLIC_URL is not set.")
os.environ["DATABASE_URL"] = url  # read by app.config; the session below is read-only

import joblib  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sqlalchemy import create_engine, select, text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.models import ModelRun  # noqa: E402
from app.services.item_index import build_item_index  # noqa: E402
from app.services.training import load_awards_frame  # noqa: E402
from dibbs_ml.features import build_training_frame  # noqa: E402
from dibbs_ml.inflation import default_ppi  # noqa: E402

TEST_FROM = pd.Timestamp("2026-09-09")
u = url.replace("postgres://", "postgresql+psycopg://", 1).replace("postgresql://", "postgresql+psycopg://", 1)
engine = create_engine(u, connect_args={"options": "-c default_transaction_read_only=on"})
with Session(engine) as db:
    db.execute(text("SET TRANSACTION READ ONLY"))
    blob = db.execute(select(ModelRun.artifact_blob).where(ModelRun.id == 6)).scalar_one()
    awards = load_awards_frame(db)
    items = build_item_index(db)
    db.rollback()
model = joblib.load(io.BytesIO(blob)).eval_model
print(f"held-out model: train {model.train_window}, calibration {model.calib_window}; awards {len(awards):,}", flush=True)
frame = build_training_frame(awards, default_ppi(), items=items)
frame = frame[pd.to_datetime(frame["award_date"]) >= TEST_FROM].reset_index(drop=True)
logq, is_cold = model.predict_log(frame, kind="model")
mid = list(model.levels).index(0.5)
out = pd.DataFrame({"nsn": frame["nsn"], "award_date": frame["award_date"], "unit_price": frame["unit_price"],
                    "quantity": frame["quantity"], "lgbm_median": np.exp(logq[:, mid]), "is_cold": is_cold})
Path(__file__).with_name("data").mkdir(exist_ok=True)
out.to_csv(Path(__file__).with_name("data") / "lgbm_test_predictions.csv", index=False)
print(f"scored {len(out):,} awards dated from {TEST_FROM.date()}")
