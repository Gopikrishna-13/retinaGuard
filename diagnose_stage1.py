"""
Run this from the project root:
    python diagnose_stage1.py

It will:
  1. Show which CSV path load_clinical_data() actually resolves to.
  2. Show class balance + feature ranges in that CSV.
  3. Retrain from scratch (--force).
  4. Re-run the low-risk / high-risk sanity check with CORRECT engineered features.
"""
import sys
import subprocess
import numpy as np
import pandas as pd
import joblib

from src.data_prep.tabular_prep import load_clinical_data, engineer_features, make_binary_target
from src.config import load_settings

settings = load_settings()

print("=" * 60)
print("STEP 1 — Which CSV is actually being loaded?")
print("=" * 60)
df = load_clinical_data()  # uses the default inside load_clinical_data()
print(f"Loaded {len(df)} rows")
print(f"Columns: {list(df.columns)}")

print()
print("=" * 60)
print("STEP 2 — Class balance + feature spread in that CSV")
print("=" * 60)
if "dr_grade" not in df.columns:
    print("!! 'dr_grade' column missing — check your CSV headers.")
else:
    print("dr_grade value counts:")
    print(df["dr_grade"].value_counts().sort_index())
    df_bin = make_binary_target(df.copy())
    print("\nBinary (dr_binary) value counts:")
    print(df_bin["dr_binary"].value_counts())

print("\nHbA1c range:", df["hba1c"].min(), "-", df["hba1c"].max())
print("Age range:", df["age"].min(), "-", df["age"].max())
print("Missing values per column:")
print(df.isna().sum())

print()
print("=" * 60)
print("STEP 3 — Retraining from scratch")
print("=" * 60)
print(f"(using interpreter: {sys.executable})")
result = subprocess.run(
    [sys.executable, "-m", "src.pipeline.train", "--force"],
    capture_output=True, text=True
)
print(result.stdout)
if result.returncode != 0:
    print("!! Training failed:")
    print(result.stderr)
    raise SystemExit(1)

print()
print("=" * 60)
print("STEP 4 — Sanity check with CORRECT engineered features")
print("=" * 60)


def build_row(age, bmi, hba1c, sbp, dbp, chol_total, chol_hdl, chol_ldl,
              trig, duration, smoking, family_hx):
    hba1c_duration = hba1c * duration
    bp_pulse = sbp - dbp
    chol_ratio = chol_total / (chol_hdl + 0.001)
    high_risk_combo = int(hba1c > 8.0 and duration > 10)
    metabolic_score = bmi * 0.3 + trig * 0.01 + hba1c * 0.5
    return [age, bmi, hba1c, sbp, dbp, chol_total, chol_hdl, chol_ldl, trig,
            duration, smoking, family_hx, hba1c_duration, bp_pulse,
            chol_ratio, high_risk_combo, metabolic_score]


low = np.array([build_row(30, 22, 5.5, 110, 70, 160, 55, 90, 100, 1, 0, 0)])
mid = np.array([build_row(50, 28, 7.5, 135, 85, 200, 45, 120, 180, 8, 0, 0)])
high = np.array([build_row(65, 35, 11, 165, 95, 250, 30, 160, 300, 20, 1, 1)])

model = joblib.load("saved_models/biomarker_model.pkl")
scaler = joblib.load("saved_models/biomarker_scaler.pkl")

for name, row in [("LOW risk", low), ("MID risk", mid), ("HIGH risk", high)]:
    X = scaler.transform(row)
    proba = model.predict_proba(X)
    print(f"{name:10s} -> {proba}")

print()
print("Expected: LOW < 0.30, MID somewhere in between, HIGH > 0.80, and clearly different from each other.")
