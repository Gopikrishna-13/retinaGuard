export const FIELDS = [
  { key: "age",                      label: "Age",               unit: "yrs",   min: 18,  max: 100, step: 1   },
  { key: "bmi",                      label: "BMI",               unit: "",      min: 12,  max: 65,  step: 0.1 },
  { key: "hba1c",                    label: "HbA1c",             unit: "%",     min: 4.0, max: 15,  step: 0.1 },
  { key: "blood_pressure_systolic",  label: "BP systolic",       unit: "mmHg",  min: 70,  max: 240, step: 1   },
  { key: "blood_pressure_diastolic", label: "BP diastolic",      unit: "mmHg",  min: 40,  max: 150, step: 1   },
  { key: "cholesterol_total",        label: "Total cholesterol", unit: "mg/dL", min: 100, max: 400, step: 1   },
  { key: "cholesterol_hdl",          label: "HDL cholesterol",   unit: "mg/dL", min: 20,  max: 120, step: 1   },
  { key: "cholesterol_ldl",          label: "LDL cholesterol",   unit: "mg/dL", min: 20,  max: 350, step: 1   },
  { key: "triglycerides",            label: "Triglycerides",     unit: "mg/dL", min: 30,  max: 800, step: 1   },
  { key: "diabetes_duration_years",  label: "Diabetes duration", unit: "yrs",   min: 0,   max: 70,  step: 0.5 },
] as const;
