import React, { useState } from "react";
import { Play } from "lucide-react";
import type { DatasetProfile, DatasetRecord, Language, NavSection, SubscriptionSummary } from "../../types.ts";
import {
  runAnomalyDetection,
  runAssociationRules,
  runDimensionalityReduction,
  runRecommendationEngine,
  runTimeSeriesForecast,
  type AnomalyResult,
  type AssociationResult,
  type DimReductionResult,
  type RecommendationResult,
  type TimeSeriesResult,
} from "../../ml/unsupervisedAndSpecialized.ts";
import { ProLockCard } from "../ProLockCard.tsx";

interface SpecializedMLStudioProps {
  projectId: string;
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  language: Language;
  subscription: SubscriptionSummary;
  onNavigate: (section: NavSection) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

type StudioTab = "dim_reduction" | "association" | "anomaly" | "timeseries" | "recommendations";

const SAMPLE_TRANSACTIONS = `bread, milk, butter
bread, diaper, beer, eggs
milk, diaper, beer, cola
bread, milk, diaper, beer
bread, milk, diaper, cola
bread, milk, butter, eggs`;

const SAMPLE_RATINGS = `u1,item_a,5
u1,item_b,4
u1,item_c,2
u2,item_a,5
u2,item_c,1
u2,item_d,4
u3,item_b,5
u3,item_d,4
u3,item_e,5
u4,item_a,4
u4,item_b,4
u4,item_e,5`;

const SAMPLE_TS = "112, 118, 132, 129, 121, 135, 148, 148, 136, 119, 104, 118, 115, 126, 141, 135, 125, 149, 170, 170, 158, 133, 114, 140";

export const SpecializedMLStudio: React.FC<SpecializedMLStudioProps> = ({
  projectId,
  activeDataset,
  profile,
  language,
  subscription,
  onNavigate,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [tab, setTab] = useState<StudioTab>("dim_reduction");
  const [drAlgo, setDrAlgo] = useState<"pca" | "kernel_pca" | "lda_reduction" | "tsne" | "nmf">("pca");
  const [assocAlgo, setAssocAlgo] = useState<"apriori" | "fp_growth" | "eclat">("apriori");
  const [anomAlgo, setAnomAlgo] = useState<"isolation_forest" | "one_class_svm" | "lof" | "elliptic_envelope">("isolation_forest");
  const [tsAlgo, setTsAlgo] = useState<"arima" | "sarima" | "exponential_smoothing">("arima");
  const [recAlgo, setRecAlgo] = useState<"content_based_rec" | "user_cf" | "item_cf" | "matrix_factorization" | "svd_rec" | "als_rec" | "hybrid_rec">("matrix_factorization");

  const [txInput, setTxInput] = useState(SAMPLE_TRANSACTIONS);
  const [minSupport, setMinSupport] = useState(0.3);
  const [minConfidence, setMinConfidence] = useState(0.5);
  const [contamination, setContamination] = useState(0.08);
  const [tsInput, setTsInput] = useState(SAMPLE_TS);
  const [tsHorizon, setTsHorizon] = useState(6);
  const [ratingsInput, setRatingsInput] = useState(SAMPLE_RATINGS);
  const [targetUser, setTargetUser] = useState("u1");

  const [drRes, setDrRes] = useState<DimReductionResult | null>(null);
  const [assocRes, setAssocRes] = useState<AssociationResult | null>(null);
  const [anomRes, setAnomRes] = useState<AnomalyResult | null>(null);
  const [tsRes, setTsRes] = useState<TimeSeriesResult | null>(null);
  const [recRes, setRecRes] = useState<RecommendationResult | null>(null);

  if (subscription.tier !== "pro") {
    return (
      <ProLockCard
        language={language}
        titleFa="استودیو یادگیری ماشین تخصصی (۵ دسته پیشرفته)"
        titleEn="Specialized ML Studio (5 Advanced Categories)"
        descriptionFa="کاهش ابعاد (PCA, Kernel PCA, LDA, t-SNE, NMF)، قوانین انجمنی، تشخیص ناهنجاری، پیش‌بینی سری زمانی و سیستم‌های پیشنهاددهنده در نسخه پرو فعال می‌شوند."
        descriptionEn="Unlock Dimensionality Reduction, Association Rules, Anomaly Detection, Time Series Forecasting, and Recommendation Systems with Pro."
        benefitsFa={[
          "PCA، Kernel PCA، LDA، t-SNE و NMF با مصورسازی دوبعدی",
          "Apriori، FP-Growth و Eclat با Support / Confidence / Lift",
          "Isolation Forest، One-Class SVM، LOF و Elliptic Envelope",
          "ARIMA، SARIMA، Holt-Winters و ۷ روش پیشنهاددهنده",
        ]}
        benefitsEn={[
          "PCA, Kernel PCA, LDA, t-SNE & NMF with 2D scatter plots",
          "Apriori, FP-Growth & Eclat with Support / Confidence / Lift",
          "Isolation Forest, One-Class SVM, LOF & Elliptic Envelope",
          "ARIMA, SARIMA, Holt-Winters & 7 Recommendation engines",
        ]}
        onUpgrade={() => onNavigate("pricing")}
      />
    );
  }

  const persistRun = (category: string, algorithm: string, metrics: Record<string, unknown>, result: unknown) => {
    fetch("/api/ml/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({
        projectId,
        datasetId: activeDataset?.id ?? null,
        category,
        algorithm,
        engine: "native-ts",
        metrics,
        result,
      }),
    }).catch(() => {});
  };

  const handleRunDR = () => {
    if (!activeDataset || !profile || profile.numericColumns.length < 2) {
      onNotify(isFa ? "دیتاست مناسب لازم است" : "Dataset required", isFa ? "ابتدا دیتاستی با حداقل ۲ ستون عددی در کاوشگر داده بارگذاری کنید." : "Load a dataset with at least 2 numeric columns.", "warning");
      return;
    }
    try {
      const labelCol = profile.categoricalColumns[0];
      const res = runDimensionalityReduction(activeDataset.rows, profile.numericColumns.slice(0, 8), drAlgo, 2, labelCol);
      setDrRes(res);
      persistRun("dimensionality_reduction", drAlgo, { explainedVarianceRatio: res.explainedVarianceRatio }, res);
      onNotify(isFa ? "کاهش ابعاد اجرا شد" : "Projection complete", drAlgo.toUpperCase(), "success");
    } catch (err) {
      onNotify("Error", err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleRunAssoc = () => {
    try {
      const txs = txInput.split("\n").map((line) => line.split(",").map((s) => s.trim()).filter(Boolean)).filter((x) => x.length > 0);
      const res = runAssociationRules(txs, assocAlgo, minSupport, minConfidence);
      setAssocRes(res);
      persistRun("association_rules", assocAlgo, { rulesCount: res.rules.length, itemsetsCount: res.frequentItemsets.length }, res);
      onNotify(isFa ? "قوانین انجمنی استخراج شد" : "Rules discovered", `${res.rules.length} rules`, "success");
    } catch (err) {
      onNotify("Error", err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleRunAnomaly = () => {
    if (!activeDataset || !profile || profile.numericColumns.length < 1) {
      onNotify(isFa ? "دیتاست مناسب لازم است" : "Dataset required", isFa ? "دیتاستی با حداقل ۱ ستون عددی بارگذاری کنید." : "Load a dataset with at least 1 numeric column.", "warning");
      return;
    }
    try {
      const res = runAnomalyDetection(activeDataset.rows, profile.numericColumns.slice(0, 8), anomAlgo, contamination);
      setAnomRes(res);
      persistRun("anomaly_detection", anomAlgo, { anomalyCount: res.anomalyCount, totalRows: res.totalRows }, res);
      onNotify(isFa ? "تشخیص ناهنجاری کامل شد" : "Anomaly scan complete", `${res.anomalyCount} outliers flagged`, "success");
    } catch (err) {
      onNotify("Error", err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleRunTS = () => {
    try {
      const vals = tsInput.split(/[,\s\n]+/).map(Number).filter(Number.isFinite);
      const res = runTimeSeriesForecast(vals, tsAlgo, tsHorizon);
      setTsRes(res);
      persistRun("time_series", tsAlgo, { mae: res.mae, rmse: res.rmse, mape: res.mape }, res);
      onNotify(isFa ? "پیش‌بینی سری زمانی انجام شد" : "Forecast ready", `RMSE ${res.rmse}`, "success");
    } catch (err) {
      onNotify("Error", err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleRunRec = () => {
    try {
      const interactions = ratingsInput
        .split("\n")
        .map((line) => line.split(",").map((s) => s.trim()))
        .filter((p) => p.length >= 3 && Number.isFinite(Number(p[2])))
        .map(([userId, itemId, rating]) => ({ userId, itemId, rating: Number(rating) }));
      const res = runRecommendationEngine(interactions, recAlgo, targetUser.trim(), 5);
      setRecRes(res);
      persistRun("recommendation", recAlgo, { rmse: res.rmse }, res);
      onNotify(isFa ? "پیشنهادها تولید شد" : "Recommendations ready", `RMSE ${res.rmse}`, "success");
    } catch (err) {
      onNotify("Error", err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const tabs: { id: StudioTab; labelFa: string; labelEn: string }[] = [
    { id: "dim_reduction", labelFa: "کاهش ابعاد", labelEn: "Dim Reduction" },
    { id: "association", labelFa: "قوانین انجمنی", labelEn: "Association Rules" },
    { id: "anomaly", labelFa: "تشخیص ناهنجاری", labelEn: "Anomaly Detection" },
    { id: "timeseries", labelFa: "سری زمانی", labelEn: "Time Series" },
    { id: "recommendations", labelFa: "پیشنهاددهنده", labelEn: "Recommendations" },
  ];

  // SVG scatter plot helper
  const renderScatter = (pts: { x: number; y: number; label?: string }[]) => {
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const colors = ["#4BB2CC", "#0E5A72", "#68B684", "#D99A4E", "#B86B77"];
    const uniqueLabels = Array.from(new Set(pts.map((p) => p.label ?? "")));
    return (
      <svg viewBox="0 0 560 280" className="w-full h-72 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A]">
        {pts.map((p, i) => {
          const cx = 36 + ((p.x - minX) / Math.max(1e-6, maxX - minX)) * 490;
          const cy = 248 - ((p.y - minY) / Math.max(1e-6, maxY - minY)) * 215;
          const ci = uniqueLabels.indexOf(p.label ?? "") % colors.length;
          return <circle key={i} cx={cx} cy={cy} r={3.6} fill={colors[ci]} fillOpacity={0.85} />;
        })}
      </svg>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {isFa ? "استودیو یادگیری ماشین تخصصی" : "Specialized ML Studio"}
        </h1>
        <p className="text-xs text-[#4F5D6B] dark:text-[#98A4B0]">
          {isFa
            ? "محیط اجرای واقعی الگوریتم‌های غیرنظارتی، قوانین انجمنی، تشخیص ناهنجاری، سری زمانی و پیشنهاددهنده"
            : "Dedicated execution workflows for unsupervised learning, market baskets, outliers, forecasting, and recommendations."}
        </p>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
              tab === t.id
                ? "bg-[#0E5A72] text-white"
                : "border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026]"
            }`}
          >
            {isFa ? t.labelFa : t.labelEn}
          </button>
        ))}
      </div>

      {tab === "dim_reduction" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={drAlgo} onChange={(e) => setDrAlgo(e.target.value as typeof drAlgo)} className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
              <option value="pca">PCA</option>
              <option value="kernel_pca">Kernel PCA (RBF)</option>
              <option value="lda_reduction">LDA Projection</option>
              <option value="tsne">t-SNE</option>
              <option value="nmf">NMF</option>
            </select>
            <button type="button" onClick={handleRunDR} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
              <Play className="w-3.5 h-3.5" />
              {isFa ? "اجرا روی دیتاست فعال" : "Run on Active Dataset"}
            </button>
            <span className="text-xs text-[#64748B]">
              {activeDataset ? `${activeDataset.name} (${profile?.numericColumns.length ?? 0} num cols)` : isFa ? "دیتاست فعالی انتخاب نشده" : "No active dataset"}
            </span>
          </div>
          {drRes && (
            <div className="space-y-3">
              <div className="text-xs text-[#4F5D6B] dark:text-[#A4B2BF] tabular-nums">
                {drRes.note} {drRes.explainedVarianceRatio.length > 0 && `· Explained Variance: ${drRes.explainedVarianceRatio.map((v) => `${(v * 100).toFixed(1)}%`).join(" / ")}`}
              </div>
              {renderScatter(drRes.points)}
            </div>
          )}
        </div>
      )}

      {tab === "association" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-xs font-medium">{isFa ? "تراکنش‌ها (هر سطر یک سبد، آیتم‌ها با کاما جدا شوند)" : "Transactions (one basket per line, comma-separated)"}</label>
              <textarea value={txInput} onChange={(e) => setTxInput(e.target.value)} rows={6} dir="ltr" className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] p-3 text-xs font-mono" />
            </div>
            <div className="space-y-3">
              <select value={assocAlgo} onChange={(e) => setAssocAlgo(e.target.value as typeof assocAlgo)} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
                <option value="apriori">Apriori</option>
                <option value="fp_growth">FP-Growth</option>
                <option value="eclat">Eclat</option>
              </select>
              <div className="space-y-1">
                <label className="text-xs tabular-nums">Min Support: {minSupport.toFixed(2)}</label>
                <input type="range" min={0.1} max={0.9} step={0.05} value={minSupport} onChange={(e) => setMinSupport(Number(e.target.value))} className="w-full" />
              </div>
              <div className="space-y-1">
                <label className="text-xs tabular-nums">Min Confidence: {minConfidence.toFixed(2)}</label>
                <input type="range" min={0.1} max={1} step={0.05} value={minConfidence} onChange={(e) => setMinConfidence(Number(e.target.value))} className="w-full" />
              </div>
              <button type="button" onClick={handleRunAssoc} className="w-full py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
                {isFa ? "استخراج قوانین انجمنی" : "Mine Association Rules"}
              </button>
            </div>
          </div>

          {assocRes && (
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-[#2E3640] text-[#64748B]">
                    <th className="py-2 text-start">{isFa ? "مقدم" : "Antecedent"}</th>
                    <th className="py-2 text-start">{isFa ? "تالی" : "Consequent"}</th>
                    <th className="py-2 text-start">Support</th>
                    <th className="py-2 text-start">Confidence</th>
                    <th className="py-2 text-start">Lift</th>
                  </tr>
                </thead>
                <tbody>
                  {assocRes.rules.map((r, i) => (
                    <tr key={i} className="border-b border-[#E2E8F0]/60 dark:border-[#2E3640]/60 last:border-0">
                      <td className="py-2 font-mono">{r.antecedents.join(", ")}</td>
                      <td className="py-2 font-mono">{r.consequents.join(", ")}</td>
                      <td className="py-2">{r.support.toFixed(3)}</td>
                      <td className="py-2">{r.confidence.toFixed(3)}</td>
                      <td className="py-2 font-semibold text-[#0B4D63] dark:text-[#4BB2CC]">{r.lift.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "anomaly" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={anomAlgo} onChange={(e) => setAnomAlgo(e.target.value as typeof anomAlgo)} className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
              <option value="isolation_forest">Isolation Forest</option>
              <option value="one_class_svm">One-Class SVM</option>
              <option value="lof">Local Outlier Factor (LOF)</option>
              <option value="elliptic_envelope">Elliptic Envelope</option>
            </select>
            <label className="text-xs flex items-center gap-2 tabular-nums">
              Contamination: {Math.round(contamination * 100)}%
              <input type="range" min={0.02} max={0.3} step={0.02} value={contamination} onChange={(e) => setContamination(Number(e.target.value))} />
            </label>
            <button type="button" onClick={handleRunAnomaly} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
              <Play className="w-3.5 h-3.5" />
              {isFa ? "اسکن ناهنجاری" : "Scan Anomalies"}
            </button>
          </div>
          {anomRes && (
            <div className="space-y-3">
              <div className="text-xs text-[#4F5D6B] dark:text-[#A4B2BF] tabular-nums">
                {isFa ? `${anomRes.anomalyCount} ناهنجاری از ${anomRes.totalRows} سطر شناسایی شد.` : `${anomRes.anomalyCount} anomalies detected out of ${anomRes.totalRows} rows.`}
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-[#2E3640] text-[#64748B]">
                      <th className="py-2 text-start">Row #</th>
                      <th className="py-2 text-start">Score</th>
                      <th className="py-2 text-start">Status</th>
                      <th className="py-2 text-start">Preview</th>
                    </tr>
                  </thead>
                  <tbody>
                    {anomRes.scores.slice(0, 25).map((s) => (
                      <tr key={s.index} className="border-b border-[#E2E8F0]/60 dark:border-[#2E3640]/60">
                        <td className="py-1.5">{s.index}</td>
                        <td className="py-1.5 font-mono">{s.score.toFixed(4)}</td>
                        <td className={`py-1.5 font-medium ${s.isAnomaly ? "text-amber-600 dark:text-amber-400" : "text-[#64748B]"}`}>
                          {s.isAnomaly ? "Anomaly" : "Normal"}
                        </td>
                        <td className="py-1.5 font-mono text-[11px] truncate max-w-md">{JSON.stringify(s.preview)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "timeseries" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-xs font-medium">{isFa ? "مقادیر عددی مرتب‌شده بر اساس زمان" : "Chronologically ordered numeric series"}</label>
              <textarea value={tsInput} onChange={(e) => setTsInput(e.target.value)} rows={4} dir="ltr" className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] p-3 text-xs font-mono" />
            </div>
            <div className="space-y-3">
              <select value={tsAlgo} onChange={(e) => setTsAlgo(e.target.value as typeof tsAlgo)} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
                <option value="arima">ARIMA</option>
                <option value="sarima">SARIMA (Seasonal)</option>
                <option value="exponential_smoothing">Exponential Smoothing (Holt-Winters)</option>
              </select>
              <label className="block text-xs tabular-nums">
                Horizon: {tsHorizon} steps
                <input type="range" min={3} max={20} value={tsHorizon} onChange={(e) => setTsHorizon(Number(e.target.value))} className="w-full mt-1" />
              </label>
              <button type="button" onClick={handleRunTS} className="w-full py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
                {isFa ? "اجرای پیش‌بینی زمانی" : "Run Forecast"}
              </button>
            </div>
          </div>

          {tsRes && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-6 text-xs tabular-nums">
                <span>MAE: <strong>{tsRes.mae}</strong></span>
                <span>RMSE: <strong>{tsRes.rmse}</strong></span>
                <span>MAPE: <strong>{tsRes.mape}%</strong></span>
              </div>
              {(() => {
                const allVals = tsRes.history.flatMap((h) => [h.actual, h.forecast ?? h.actual]);
                const minV = Math.min(...allVals);
                const maxV = Math.max(...allVals);
                const xOf = (i: number) => 30 + (i / Math.max(1, tsRes.history.length - 1)) * 500;
                const yOf = (v: number) => 200 - ((v - minV) / Math.max(1e-6, maxV - minV)) * 165;
                const actualPath = tsRes.history.filter((h) => h.type !== "future").map((h, i) => `${i === 0 ? "M" : "L"} ${xOf(h.step - 1)} ${yOf(h.actual)}`).join(" ");
                const fcPts = tsRes.history.filter((h) => h.forecast !== undefined);
                const fcPath = fcPts.map((h, i) => `${i === 0 ? "M" : "L"} ${xOf(h.step - 1)} ${yOf(h.forecast!)}`).join(" ");
                return (
                  <svg viewBox="0 0 560 225" className="w-full h-56 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A]">
                    <path d={actualPath} fill="none" stroke="#98A4B0" strokeWidth={2} />
                    <path d={fcPath} fill="none" stroke="#4BB2CC" strokeWidth={2.4} strokeDasharray="5 3" />
                  </svg>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {tab === "recommendations" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-xs font-medium">{isFa ? "تعاملات (userId,itemId,rating)" : "Interactions (userId,itemId,rating)"}</label>
              <textarea value={ratingsInput} onChange={(e) => setRatingsInput(e.target.value)} rows={6} dir="ltr" className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] p-3 text-xs font-mono" />
            </div>
            <div className="space-y-3">
              <select value={recAlgo} onChange={(e) => setRecAlgo(e.target.value as typeof recAlgo)} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
                <option value="matrix_factorization">Matrix Factorization (SGD)</option>
                <option value="svd_rec">SVD Recommendation</option>
                <option value="als_rec">ALS Recommendation</option>
                <option value="user_cf">User-Based CF</option>
                <option value="item_cf">Item-Based CF</option>
                <option value="content_based_rec">Content-Based Filtering</option>
                <option value="hybrid_rec">Hybrid Recommender</option>
              </select>
              <input value={targetUser} onChange={(e) => setTargetUser(e.target.value)} placeholder="Target userId (e.g. u1)" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs" />
              <button type="button" onClick={handleRunRec} className="w-full py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
                {isFa ? "تولید پیشنهادها" : "Generate Recommendations"}
              </button>
            </div>
          </div>

          {recRes && (
            <div className="space-y-2 text-xs tabular-nums">
              <div className="text-[#4F5D6B] dark:text-[#A4B2BF]">
                Target: <strong>{recRes.targetUser}</strong> · RMSE: <strong>{recRes.rmse}</strong> · {recRes.usersCount} users / {recRes.itemsCount} items
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {recRes.recommendations.map((r, i) => (
                  <div key={r.itemId} className="rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] px-3 py-2 flex items-center justify-between">
                    <span className="font-mono">#{i + 1} {r.itemId}</span>
                    <span className="font-semibold text-[#0B4D63] dark:text-[#4BB2CC]">{r.predictedScore.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
