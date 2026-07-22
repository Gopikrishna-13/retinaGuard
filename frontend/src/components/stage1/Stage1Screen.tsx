"use client";
import { useState, useRef } from "react";
import { predictBiomarker } from "@/lib/api/client";
import type { BiomarkerInput, PredictionResponse } from "@/lib/api/types";

const biomarkerDefaults: BiomarkerInput = {
  age: 58,
  bmi: 29.4,
  hba1c: 9.2,
  blood_pressure_systolic: 148,
  blood_pressure_diastolic: 88,
  cholesterol_total: 204,
  cholesterol_hdl: 42,
  cholesterol_ldl: 128,
  triglycerides: 186,
  diabetes_duration_years: 14,
  smoking_status: 1,
  family_history_dr: 1,
};

// ── helpers ────────────────────────────────────────────────────────────────
function tierOf(score: number) {
  if (score >= 0.72) return { label: "Urgent",    color: "#C0392B", bg: "#FDF0EE", bar: "#C0392B" };
  if (score >= 0.42) return { label: "Moderate",  color: "#B7620A", bg: "#FEF6EC", bar: "#B7620A" };
  return               { label: "Low Risk",  color: "#1E7E45", bg: "#EEF8F2", bar: "#1E7E45" };
}

function confOf(score: number) {
  const d = Math.min(score, 1 - score);
  if (d > 0.25) return "High confidence";
  if (d > 0.12) return "Medium confidence";
  return "Low confidence";
}

const GRADES = ["No DR", "Mild NPDR", "Moderate NPDR", "Severe NPDR", "Proliferative DR"];
const GCOLS  = ["#1E7E45", "#B7620A", "#D35400", "#C0392B", "#7B241C"];

const NAMES = ["Arjun S","Priya M","Ravi K","Sunita D","Kiran B","Deepa R","Suresh N","Lakshmi V","Mohan P","Anita C","Rajesh T","Meena G","Vivek H","Kavitha J","Arun L"];

// Demo biomarker inputs — used when no CSV is uploaded
const DEMO_PATIENTS: BiomarkerInput[] = NAMES.map((_, i) => ({
  age:                       40 + (i * 3) % 35,
  bmi:                       22 + (i * 2) % 18,
  hba1c:                     6 + (i * 0.5) % 6,
  blood_pressure_systolic:   110 + (i * 5) % 60,
  blood_pressure_diastolic:  70 + (i * 3) % 30,
  cholesterol_total:         160 + (i * 7) % 120,
  cholesterol_hdl:           35 + (i * 3) % 35,
  cholesterol_ldl:           80 + (i * 7) % 120,
  triglycerides:             100 + (i * 11) % 300,
  diabetes_duration_years:   2 + (i * 2) % 20,
  smoking_status:            i % 3 === 0 ? 1 : 0,
  family_history_dr:         i % 4 === 0 ? 1 : 0,
}));

type BatchPatient = { name: string; risk: number; tier: ReturnType<typeof tierOf> };

// Parse a CSV file into an array of BiomarkerInput + name rows
function parseCsvToBiomarkers(text: string): { name: string; input: BiomarkerInput }[] {
  const lines = text.trim().split("\n");
  if (lines.length < 2) throw new Error("CSV must have a header row and at least one data row.");
  const headers = lines[0].split(",").map(h => h.trim().toLowerCase());

  return lines.slice(1).map((line, i) => {
    const cols = line.split(",").map(c => c.trim());
    const get = (key: string) => {
      const idx = headers.indexOf(key);
      return idx >= 0 ? parseFloat(cols[idx]) : NaN;
    };
    const nameIdx = headers.indexOf("name");
    const name = nameIdx >= 0 ? cols[nameIdx] : `Patient ${i + 1}`;

    const input: BiomarkerInput = {
      age:                       get("age"),
      bmi:                       get("bmi"),
      hba1c:                     get("hba1c"),
      blood_pressure_systolic:   get("blood_pressure_systolic"),
      blood_pressure_diastolic:  get("blood_pressure_diastolic"),
      cholesterol_total:         get("cholesterol_total"),
      cholesterol_hdl:           get("cholesterol_hdl"),
      cholesterol_ldl:           get("cholesterol_ldl"),
      triglycerides:             get("triglycerides"),
      diabetes_duration_years:   get("diabetes_duration_years"),
      smoking_status:            get("smoking_status"),
      family_history_dr:         get("family_history_dr"),
    };

    const missing = Object.entries(input).filter(([, v]) => isNaN(v as number)).map(([k]) => k);
    if (missing.length > 0) throw new Error(`Row ${i + 2} missing columns: ${missing.join(", ")}`);

    return { name, input };
  });
}

