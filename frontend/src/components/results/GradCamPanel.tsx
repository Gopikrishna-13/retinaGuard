import type { PredictionResponse } from "@/lib/api/types";

type GradCamPanelProps = {
  result: PredictionResponse;
};

export function GradCamPanel({ result }: GradCamPanelProps) {
  if (!result.grad_cam_available) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">Grad-CAM</h3>
        <p className="mt-2 text-sm text-slate-500">
          Grad-CAM not available for this prediction.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-cyan-100 bg-white p-5 shadow-sm">
      <h3 className="text-base font-semibold text-slate-900">
        Grad-CAM Interpretability
      </h3>
      <p className="mt-1 text-sm text-slate-500">
        Hotter (red) regions indicate retinal areas that most influenced the model decision.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <ImageCard title="Heatmap" src={result.grad_cam_heatmap} />
        <ImageCard title="Overlay on Fundus" src={result.grad_cam_overlay} />
      </div>
    </section>
  );
}

function ImageCard({ title, src }: { title: string; src: string | null }) {
  // Add base64 prefix if missing
  const imgSrc =
    src && !src.startsWith("data:")
      ? `data:image/png;base64,${src}`
      : src;

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-2">
        {title}
      </p>
      {imgSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imgSrc}
          alt={title}
          className="w-full h-52 rounded-lg object-cover border border-slate-100"
        />
      ) : (
        <p className="text-sm text-slate-400">No image returned.</p>
      )}
    </div>
  );
}
