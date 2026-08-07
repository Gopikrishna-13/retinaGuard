"""
train.py — Train Stage 1 biomarker model. Saves model, scaler, and features.json.
Run once before starting the backend:
    python -m src.pipeline.train
"""
import os
import json
import joblib

from src.data_prep.tabular_prep import prepare_tabular_data
from src.models.biomarker_rf import (
    train_biomarker_model,
    evaluate_biomarker_model,
    save_biomarker_model,
)

MODEL_PATH    = "saved_models/biomarker_model.pkl"
SCALER_PATH   = "saved_models/biomarker_scaler.pkl"
FEATURES_PATH = "saved_models/features.json"


def train_biomarker_pipeline(force_retrain: bool = False) -> str:
    os.makedirs("saved_models", exist_ok=True)

    all_exist = all(os.path.exists(p) for p in [MODEL_PATH, SCALER_PATH, FEATURES_PATH])
    if all_exist and not force_retrain:
        print("[train] Model, scaler, and features.json already exist. Skipping.")
        print("[train] Use --force to retrain.")
        return MODEL_PATH

    print("[train] Loading and preparing data...")
    X_train, X_test, y_train, y_test, scaler, feature_names = prepare_tabular_data()
    print(f"[train] Train: {X_train.shape[0]} rows | Test: {X_test.shape[0]} rows")
    print(f"[train] Features ({len(feature_names)}): {feature_names}")
    print(f"[train] Class balance — No DR: {(y_train==0).sum()}, Has DR: {(y_train==1).sum()}")

    print("[train] Training stacking ensemble...")
    model = train_biomarker_model(X_train, y_train, X_test, y_test)

    print("[train] Evaluating...")
    acc, report = evaluate_biomarker_model(model, X_test, y_test)
    print(f"[train] Accuracy: {acc * 100:.2f}%")
    print(report)

    print(f"[train] Saving model    -> {MODEL_PATH}")
    save_biomarker_model(model, MODEL_PATH)

    print(f"[train] Saving scaler   -> {SCALER_PATH}")
    joblib.dump(scaler, SCALER_PATH)

    print(f"[train] Saving features -> {FEATURES_PATH}")
    with open(FEATURES_PATH, "w") as f:
        json.dump({"features": list(feature_names)}, f, indent=2)

    print("[train] Done.")
    return MODEL_PATH


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Retrain even if files exist")
    args = parser.parse_args()
    train_biomarker_pipeline(force_retrain=args.force)