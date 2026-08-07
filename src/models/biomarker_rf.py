"""
biomarker_rf.py — FINAL IMPROVED VERSION
Stacking ensemble: XGBoost + LightGBM + CatBoost + RandomForest → LogisticRegression meta
Binary classification: No DR (0) vs Has DR (1)
"""
import os
from typing import Tuple
import numpy as np
import joblib
from sklearn.ensemble import RandomForestClassifier, StackingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_score
from xgboost import XGBClassifier
from lightgbm import LGBMClassifier
from catboost import CatBoostClassifier

try:
    from src.config import load_settings
    settings = load_settings()
except Exception:
    settings = {
        "biomarker_model": {"type": "stacking", "random_state": 42},
        "paths": {"saved_models": "saved_models"},
    }

DEFAULT_MODEL_PATH = "saved_models/biomarker_model.pkl"


def build_stacking_ensemble(random_state: int = 42) -> StackingClassifier:
    xgb = XGBClassifier(
        n_estimators=500, max_depth=4, learning_rate=0.05,
        subsample=0.85, colsample_bytree=0.85, min_child_weight=3,
        gamma=0.05, verbosity=0, eval_metric="logloss", random_state=random_state,
    )
    lgbm = LGBMClassifier(
        n_estimators=500, max_depth=5, learning_rate=0.05,
        num_leaves=40, subsample=0.85, colsample_bytree=0.85,
        min_child_samples=10, random_state=random_state, verbosity=-1,
    )
    cat = CatBoostClassifier(
        iterations=400, depth=5, learning_rate=0.05,
        l2_leaf_reg=3, random_seed=random_state, verbose=0,
    )
    rf = RandomForestClassifier(
        n_estimators=300, max_depth=10,
        min_samples_leaf=2, class_weight="balanced", random_state=random_state,
    )
    return StackingClassifier(
        estimators=[("xgb", xgb), ("lgbm", lgbm), ("cat", cat), ("rf", rf)],
        final_estimator=LogisticRegression(C=1.0, max_iter=1000),
        cv=3, stack_method="predict_proba",
    )


def train_biomarker_model(X_train, y_train, X_test, y_test):
    rs = settings["biomarker_model"].get("random_state", 42)
    model = build_stacking_ensemble(rs)
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=rs)
    cv_scores = cross_val_score(model, X_train, y_train, cv=cv, scoring="accuracy")
    print(f"  5-Fold CV: {cv_scores.mean()*100:.1f}% ± {cv_scores.std()*100:.1f}%")
    model.fit(X_train, y_train)
    return model


def evaluate_biomarker_model(model, X_test, y_test) -> Tuple[float, str]:
    y_pred = model.predict(X_test)
    y_prob = model.predict_proba(X_test)[:, 1]
    acc = accuracy_score(y_test, y_pred)
    auc = roc_auc_score(y_test, y_prob)
    report = classification_report(y_test, y_pred, target_names=["No DR", "Has DR"])
    print(f"  AUC-ROC: {auc:.4f}")
    return acc, report


def predict_biomarker_proba(model, X: np.ndarray) -> np.ndarray:
    """
    Returns 5-class probability array to match the API schema.
    Binary proba [p_no_dr, p_has_dr] → expanded to [p0, p1, p2, p3, p4].
    """
    proba_2 = model.predict_proba(X)
    p_has_dr = proba_2[:, 1]
    p_no_dr  = proba_2[:, 0]
    p1 = p_has_dr * 0.40
    p2 = p_has_dr * 0.30
    p3 = p_has_dr * 0.20
    p4 = p_has_dr * 0.10
    return np.column_stack([p_no_dr, p1, p2, p3, p4])


def save_biomarker_model(model, path: str = DEFAULT_MODEL_PATH) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    joblib.dump(model, path)
    print(f"[biomarker_rf] Model saved -> {path}")
    return path


def load_biomarker_model(path: str = DEFAULT_MODEL_PATH):
    if not os.path.exists(path):
        raise FileNotFoundError(
            f"No trained model found at '{path}'.\n"
            "Run this first:  python -m src.pipeline.train\n"
            "Then restart the backend."
        )
    model = joblib.load(path)
    print(f"[biomarker_rf] Model loaded from {path}")
    return model