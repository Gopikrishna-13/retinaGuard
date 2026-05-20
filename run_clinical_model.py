import os
import sys
from pathlib import Path

# Add project root to sys path
PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT))

# Import required functions
from src.pipeline.train import train_biomarker_pipeline

if __name__ == "__main__":
    print("Running Clinical Prediction Model Training...")
    # The default csv_path in train_biomarker_pipeline is None which causes
    # tabular_prep to read from settings["paths"]["raw_tabular"] 
    # which points to "data/raw/clinical_data.csv"
    results = train_biomarker_pipeline()
    print("FINISHED")
    print(results)
