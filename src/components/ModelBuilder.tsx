import React from "react";
import { Check, Sparkles, ArrowRight } from "lucide-react";
import type { AlgorithmId, DatasetProfile, DatasetRecord, Language, NavSection, ProblemType } from "../types.ts";
import { ALGORITHMS, getDefaultHyperparameters, recommendAlgorithms } from "../ml/algorithms.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface ModelBuilderProps {
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  language: Language;
  problemType: ProblemType;
  selectedAlgorithm: AlgorithmId;
  comparisonQueue: AlgorithmId[];
  hyperparameters: Record<string, number | string | boolean>;
  targetColumn: string | null;
  onChangeProblemType: (pt: ProblemType) => void;
  onSelectAlgorithm: (id: AlgorithmId) => void;
  onToggleComparison: (id: AlgorithmId) => void;
  onChangeHyperparam: (key: string, value: number | string | boolean) => void;
  onNavigate: (section: NavSection) => void;
}

export const ModelBuilder: React.FC<ModelBuilderProps> = ({
  profile,
  language,
  problemType,
  selectedAlgorithm,
  comparisonQueue,
  hyperparameters,
  targetColumn,
  onChangeProblemType,
  onSelectAlgorithm,
  onToggleComparison,
  onChangeHyperparam,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const filteredAlgos = ALGORITHMS.filter((a) => a.problemType === problemType);
  const currentSpec = ALGORITHMS.find((a) => a.id === selectedAlgorithm) ?? filteredAlgos[0];
  const recommendations = recommendAlgorithms(profile, problemType, targetColumn);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.builder}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Choose a problem type, review algorithm trade-offs, tune hyperparameters, and queue multiple algorithms for comparison.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("training")}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white whitespace-nowrap"
        >
          <span>Proceed to Training Center</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Problem Type Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl w-fit">
        {(["regression", "classification", "clustering"] as ProblemType[]).map((pt) => (
          <button
            key={pt}
            type="button"
            onClick={() => onChangeProblemType(pt)}
            className={`px-4 py-2 rounded-lg text-xs font-medium capitalize transition-colors ${
              problemType === pt
                ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
            }`}
          >
            {pt}
          </button>
        ))}
      </div>

      {/* Automatic Recommendations */}
      {recommendations.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
            <Sparkles className="w-3.5 h-3.5 text-[#06B6D4]" />
            <span>Recommended Algorithms for Active Dataset</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {recommendations.map((rec) => {
              const spec = ALGORITHMS.find((a) => a.id === rec.algorithmId);
              if (!spec) return null;
              return (
                <button
                  key={rec.algorithmId}
                  type="button"
                  onClick={() => onSelectAlgorithm(rec.algorithmId)}
                  className={`p-3 rounded-lg border text-start transition-colors ${
                    selectedAlgorithm === rec.algorithmId
                      ? "bg-[#0E5A72]/10 border-[#0E5A72]"
                      : "bg-slate-50 dark:bg-[#14171A] border-slate-200 dark:border-[#2E3640] hover:border-[#14728F]/40"
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">{spec.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-[#98A4B0] mt-1">{rec.reason}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Algorithm Selector Grid */}
        <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 content-start">
          {filteredAlgos.map((algo) => {
            const isSelected = currentSpec.id === algo.id;
            const inCompare = comparisonQueue.includes(algo.id);
            return (
              <div
                key={algo.id}
                className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
                  isSelected
                    ? "bg-white dark:bg-[#222830] border-[#0E5A72]"
                    : "bg-white dark:bg-[#222830] border-slate-200 dark:border-[#2E3640]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAlgorithm(algo.id)}
                      className="text-start"
                    >
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">{algo.name}</h3>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">{algo.sklearnClass}</div>
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#98A4B0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inCompare}
                        onChange={() => onToggleComparison(algo.id)}
                        className="accent-[#06B6D4]"
                      />
                      Compare
                    </label>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-[#98A4B0] mt-2.5 leading-relaxed">{algo.description}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-[#2E3640] flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-[#98A4B0]">{algo.hyperparameters.length} tunable params</span>
                  <button
                    type="button"
                    onClick={() => onSelectAlgorithm(algo.id)}
                    className={`inline-flex items-center gap-1 font-medium ${
                      isSelected ? "text-[#0B4D63] dark:text-[#4BB2CC]" : "text-slate-600 dark:text-slate-300 hover:text-[#4BB2CC]"
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                    {isSelected ? "Selected" : "Configure"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Algorithm Details & Hyperparameters */}
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-5 h-fit">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">{currentSpec.name}</h2>
            <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1">{currentSpec.description}</p>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-[#2E3640] space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {language === "fa" ? "مدل ریاضی (Mathematical Model)" : "Mathematical Model"}
            </div>
            <div dir="ltr" className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-2 font-mono text-[11px] leading-relaxed">
              <div>
                <div className="text-[10px] text-slate-400 uppercase font-sans">Prediction / Formulation</div>
                <div className="text-[#06B6D4] break-words mt-0.5">{currentSpec.mathModel.equation}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase font-sans">Objective / Loss</div>
                <div className="text-slate-800 dark:text-slate-200 break-words mt-0.5">{currentSpec.mathModel.objective}</div>
              </div>
              <div className="font-sans text-[11px] text-slate-500 dark:text-[#98A4B0] pt-1 border-t border-slate-200 dark:border-[#2E3640]/80">
                {currentSpec.mathModel.variables}
              </div>
            </div>
          </div>

          <div className="space-y-3 text-xs pt-2 border-t border-slate-200 dark:border-[#2E3640]">
            <div>
              <div className="font-semibold text-slate-900 dark:text-[#EDF1F5] mb-1">Use Cases</div>
              <ul className="list-disc list-inside text-slate-500 dark:text-[#98A4B0] space-y-0.5">
                {currentSpec.useCases.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-[#22C55E] mb-1">Advantages</div>
              <ul className="list-disc list-inside text-slate-500 dark:text-[#98A4B0] space-y-0.5">
                {currentSpec.advantages.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-amber-500 mb-1">Limitations</div>
              <ul className="list-disc list-inside text-slate-500 dark:text-[#98A4B0] space-y-0.5">
                {currentSpec.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-[#2E3640] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Hyperparameters</span>
              <button
                type="button"
                onClick={() => {
                  const defs = getDefaultHyperparameters(currentSpec.id);
                  for (const [k, v] of Object.entries(defs)) onChangeHyperparam(k, v);
                }}
                className="text-[11px] text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
              >
                Reset defaults
              </button>
            </div>

            {currentSpec.hyperparameters.map((hp) => {
              const val = hyperparameters[hp.key] ?? hp.defaultValue;
              return (
                <div key={hp.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-medium text-slate-800 dark:text-slate-200">{hp.label}</label>
                    <span className="font-mono text-slate-500 dark:text-[#98A4B0]">{String(val)}</span>
                  </div>
                  {hp.type === "boolean" ? (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-[#98A4B0]">
                      <input
                        type="checkbox"
                        checked={Boolean(val)}
                        onChange={(e) => onChangeHyperparam(hp.key, e.target.checked)}
                        className="accent-[#0E5A72]"
                      />
                      Enabled
                    </label>
                  ) : hp.type === "select" ? (
                    <select
                      value={String(val)}
                      onChange={(e) => onChangeHyperparam(hp.key, e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                    >
                      {hp.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min={hp.min}
                      max={hp.max}
                      step={hp.step ?? 1}
                      value={Number(val)}
                      onChange={(e) => onChangeHyperparam(hp.key, Number(e.target.value))}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
                    />
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-[#98A4B0]">{hp.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
