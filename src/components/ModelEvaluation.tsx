import React from "react";
import { Code2, Bot, Trash2, Rocket } from "lucide-react";
import type { ExperimentRecord, Language, NavSection, TrainingResult } from "../types.ts";
import { explainEvaluation } from "../ml/evaluator.ts";
import { getAlgorithmSpec } from "../ml/algorithms.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface ModelEvaluationProps {
  lastTrainingResult: TrainingResult | null;
  experiments: ExperimentRecord[];
  language: Language;
  onDeleteExperiment: (id: string) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const CLUSTER_COLORS = ["#2D8FA8", "#4BB2CC", "#22C55E", "#F59E0B", "#EC4899", "#1F7A8C", "#14B8A6"];

export const ModelEvaluation: React.FC<ModelEvaluationProps> = ({
  lastTrainingResult,
  experiments,
  language,
  onDeleteExperiment,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];

  if (!lastTrainingResult && experiments.length === 0) {
    return (
      <div className="max-w-3xl mx-auto p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">{t.nav.evaluation}</h2>
        <p className="text-sm text-slate-500 dark:text-[#98A4B0]">
          No trained models evaluated yet. Run a training session in Training Center to inspect metrics, curves, and error analysis.
        </p>
        <button
          type="button"
          onClick={() => onNavigate("training")}
          className="px-4 py-2 rounded-lg bg-[#0E5A72] text-xs font-medium text-white"
        >
          Open Training Center
        </button>
      </div>
    );
  }

  const res = lastTrainingResult;
  const pt = res?.config.problemType ?? "classification";
  const insights = res ? explainEvaluation(pt, res.metrics, language) : [];

  const renderMetricCards = () => {
    if (!res) return null;
    const m = res.metrics;
    const cards: { label: string; value: string }[] = [];

    // Strictly render ONLY metrics valid for the task type
    if (pt === "regression") {
      cards.push({ label: "R² Score", value: (m.r2 ?? 0).toFixed(4) });
      cards.push({ label: "RMSE", value: (m.rmse ?? 0).toFixed(4) });
      cards.push({ label: "MAE", value: (m.mae ?? 0).toFixed(4) });
      cards.push({ label: "MSE", value: (m.mse ?? 0).toFixed(4) });
    } else if (pt === "classification") {
      cards.push({ label: "Accuracy", value: `${((m.accuracy ?? 0) * 100).toFixed(2)}%` });
      cards.push({ label: "Precision (Macro)", value: `${((m.precision ?? 0) * 100).toFixed(2)}%` });
      cards.push({ label: "Recall (Macro)", value: `${((m.recall ?? 0) * 100).toFixed(2)}%` });
      cards.push({ label: "F1 Score (Macro)", value: `${((m.f1 ?? 0) * 100).toFixed(2)}%` });
      if (m.rocAuc !== undefined) cards.push({ label: "ROC-AUC", value: m.rocAuc.toFixed(4) });
    } else {
      cards.push({ label: "Silhouette Score", value: (m.silhouetteScore ?? 0).toFixed(4) });
      cards.push({ label: "Davies-Bouldin Index", value: (m.daviesBouldin ?? 0).toFixed(4) });
      cards.push({ label: "Calinski-Harabasz", value: (m.calinskiHarabasz ?? 0).toFixed(2) });
      cards.push({ label: "Clusters Found", value: String(m.nClusters ?? 0) });
      if ((m.noiseCount ?? 0) > 0) cards.push({ label: "Noise Points (-1)", value: String(m.noiseCount) });
    }

    if (m.cvMean !== undefined) {
      cards.push({ label: `CV Mean (${m.cvScores?.length}-Fold)`, value: `${m.cvMean.toFixed(4)} ± ${(m.cvStd ?? 0).toFixed(3)}` });
    }

    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
            <div className="text-xs text-slate-500 dark:text-[#98A4B0]">{c.label}</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-[#EDF1F5] mt-1.5">
              {c.value}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.evaluation}
          </h1>
          {res && (
            <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
              {getAlgorithmSpec(res.config.algorithm).name} · {res.config.problemType} · {res.durationMs} ms
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("inference")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-semibold text-slate-950"
          >
            <Rocket className="w-3.5 h-3.5" />
            {language === "fa" ? "استفاده و پیش‌بینی" : "Use / Predict"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("assistant")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
          >
            <Bot className="w-3.5 h-3.5 text-[#06B6D4]" />
            Explain with AI
          </button>
          <button
            type="button"
            onClick={() => onNavigate("code")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
          >
            <Code2 className="w-3.5 h-3.5" />
            View Python Code
          </button>
        </div>
      </div>

      {renderMetricCards()}

      {/* Plain-Language Interpretation */}
      {insights.length > 0 && (
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Result Interpretation</h2>
          <ul className="space-y-1.5 text-sm text-slate-600 dark:text-[#98A4B0]">
            {insights.map((line, i) => (
              <li key={i}>• {line}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Mathematical Model & Fitted Formula */}
      {res && (
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {language === "fa" ? "مدل ریاضی و معادله برازش‌شده" : "Mathematical Model & Learned Equation"}
          </h2>
          <div dir="ltr" className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-1.5">
              <div className="font-sans text-[11px] font-medium text-slate-500 dark:text-[#98A4B0]">General Formulation</div>
              <div className="text-[#06B6D4] break-words">{getAlgorithmSpec(res.config.algorithm).mathModel.equation}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-1.5">
              <div className="font-sans text-[11px] font-medium text-slate-500 dark:text-[#98A4B0]">Optimization Objective</div>
              <div className="text-slate-800 dark:text-slate-200 break-words">{getAlgorithmSpec(res.config.algorithm).mathModel.objective}</div>
            </div>
          </div>
          {res.visuals.fittedEquation && (
            <div dir="ltr" className="p-3.5 rounded-lg bg-[#0E5A72]/5 border border-[#14728F]/25 space-y-1">
              <div className="text-[11px] font-medium text-[#4BB2CC]">Fitted Model Equation (Learned Parameters)</div>
              <div className="font-mono text-xs text-slate-900 dark:text-[#EDF1F5] break-words">
                {res.visuals.fittedEquation}
              </div>
            </div>
          )}
          <div className="text-xs text-slate-500 dark:text-[#98A4B0]">
            {getAlgorithmSpec(res.config.algorithm).mathModel.variables}
          </div>
        </div>
      )}

      {/* Task-Specific Visualizations */}
      {res && pt === "regression" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Actual vs Predicted */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5] mb-3">Actual vs Predicted</h3>
            <RegressionScatterChart
              points={(res.visuals.actualVsPredicted ?? []).map((p) => ({ x: p.actual, y: p.predicted }))}
              xLabel="Actual"
              yLabel="Predicted"
              diagonal
            />
          </div>
          {/* Residual Plot */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5] mb-3">Residual Plot (Error vs Predicted)</h3>
            <RegressionScatterChart
              points={(res.visuals.residuals ?? []).map((p) => ({ x: p.predicted, y: p.residual }))}
              xLabel="Predicted"
              yLabel="Residual (Actual - Pred)"
              zeroLine
            />
          </div>
        </div>
      )}

      {res && pt === "classification" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Confusion Matrix */}
          {res.visuals.confusionMatrix && (
            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-x-auto">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5] mb-3">Confusion Matrix</h3>
              <table className="border-collapse text-xs mx-auto">
                <thead>
                  <tr>
                    <th className="p-2 text-slate-400 font-normal">Actual \ Pred</th>
                    {res.visuals.confusionMatrix.labels.map((l) => (
                      <th key={l} className="p-2 font-medium text-slate-700 dark:text-slate-300">
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {res.visuals.confusionMatrix.matrix.map((row, rIdx) => {
                    const maxVal = Math.max(1, ...res.visuals.confusionMatrix!.matrix.flat());
                    return (
                      <tr key={rIdx}>
                        <td className="p-2 font-medium text-slate-700 dark:text-slate-300 text-end">
                          {res.visuals.confusionMatrix!.labels[rIdx]}
                        </td>
                        {row.map((val, cIdx) => {
                          const alpha = 0.12 + (val / maxVal) * 0.78;
                          const bg = rIdx === cIdx ? `rgba(34, 197, 94, ${alpha})` : `rgba(239, 68, 68, ${val > 0 ? alpha : 0.05})`;
                          return (
                            <td
                              key={cIdx}
                              className="w-16 h-12 text-center font-mono tabular-nums font-semibold text-slate-900 dark:text-[#EDF1F5] border border-slate-200 dark:border-[#2E3640]"
                              style={{ backgroundColor: bg }}
                            >
                              {val}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ROC & Precision-Recall Curves */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5] mb-3">
              {res.visuals.rocCurve ? "ROC Curve & Precision-Recall" : "Top Feature Importances"}
            </h3>
            {res.visuals.rocCurve ? (
              <CurvePlot roc={res.visuals.rocCurve} pr={res.visuals.prCurve} />
            ) : res.visuals.featureImportance && res.visuals.featureImportance.length > 0 ? (
              <div className="space-y-2">
                {res.visuals.featureImportance.map((fi) => (
                  <div key={fi.feature} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{fi.feature}</span>
                      <span className="font-mono tabular-nums text-slate-500">{(fi.importance * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 rounded-md bg-slate-100 dark:bg-[#14171A] overflow-hidden">
                      <div className="h-full bg-[#0E5A72] dark:bg-[#3AA8C1]" style={{ width: `${Math.min(100, fi.importance * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">
                ROC Curve is plotted for binary classification tasks; macro OvR ROC-AUC is reported in the metric card above.
              </div>
            )}
          </div>
        </div>
      )}

      {res && pt === "clustering" && res.visuals.clusterPoints && (
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5] mb-3">
            Cluster Visualization ({res.visuals.xAxisLabel} vs {res.visuals.yAxisLabel})
          </h3>
          <ClusterScatterPlot points={res.visuals.clusterPoints} xLabel={res.visuals.xAxisLabel || "Dim 1"} yLabel={res.visuals.yAxisLabel || "Dim 2"} />
        </div>
      )}

      {/* Multi-Experiment Comparison Table */}
      {experiments.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Experiment Comparison Log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2E3640] text-slate-500 dark:text-[#98A4B0]">
                  <th className="py-2.5 px-4 text-start font-medium">Algorithm</th>
                  <th className="py-2.5 px-3 text-start font-medium">Task</th>
                  <th className="py-2.5 px-3 text-start font-medium">Dataset</th>
                  <th className="py-2.5 px-3 text-end font-medium">Primary Score</th>
                  <th className="py-2.5 px-3 text-end font-medium">Secondary</th>
                  <th className="py-2.5 px-3 text-end font-medium">Time</th>
                  <th className="py-2.5 px-4 text-end font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/70">
                {experiments.map((exp) => {
                  const m = exp.metrics;
                  const primary =
                    exp.problem_type === "regression"
                      ? `R² ${(m.r2 ?? 0).toFixed(4)}`
                      : exp.problem_type === "classification"
                      ? `Acc ${((m.accuracy ?? 0) * 100).toFixed(1)}%`
                      : `Sil ${(m.silhouetteScore ?? 0).toFixed(4)}`;
                  const secondary =
                    exp.problem_type === "regression"
                      ? `RMSE ${(m.rmse ?? 0).toFixed(3)}`
                      : exp.problem_type === "classification"
                      ? `F1 ${((m.f1 ?? 0) * 100).toFixed(1)}%`
                      : `K=${m.nClusters ?? 0}`;
                  return (
                    <tr key={exp.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-[#EDF1F5]">
                        {exp.algorithm.replace(/_/g, " ")}
                      </td>
                      <td className="py-2.5 px-3 capitalize text-slate-500 dark:text-[#98A4B0]">{exp.problem_type}</td>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-[#98A4B0]">{exp.dataset_name || "—"}</td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums">{primary}</td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-500">{secondary}</td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-500">{exp.duration_ms} ms</td>
                      <td className="py-2.5 px-4 text-end">
                        <button
                          type="button"
                          onClick={() => onDeleteExperiment(exp.id)}
                          className="text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const RegressionScatterChart: React.FC<{
  points: { x: number; y: number }[];
  xLabel: string;
  yLabel: string;
  diagonal?: boolean;
  zeroLine?: boolean;
}> = ({ points, xLabel, yLabel, diagonal, zeroLine }) => {
  if (points.length === 0) return <div className="text-xs text-slate-500">No data points</div>;
  const W = 420, H = 260, PAD = 42;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
  const minY = Math.min(...ys, zeroLine ? 0 : ys[0]), maxY = Math.max(...ys, zeroLine ? 0 : ys[0]) === minY ? minY + 1 : Math.max(...ys, zeroLine ? 0 : ys[0]);
  const sx = (v: number) => PAD + ((v - minX) / (maxX - minX)) * (W - PAD * 2);
  const sy = (v: number) => PAD + (H - PAD * 2) - ((v - minY) / (maxY - minY)) * (H - PAD * 2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-64">
      <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="currentColor" strokeOpacity="0.2" />
      <line x1={PAD} y1={PAD} x2={PAD} y2={H - PAD} stroke="currentColor" strokeOpacity="0.2" />
      {diagonal && <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={PAD} stroke="#06B6D4" strokeDasharray="4 4" />}
      {zeroLine && <line x1={PAD} y1={sy(0)} x2={W - PAD} y2={sy(0)} stroke="#06B6D4" strokeDasharray="4 4" />}
      {points.map((p, i) => (
        <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={3.2} fill="#2D8FA8" fillOpacity={0.82} />
      ))}
      <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#98A4B0">{xLabel}</text>
      <text x={12} y={H / 2} textAnchor="middle" fontSize="11" fill="#98A4B0" transform={`rotate(-90 12 ${H / 2})`}>{yLabel}</text>
    </svg>
  );
};

const CurvePlot: React.FC<{ roc: { fpr: number; tpr: number }[]; pr?: { recall: number; precision: number }[] }> = ({ roc, pr }) => {
  const W = 420, H = 260, PAD = 40;
  const sx = (v: number) => PAD + v * (W - PAD * 2);
  const sy = (v: number) => PAD + (1 - v) * (H - PAD * 2);
  const rocPath = roc.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.fpr).toFixed(1)},${sy(p.tpr).toFixed(1)}`).join(" ");
  const prPath = pr?.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.recall).toFixed(1)},${sy(p.precision).toFixed(1)}`).join(" ");

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56">
        <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={PAD} stroke="#98A4B0" strokeOpacity="0.3" strokeDasharray="4 4" />
        <path d={rocPath} fill="none" stroke="#2D8FA8" strokeWidth="2.5" />
        {prPath && <path d={prPath} fill="none" stroke="#06B6D4" strokeWidth="2" />}
        <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#98A4B0">FPR / Recall</text>
        <text x={12} y={H / 2} textAnchor="middle" fontSize="11" fill="#98A4B0" transform={`rotate(-90 12 ${H / 2})`}>TPR / Precision</text>
      </svg>
      <div className="flex items-center justify-center gap-6 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#2D8FA8]" /> ROC Curve</span>
        {prPath && <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#06B6D4]" /> Precision-Recall</span>}
      </div>
    </div>
  );
};

const ClusterScatterPlot: React.FC<{
  points: { x: number; y: number; cluster: number; label: string }[];
  xLabel: string;
  yLabel: string;
}> = ({ points, xLabel, yLabel }) => {
  const W = 680, H = 300, PAD = 45;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);
  const sx = (v: number) => PAD + ((v - minX) / (maxX - minX)) * (W - PAD * 2);
  const sy = (v: number) => PAD + (H - PAD * 2) - ((v - minY) / (maxY - minY)) * (H - PAD * 2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-72">
      {points.map((p, i) => (
        <circle
          key={i}
          cx={sx(p.x)}
          cy={sy(p.y)}
          r={4}
          fill={p.cluster === -1 ? "#EF4444" : CLUSTER_COLORS[p.cluster % CLUSTER_COLORS.length]}
          fillOpacity={0.85}
        />
      ))}
      <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#98A4B0">{xLabel}</text>
      <text x={14} y={H / 2} textAnchor="middle" fontSize="11" fill="#98A4B0" transform={`rotate(-90 14 ${H / 2})`}>{yLabel}</text>
    </svg>
  );
};
