"""
Tabular clinical data preprocessing — IMPROVED VERSION
Changes from original:
  1. Binary target (No DR vs Has DR) instead of 5-class grading
  2. Feature engineering — 5 new interaction features
  3. Class balancing via upsampling
  4. Better imputation + scaling pipeline
"""

from typing import Tuple, Optional
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.utils import resample

from src.config import load_settings

settings = load_settings()


def load_clinical_data(csv_path: Optional[str] = None) -> pd.DataFrame:
    csv_path = csv_path or settings["paths"]["raw_tabular"]
    return pd.read_csv(csv_path)


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Add 5 clinically meaningful interaction features.
    These capture relationships that individual features can't express alone.
    """
    # HbA1c × duration: sustained high blood sugar over years = major risk
    df["hba1c_duration"] = df["hba1c"] * df["diabetes_duration_years"]

    # Pulse pressure: indicator of arterial stiffness
    df["bp_pulse"] = df["blood_pressure_systolic"] - df["blood_pressure_diastolic"]

    # Cholesterol ratio: HDL is protective; low ratio = high risk
    df["chol_ratio"] = df["cholesterol_total"] / (df["cholesterol_hdl"] + 0.001)

    # Binary high-risk combination flag
    df["high_risk_combo"] = (
        (df["hba1c"] > 8.0) & (df["diabetes_duration_years"] > 10)
    ).astype(int)

    # Composite metabolic burden score
    df["metabolic_score"] = (
        df["bmi"] * 0.3 + df["triglycerides"] * 0.01 + df["hba1c"] * 0.5
    )

    return df


def make_binary_target(df: pd.DataFrame) -> pd.DataFrame:
    """
    Convert 5-class dr_grade (0-4) to binary:
      0 = No DR  (grade 0)
      1 = Has DR (grades 1-4)

    Why: Stage 1's clinical job is to flag who needs an eye scan,
    not to grade severity. That's Stage 2's job (CNN).
    Binary classification also dramatically improves accuracy since
    the model only needs to answer one question.
    """
    df["dr_binary"] = (df["dr_grade"] > 0).astype(int)
    return df


def handle_missing_values(df: pd.DataFrame,
                           feature_cols: list) -> Tuple[np.ndarray, SimpleImputer]:
    """Median imputation — robust to outliers in clinical data."""
    imputer = SimpleImputer(strategy="median")
    X = imputer.fit_transform(df[feature_cols])
    return X, imputer


def balance_classes(X: np.ndarray, y: np.ndarray,
                    random_state: int = 42) -> Tuple[np.ndarray, np.ndarray]:
    """
    Upsample minority class to match majority class size.
    Prevents model from being biased toward 'No DR'.
    """
    df_bal = pd.DataFrame(X)
    df_bal["y"] = y

    majority = df_bal[df_bal["y"] == 0]
    minority = df_bal[df_bal["y"] == 1]

    minority_upsampled = resample(
        minority, n_samples=len(majority), random_state=random_state
    )

    balanced = pd.concat([majority, minority_upsampled]).sample(
        frac=1, random_state=random_state
    )

    return balanced.drop("y", axis=1).values, balanced["y"].values


def scale_features(
    X_train: np.ndarray, X_test: np.ndarray
) -> Tuple[np.ndarray, np.ndarray, StandardScaler]:
    scaler = StandardScaler()
    return scaler.fit_transform(X_train), scaler.transform(X_test), scaler


def prepare_tabular_data(
    csv_path: Optional[str] = None,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, StandardScaler, list]:
    """
    Full improved pipeline.
    Returns: X_train, X_test, y_train, y_test, scaler, feature_names
    """
    cfg = settings["tabular"]

    df = load_clinical_data(csv_path)
    df = engineer_features(df)
    df = make_binary_target(df)

    base_features = [f for f in cfg["features"] if f in df.columns]
    engineered_features = [
        "hba1c_duration", "bp_pulse", "chol_ratio",
        "high_risk_combo", "metabolic_score"
    ]
    feature_cols = base_features + engineered_features

    X, imputer = handle_missing_values(df, feature_cols)
    y = df["dr_binary"].values

    X_bal, y_bal = balance_classes(X, y, random_state=cfg["random_state"])

    X_train, X_test, y_train, y_test = train_test_split(
        X_bal, y_bal,
        test_size=cfg["test_size"],
        random_state=cfg["random_state"],
        stratify=y_bal,
    )

    X_train, X_test, scaler = scale_features(X_train, X_test)

    return X_train, X_test, y_train, y_test, scaler, feature_cols