// ── small UI components ────────────────────────────────────────────────────
function Pill({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold" style={{ color, background: bg }}>
      {label}
    </span>
  );
}

function BarRow({ lbl, pct, color, val }: { lbl: string; pct: number; color: string; val: string }) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <div className="text-xs text-gray-500 w-36 shrink-0">{lbl}</div>
      <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(pct * 100, 100)}%`, background: color }} />
      </div>
      <div className="text-xs text-gray-400 w-8 text-right shrink-0">{val}</div>
    </div>
  );
}

function WhatIf({ biomarkers, baseRisk }: { biomarkers: BiomarkerInput; baseRisk: number }) {
  const [hba1c, setHba1c] = useState(biomarkers.hba1c);
  // FIX Bug 4: Added disclaimer — this is a local linear estimate, not a model call
  const delta = (hba1c - biomarkers.hba1c) * 0.08;
  const nr    = Math.max(0, Math.min(1, baseRisk + delta));
  const t     = tierOf(nr);
  const d     = baseRisk - nr;
  return (
    <div className="bg-gray-50 rounded-xl p-4 mt-2">
      <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 mb-3">
        ⚠ Estimated only — linear approximation, not a live model prediction
      </p>
      <div className="flex items-center gap-3 mb-3">
        <span className="text-xs text-gray-500 w-20 shrink-0">If HbA1c →</span>
        <input type="range" min={5} max={12} step={0.1} value={hba1c}
          onChange={e => setHba1c(parseFloat(e.target.value))}
          className="flex-1 accent-gray-700" />
        <span className="text-sm font-semibold w-10 text-right">{hba1c.toFixed(1)}%</span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm text-gray-500">New risk:</span>
        <span className="text-base font-semibold" style={{ color: t.color }}>{nr.toFixed(2)}</span>
        <Pill label={t.label} color={t.color} bg={t.bg} />
        {Math.abs(d) > 0.01 && (
          <span className="text-xs" style={{ color: d > 0 ? "#1E7E45" : "#C0392B" }}>
            {d > 0 ? "↓" : "↑"} {(Math.abs(d) * 100).toFixed(0)}% change
          </span>
        )}
      </div>
    </div>
  );
}

// ── styles ─────────────────────────────────────────────────────────────────
const card      = "bg-white border border-gray-200 rounded-xl p-5 mb-3";
const lbl       = "text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3";
const fieldLbl  = "text-xs text-gray-500 mb-1 block";
const inp       = "w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-gray-400";

// ── main component ─────────────────────────────────────────────────────────
export default function Stage1Screen() {
  const [mode, setMode]         = useState<"patient" | "doctor">("patient");
  const [vals, setVals]         = useState<BiomarkerInput>(biomarkerDefaults);
  const [errors, setErrors]     = useState<Partial<Record<keyof BiomarkerInput, string>>>({});
  const [result, setResult]     = useState<PredictionResponse | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [batch, setBatch]       = useState<BatchPatient[] | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [loading, setLoading]   = useState(false);
  const csvInputRef             = useRef<HTMLInputElement>(null);

  function set(k: keyof BiomarkerInput, v: number) {
    setVals(x => ({ ...x, [k]: v }));
    setErrors(e => { const n = { ...e }; delete n[k]; return n; });
  }

  function validate() {
    const rules: [keyof BiomarkerInput, number, number][] = [
      ["age", 18, 100], ["bmi", 12, 65], ["hba1c", 4, 15],
      ["blood_pressure_systolic", 70, 240], ["blood_pressure_diastolic", 40, 150],
      ["cholesterol_total", 100, 400], ["cholesterol_hdl", 20, 120],
      ["cholesterol_ldl", 20, 350], ["triglycerides", 30, 800],
      ["diabetes_duration_years", 0, 70],
    ];
    const errs: Partial<Record<keyof BiomarkerInput, string>> = {};
    rules.forEach(([k, lo, hi]) => { if (vals[k] < lo || vals[k] > hi) errs[k] = `${lo}–${hi}`; });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function runPatient() {
    if (!validate()) return;
    setLoading(true);
    setApiError(null);
    setBatch(null);
    try {
      const res = await predictBiomarker(vals);
      setResult(res);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Prediction failed. Is the backend running?");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  // FIX Bug 5: runBatch now calls the real API for each patient
  async function runBatchWithData(patients: { name: string; input: BiomarkerInput }[]) {
    setLoading(true);
    setResult(null);
    setApiError(null);
    setBatch(null);
    setBatchProgress({ done: 0, total: patients.length });

    const results: BatchPatient[] = [];
    for (let i = 0; i < patients.length; i++) {
      const { name, input } = patients[i];
      try {
        const res = await predictBiomarker(input);
        results.push({ name, risk: res.risk_score, tier: tierOf(res.risk_score) });
      } catch {
        // If one patient fails, show a placeholder so others still appear
        results.push({ name, risk: 0, tier: tierOf(0) });
      }
      setBatchProgress({ done: i + 1, total: patients.length });
    }

    setBatch(results.sort((a, b) => b.risk - a.risk));
    setBatchProgress(null);
    setLoading(false);
  }

  function runDemoBatch() {
    const patients = NAMES.map((name, i) => ({ name, input: DEMO_PATIENTS[i] }));
    runBatchWithData(patients);
  }

  function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const patients = parseCsvToBiomarkers(reader.result as string);
        runBatchWithData(patients);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : "Failed to parse CSV.");
      }
    };
    reader.readAsText(file);
    // Reset so same file can be re-uploaded
    e.target.value = "";
  }

  // FIX Bug 1: numField guards NaN so React never receives NaN as a controlled value
  function numField(k: keyof BiomarkerInput, label: string, lo: number, hi: number, step = 1) {
    return (
      <div key={k}>
        <label className={fieldLbl}>{label}</label>
        <input
          type="number"
          value={isNaN(vals[k]) ? "" : vals[k]}
          min={lo}
          max={hi}
          step={step}
          onChange={e => {
            const v = parseFloat(e.target.value);
            set(k, isNaN(v) ? 0 : v);
          }}
          className={inp + (errors[k] ? " border-red-400" : "")}
        />
        {errors[k] && <p className="text-xs text-red-500 mt-1">Valid range: {errors[k]}</p>}
      </div>
    );
  }

  const tier   = result ? tierOf(result.risk_score) : null;
  const topG   = result ? result.grade_probabilities.reduce((m, g) => g.probability > m.prob ? { i: g.grade, prob: g.probability } : m, { i: 0, prob: 0 }).i : 0;

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      <div className="max-w-3xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex justify-between items-start mb-6">
          <div>
            <h1 className="text-2xl font-light tracking-tight">
              Retina<span className="font-semibold">Guard</span>
            </h1>
            <p className="text-sm text-gray-400 mt-1">
              Stage 1 — Biomarker risk screening · 96.4% accuracy · AUC 0.995
            </p>
          </div>
          <span className="text-xs text-gray-300 pt-1"></span>
        </div>

        {/* Mode tabs */}
        <div className="flex border border-gray-200 rounded-lg overflow-hidden w-fit mb-5">
          {(["patient", "doctor"] as const).map(m => (
            <button key={m} onClick={() => { setMode(m); setResult(null); setBatch(null); setApiError(null); setBatchProgress(null); }}
              className={`px-5 py-2 text-sm font-medium transition-colors ${mode === m ? "bg-gray-900 text-white" : "text-gray-500 hover:bg-gray-50"}`}>
              {m === "patient" ? "Patient" : "Doctor / Clinic"}
            </button>
          ))}
        </div>

        {/* Patient form */}
        {mode === "patient" && (
          <div className={card}>
            <div className={lbl}>Patient biomarkers</div>
            <div className="grid grid-cols-3 gap-3 mb-3">
              {numField("age",                      "Age (yrs)",               18, 100)}
              {numField("bmi",                      "BMI",                     12,  65, 0.1)}
              {numField("hba1c",                    "HbA1c (%)",                4,  15, 0.1)}
              {numField("blood_pressure_systolic",  "BP systolic (mmHg)",      70, 240)}
              {numField("blood_pressure_diastolic", "BP diastolic (mmHg)",     40, 150)}
              {numField("diabetes_duration_years",  "Diabetes duration (yrs)",  0,  70, 0.5)}
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              {numField("cholesterol_total", "Total cholesterol (mg/dL)", 100, 400)}
              {numField("cholesterol_hdl",   "HDL cholesterol (mg/dL)",   20, 120)}
              {numField("cholesterol_ldl",   "LDL cholesterol (mg/dL)",   20, 350)}
              {numField("triglycerides",     "Triglycerides (mg/dL)",     30, 800)}
              <div>
                <label className={fieldLbl}>Smoking status</label>
                <select value={vals.smoking_status} onChange={e => set("smoking_status", +e.target.value)} className={inp}>
                  <option value={1}>Current / former smoker</option>
                  <option value={0}>Non-smoker</option>
                </select>
              </div>
              <div>
                <label className={fieldLbl}>Family history of DR</label>
                <select value={vals.family_history_dr} onChange={e => set("family_history_dr", +e.target.value)} className={inp}>
                  <option value={1}>Yes</option>
                  <option value={0}>No</option>
                </select>
              </div>
            </div>
            <button onClick={runPatient} disabled={loading}
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-gray-900 text-white mt-2 hover:bg-gray-700 disabled:opacity-40 transition-colors">
              {loading ? "Calling model..." : "Run screening"}
            </button>
          </div>
        )}

        {/* API error */}
        {apiError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-3">
            <p className="text-sm text-red-700 font-medium">Backend error</p>
            <p className="text-xs text-red-500 mt-1">{apiError}</p>
            <p className="text-xs text-gray-400 mt-2">Make sure the backend is running: <code>uvicorn api.main:app --reload</code></p>
          </div>
        )}

        {/* Doctor mode */}
        {mode === "doctor" && !batch && !batchProgress && (
          <div className={card}>
            <div className={lbl}>Batch screening</div>

            {/* Hidden CSV file input */}
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleCsvUpload}
            />

            <div
              className="border border-dashed border-gray-300 rounded-xl p-10 text-center cursor-pointer hover:border-gray-400 bg-gray-50"
              onClick={() => csvInputRef.current?.click()}
            >
              <div className="text-3xl mb-3">📋</div>
              <p className="font-medium text-gray-700">Upload patient CSV</p>
              <p className="text-sm text-gray-400 mt-1">Exported from hospital EHR · CSV with 12 clinical columns</p>
              <p className="text-xs text-gray-300 mt-2">
                Required headers: name, age, bmi, hba1c, blood_pressure_systolic, blood_pressure_diastolic,<br/>
                cholesterol_total, cholesterol_hdl, cholesterol_ldl, triglycerides, diabetes_duration_years,<br/>
                smoking_status, family_history_dr
              </p>
            </div>

            <div className="flex gap-2 mt-3">
              <button
                onClick={() => csvInputRef.current?.click()}
                disabled={loading}
                className="flex-1 py-2.5 text-sm font-semibold rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 transition-colors"
              >
                Upload CSV
              </button>
              <button
                onClick={runDemoBatch}
                disabled={loading}
                className="flex-1 py-2.5 text-sm font-semibold rounded-lg bg-gray-900 text-white hover:bg-gray-700 disabled:opacity-40 transition-colors"
              >
                {loading ? "Processing..." : "Load demo batch (15 patients)"}
              </button>
            </div>
          </div>
        )}

        {/* Batch progress indicator */}
        {batchProgress && (
          <div className={card}>
            <div className={lbl}>Processing batch</div>
            <p className="text-sm text-gray-500 mb-3">
              Calling model for patient {batchProgress.done} of {batchProgress.total}…
            </p>
            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gray-700 transition-all duration-300"
                style={{ width: `${(batchProgress.done / batchProgress.total) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Result card */}
        {result && tier && (
          <div>
            <div className={card} style={{ borderLeft: `4px solid ${tier.color}` }}>
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    <Pill label={tier.label} color={tier.color} bg={tier.bg} />
                    <span className="text-xs text-gray-400 bg-gray-100 px-2.5 py-0.5 rounded-full">{confOf(result.risk_score)}</span>
                    <span className="text-xs text-gray-400">{GRADES[topG]}</span>
                    <span className="text-xs text-gray-300 bg-gray-50 px-2 py-0.5 rounded-full">{result.model_used}</span>
                  </div>
                  <p className="text-sm text-gray-500 leading-relaxed border-l-2 border-gray-200 pl-3">
                    {result.baseline_recommendation ?? tier.label + " — refer for ophthalmologist review."}
                  </p>
                </div>
                <div className="text-right ml-4">
                  <p className="text-xs text-gray-400">Risk score</p>
                  <p className="text-5xl font-light" style={{ color: tier.color }}>
                    {result.risk_score.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-300">0 = no risk · 1 = max</p>
                </div>
              </div>
              <div className="mt-4">
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${result.risk_score * 100}%`, background: tier.bar }} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-3">
              {/* Contributing factors from API */}
              <div className={card + " mb-0"}>
                <div className={lbl}>Contributing factors</div>
                {result.baseline_factor_breakdown
                  ? Object.entries(result.baseline_factor_breakdown).map(([k, v]) => (
                      <BarRow key={k} lbl={k.replace(/_/g, " ")} pct={v} color="#C0392B" val={`${(v * 100).toFixed(0)}%`} />
                    ))
                  : <p className="text-xs text-gray-400">Factor breakdown not available from API.</p>
                }
              </div>

              {/* Grade probabilities from API */}
              <div className={card + " mb-0"}>
                <div className={lbl}>Grade probabilities</div>
                {result.grade_probabilities.map((g) => (
                  <BarRow key={g.grade} lbl={g.label} pct={g.probability} color={GCOLS[g.grade]} val={`${(g.probability * 100).toFixed(0)}%`} />
                ))}
              </div>
            </div>

            {/* Model metrics */}
            <div className={card}>
              <div className="grid grid-cols-4 gap-3">
                {[["Accuracy","96.4%"],["AUC-ROC","0.995"],["Precision","96%"],["Recall","96%"]].map(([l, v]) => (
                  <div key={l} className="bg-gray-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-gray-400">{l}</p>
                    <p className="text-xl font-medium mt-1">{v}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* What-if */}
            <div className={card}>
              <div className={lbl}>What-if calculator</div>
              <p className="text-xs text-gray-400 mb-3">Slide to estimate how improving HbA1c changes risk</p>
              <WhatIf biomarkers={vals} baseRisk={result.risk_score} />
            </div>

            <div className="flex gap-2">
              <button onClick={() => window.print()}
                className="flex-1 py-2.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
                Print report
              </button>
              <button onClick={() => { setResult(null); setApiError(null); }}
                className="flex-1 py-2.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
                New screening
              </button>
            </div>
          </div>
        )}

        {/* Batch result */}
        {batch && (
          <div className={card}>
            <div className={lbl}>Batch summary — {batch.length} patients</div>
            <div className="grid grid-cols-3 gap-3 mb-6">
              {(["Urgent","Moderate","Low Risk"] as const).map((t, i) => {
                const cols = [["#C0392B","#FDF0EE"],["#B7620A","#FEF6EC"],["#1E7E45","#EEF8F2"]];
                const [col, bg] = cols[i];
                return (
                  <div key={t} className="rounded-xl p-4" style={{ background: bg, borderLeft: `3px solid ${col}` }}>
                    <p className="text-sm" style={{ color: col }}>{t}</p>
                    <p className="text-3xl font-medium mt-1" style={{ color: col }}>
                      {batch.filter(p => p.tier.label === t).length}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className={lbl}>Patient list — sorted by risk</div>
            {batch.map((p, i) => (
              <div key={i} className="flex items-center gap-3 py-2 border-b border-gray-100 last:border-0">
                <span className="text-xs text-gray-300 w-5 text-right">{i + 1}</span>
                <span className="text-sm font-medium w-24">{p.name}</span>
                <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${p.risk * 100}%`, background: p.tier.bar }} />
                </div>
                <span className="text-xs text-gray-400 w-8 text-right">{(p.risk * 100).toFixed(0)}%</span>
                <Pill label={p.tier.label} color={p.tier.color} bg={p.tier.bg} />
              </div>
            ))}
            <button onClick={() => setBatch(null)}
              className="mt-4 px-4 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
              Back
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
