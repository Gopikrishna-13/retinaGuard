"use client";
import { useState } from "react";
import { FundusUploader } from "@/components/upload/FundusUploader";
import { GradCamPanel } from "@/components/results/GradCamPanel";
import type { PredictionResponse } from "@/lib/api/types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

const GRADES = ["No DR", "Mild NPDR", "Moderate NPDR", "Severe NPDR", "Proliferative DR"];
const GRADE_COLORS = ["#059669", "#D97706", "#EA580C", "#DC2626", "#7F1D1D"];
const GRADE_BG     = ["#D1FAE5", "#FEF3C7", "#FFEDD5", "#FEE2E2", "#FCE7F3"];
const GRADE_DESC   = [
  "No signs of diabetic retinopathy detected.",
  "Microaneurysms only. Monitor every 12 months.",
  "More than just microaneurysms. Refer to ophthalmologist within 3 months.",
  "Severe non-proliferative DR. Urgent referral within 1 month.",
  "New blood vessel growth detected. Immediate ophthalmologist referral required.",
];

function BarRow({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <div className="mb-2">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-slate-600 font-medium">{label}</span>
        <span className="text-slate-500 font-bold">{(pct * 100).toFixed(1)}%</span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct * 100}%`, background: color }} />
      </div>
    </div>
  );
}

export default function Stage2Page() {
  const [file, setFile]       = useState<File | null>(null);
  const [result, setResult]   = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);

  async function runPrediction() {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch(`${API_BASE}/predict/image`, {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.detail ?? `API error ${res.status}`);
      }

      setResult(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Prediction failed. Is the backend running?");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError(null);
  }

  const grade     = result?.predicted_grade ?? 0;
  const gradeCol  = GRADE_COLORS[grade] ?? "#334155";
  const gradeBg   = GRADE_BG[grade]     ?? "#F8FAFC";

  return (
    <div className="min-h-screen bg-slate-100 font-sans">

      {/* NAV */}
      <nav className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center text-white font-black text-sm">RG</div>
            <div>
              <div className="font-bold text-slate-900 leading-tight">RetinaGuard</div>
              <div className="text-xs text-blue-600 font-semibold">Stage 2 · Fundus Image Grading</div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <a href="/" className="bg-slate-100 text-slate-500 border border-slate-200 px-3 py-1.5 rounded-full hover:bg-slate-200 transition-colors">
              ← Stage 1 Biomarker
            </a>
            <span className="bg-blue-50 text-blue-700 border border-blue-100 px-3 py-1.5 rounded-full">
              Stage 2 · EfficientNetB0
            </span>
            <span className="bg-slate-100 text-slate-400 border border-slate-200 px-3 py-1.5 rounded-full">
              53.4% acc · 22,629 images
            </span>
          </div>
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-6 py-8 space-y-5">

        {/* Upload card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-800 text-lg">Upload Fundus Image</h2>
            <p className="text-sm text-slate-400 mt-0.5">Retinal photograph (PNG or JPEG) · Centered, high-contrast</p>
          </div>
          <div className="p-6">
            <FundusUploader file={file} onFileChange={setFile} disabled={loading} />

            <button onClick={runPrediction} disabled={!file || loading}
              className="mt-4 w-full py-3 text-sm font-bold rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
              {loading ? "Analysing image..." : "Run DR Grading"}
            </button>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-sm text-red-700 font-semibold">Error</p>
            <p className="text-xs text-red-500 mt-1">{error}</p>
            <p className="text-xs text-slate-400 mt-2">Make sure the backend is running: <code>uvicorn api.main:app --reload</code></p>
          </div>
        )}

        {/* Result */}
        {result && (
          <>
            {/* Grade verdict */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              style={{ borderLeft: `5px solid ${gradeCol}` }}>
              <div className="p-6">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-3">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-bold"
                        style={{ background: gradeBg, color: gradeCol }}>
                        Grade {grade} — {GRADES[grade]}
                      </span>
                      <span className="text-xs bg-slate-100 text-slate-500 px-2.5 py-1 rounded-full">
                        {result.model_used}
                      </span>
                    </div>
                    <p className="text-sm text-slate-500 leading-relaxed border-l-2 border-slate-200 pl-3">
                      {GRADE_DESC[grade]}
                    </p>
                  </div>
                  <div className="text-right ml-6">
                    <p className="text-xs text-slate-400">Risk score</p>
                    <p className="text-5xl font-light" style={{ color: gradeCol }}>
                      {result.risk_score.toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-300">0 = no risk · 1 = max</p>
                  </div>
                </div>

                {/* Risk bar */}
                <div className="mt-4">
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${result.risk_score * 100}%`, background: gradeCol }} />
                  </div>
                  <div className="flex justify-between mt-1">
                    {["No DR", "Mild", "Moderate", "Severe", "Proliferative"].map(l => (
                      <span key={l} className="text-xs text-slate-300">{l}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Grade probabilities + screening tier */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">
                  Grade Probabilities
                </p>
                {result.grade_probabilities.map(g => (
                  <BarRow key={g.grade} label={g.label} pct={g.probability} color={GRADE_COLORS[g.grade]} />
                ))}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">
                  Clinical Action
                </p>
                <div className="rounded-xl p-4 mb-3" style={{ background: gradeBg }}>
                  <p className="text-sm font-bold" style={{ color: gradeCol }}>
                    {result.screening_tier ?? (grade <= 1 ? "Routine monitoring" : grade <= 2 ? "Ophthalmologist referral" : "Urgent referral")}
                  </p>
                </div>
                {result.baseline_recommendation && (
                  <p className="text-xs text-slate-500 leading-relaxed">{result.baseline_recommendation}</p>
                )}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-slate-400">Accuracy</p>
                    <p className="text-lg font-semibold">53.4%</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-slate-400">Images trained</p>
                    <p className="text-lg font-semibold">22,629</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Grad-CAM */}
            <GradCamPanel result={result} />

            {/* Actions */}
            <div className="flex gap-3">
              <button onClick={() => window.print()}
                className="flex-1 py-2.5 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                Print report
              </button>
              <button onClick={reset}
                className="flex-1 py-2.5 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                New image
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
