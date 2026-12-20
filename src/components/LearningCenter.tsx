import React, { useState } from "react";
import { CheckCircle2, Bot, ArrowRight, Play } from "lucide-react";
import type { Language, LearningProgressItem, NavSection } from "../types.ts";
import { LEARNING_MODULES, type LessonModule } from "../data/lessons.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface LearningCenterProps {
  progress: LearningProgressItem[];
  language: Language;
  onUpdateProgress: (moduleId: number, completed: boolean, quizScore: number, notes?: string) => Promise<void>;
  onAskAIWithPrompt: (prompt: string) => void;
  onNavigate: (section: NavSection) => void;
}

export const LearningCenter: React.FC<LearningCenterProps> = ({
  progress,
  language,
  onUpdateProgress,
  onAskAIWithPrompt,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const [activeId, setActiveId] = useState(1);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [submittedQuiz, setSubmittedQuiz] = useState<Record<number, number>>({});
  const [complexityLevel, setComplexityLevel] = useState(3);
  const [kClustersDemo, setKClustersDemo] = useState(3);

  const activeLesson = LEARNING_MODULES.find((m) => m.id === activeId) ?? LEARNING_MODULES[0];
  const progMap = new Map(progress.map((p) => [p.module_id, p]));
  const activeProg = progMap.get(activeLesson.id);
  const completedCount = progress.filter((p) => p.completed === 1).length;

  const handleSubmitQuiz = async (lesson: LessonModule) => {
    let correct = 0;
    lesson.quiz.forEach((q, idx) => {
      if (selectedAnswers[`${lesson.id}_${idx}`] === q.correctIndex) correct++;
    });
    const scorePct = Math.round((correct / Math.max(1, lesson.quiz.length)) * 100);
    setSubmittedQuiz((prev) => ({ ...prev, [lesson.id]: scorePct }));
    await onUpdateProgress(lesson.id, scorePct >= 50 || Boolean(activeProg?.completed), scorePct, activeProg?.notes ?? "");
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.learning}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Structured 15-module Machine Learning curriculum with interactive diagrams, Python examples, and tracked quizzes.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 dark:text-[#98A4B0] tabular-nums">
          Progress: <strong className="text-slate-900 dark:text-[#EDF1F5]">{completedCount} / 15</strong> modules completed
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Curriculum Sidebar */}
        <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] divide-y divide-slate-100 dark:divide-[#2E3640]/70 max-h-[680px] overflow-y-auto">
          {LEARNING_MODULES.map((m) => {
            const p = progMap.get(m.id);
            const isActive = m.id === activeLesson.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveId(m.id)}
                className={`w-full px-4 py-3 text-start flex items-start justify-between gap-2 transition-colors ${
                  isActive ? "bg-[#0E5A72]/10" : "hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-[#EDF1F5] truncate">
                    {String(m.id).padStart(2, "0")}. {m.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#98A4B0] mt-0.5">
                    {m.level} · {m.durationMin} min
                  </div>
                </div>
                {p?.completed === 1 && <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>

        {/* Active Lesson Content */}
        <div className="lg:col-span-3 space-y-5">
          <div className="p-6 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#2E3640]">
              <div>
                <div className="text-xs text-[#4BB2CC] font-medium">
                  Module {activeLesson.id} · {activeLesson.level} · {activeLesson.durationMin} min
                </div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-[#EDF1F5] mt-1">{activeLesson.title}</h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onAskAIWithPrompt(
                      `Explain Module ${activeLesson.id} (${activeLesson.title}) tailored to a ${activeLesson.level} learner, using a concrete example.`
                    );
                    onNavigate("assistant");
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-800 dark:text-[#EDF1F5]"
                >
                  <Bot className="w-3.5 h-3.5 text-[#06B6D4]" />
                  Ask AI Tutor
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProgress(
                      activeLesson.id,
                      !(activeProg?.completed === 1),
                      activeProg?.quiz_score ?? 0,
                      activeProg?.notes ?? ""
                    )
                  }
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium ${
                    activeProg?.completed === 1
                      ? "bg-[#22C55E] text-slate-950"
                      : "bg-[#0E5A72] text-white"
                  }`}
                >
                  {activeProg?.completed === 1 ? "Completed" : "Mark Complete"}
                </button>
              </div>
            </div>

            {/* Concept Explanation */}
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {activeLesson.explanation.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>

            {/* Interactive Concept Illustration */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-[#EDF1F5]">Interactive Concept Diagram</span>
                {activeLesson.visualType === "overfitting_curve" && (
                  <label className="flex items-center gap-2 text-slate-500">
                    <span>Polynomial / Tree Complexity: {complexityLevel}</span>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      value={complexityLevel}
                      onChange={(e) => setComplexityLevel(Number(e.target.value))}
                      className="accent-[#0E5A72]"
                    />
                  </label>
                )}
                {activeLesson.visualType === "kmeans_centroids" && (
                  <label className="flex items-center gap-2 text-slate-500">
                    <span>Clusters (K): {kClustersDemo}</span>
                    <input
                      type="range"
                      min={2}
                      max={5}
                      value={kClustersDemo}
                      onChange={(e) => setKClustersDemo(Number(e.target.value))}
                      className="accent-[#06B6D4]"
                    />
                  </label>
                )}
              </div>
              <LessonDiagram visualType={activeLesson.visualType} complexity={complexityLevel} kClusters={kClustersDemo} />
            </div>

            {/* Real-world examples & Practice */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5] mb-2">Real-World Applications</div>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-[#98A4B0]">
                  {activeLesson.realWorldExamples.map((ex, i) => (
                    <li key={i}>• {ex}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] flex flex-col justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5] mb-1.5">Hands-On Studio Exercise</div>
                  <p className="text-xs text-slate-600 dark:text-[#98A4B0] leading-relaxed">{activeLesson.practicalExercise}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("explorer")}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B4D63] dark:text-[#4BB2CC] hover:underline w-fit"
                >
                  <Play className="w-3 h-3" />
                  Try in Studio
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Python Example */}
            <div className="rounded-xl bg-[#0D1017] border border-slate-800 overflow-hidden">
              <div className="px-4 py-2 bg-[#1B2026] border-b border-slate-800 text-xs font-mono text-slate-400">
                Scikit-Learn Example
              </div>
              <pre className="p-4 text-xs font-mono text-[#E2E8F0] overflow-x-auto leading-6">
                {activeLesson.pythonExample}
              </pre>
            </div>

            {/* Knowledge Check Quiz */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Knowledge Check</h3>
                {(submittedQuiz[activeLesson.id] !== undefined || (activeProg?.quiz_score ?? 0) > 0) && (
                  <span className="text-xs font-mono text-[#22C55E] tabular-nums">
                    Best Score: {Math.max(submittedQuiz[activeLesson.id] ?? 0, activeProg?.quiz_score ?? 0)}%
                  </span>
                )}
              </div>

              {activeLesson.quiz.map((q, qIdx) => {
                const chosen = selectedAnswers[`${activeLesson.id}_${qIdx}`];
                const isSubmitted = submittedQuiz[activeLesson.id] !== undefined;
                return (
                  <div key={qIdx} className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-2.5">
                    <div className="text-xs font-medium text-slate-900 dark:text-[#EDF1F5]">
                      {qIdx + 1}. {q.question}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oIdx) => (
                        <label key={oIdx} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="radio"
                            name={`quiz_${activeLesson.id}_${qIdx}`}
                            checked={chosen === oIdx}
                            onChange={() =>
                              setSelectedAnswers((prev) => ({ ...prev, [`${activeLesson.id}_${qIdx}`]: oIdx }))
                            }
                            className="accent-[#0E5A72]"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                    {isSubmitted && (
                      <div
                        className={`text-xs mt-2 ${
                          chosen === q.correctIndex ? "text-[#22C55E]" : "text-amber-500"
                        }`}
                      >
                        {chosen === q.correctIndex ? "Correct: " : "Review: "}
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => handleSubmitQuiz(activeLesson)}
                className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
              >
                Check Answers
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const LessonDiagram: React.FC<{ visualType: LessonModule["visualType"]; complexity: number; kClusters: number }> = ({
  visualType,
  complexity,
  kClusters,
}) => {
  if (visualType === "overfitting_curve") {
    // Interactive curve showing Underfit -> Balanced -> Overfit as complexity slider moves
    const pts = [
      { x: 40, y: 120 },
      { x: 100, y: 95 },
      { x: 160, y: 105 },
      { x: 220, y: 65 },
      { x: 280, y: 72 },
      { x: 340, y: 40 },
      { x: 400, y: 48 },
    ];
    const path =
      complexity <= 2
        ? "M40,125 L400,45"
        : complexity <= 4
        ? "M40,120 Q200,85 400,42"
        : `M${pts.map((p) => `${p.x},${p.y}`).join(" L")}`;
    const label =
      complexity <= 2
        ? "Underfitting (High Bias): Line misses curve trend"
        : complexity <= 4
        ? "Balanced Generalization: Captures signal smoothly"
        : "Overfitting (High Variance): Memorizes every noisy point";
    return (
      <svg viewBox="0 0 460 160" className="w-full h-40">
        <path d={path} fill="none" stroke={complexity > 4 ? "#EF4444" : complexity <= 2 ? "#F59E0B" : "#22C55E"} strokeWidth="2.5" />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={4.5} fill="#0E5A72" />
        ))}
        <text x="230" y="150" textAnchor="middle" fontSize="11" fill="#98A4B0">{label}</text>
      </svg>
    );
  }

  if (visualType === "kmeans_centroids" || visualType === "unsupervised_clusters") {
    const colors = ["#0E5A72", "#06B6D4", "#22C55E", "#F59E0B", "#EC4899"];
    const centers = [
      { x: 90, y: 50 },
      { x: 220, y: 100 },
      { x: 340, y: 48 },
      { x: 160, y: 40 },
      { x: 310, y: 112 },
    ].slice(0, kClusters);
    return (
      <svg viewBox="0 0 460 155" className="w-full h-40">
        {centers.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x - 16} cy={c.y + 10} r={4} fill={colors[idx]} fillOpacity={0.7} />
            <circle cx={c.x + 14} cy={c.y - 12} r={4} fill={colors[idx]} fillOpacity={0.7} />
            <circle cx={c.x + 8} cy={c.y + 15} r={4} fill={colors[idx]} fillOpacity={0.7} />
            <circle cx={c.x - 10} cy={c.y - 14} r={4} fill={colors[idx]} fillOpacity={0.7} />
            <rect x={c.x - 5} y={c.y - 5} width="10" height="10" fill="none" stroke={colors[idx]} strokeWidth="2" />
          </g>
        ))}
        <text x="230" y="148" textAnchor="middle" fontSize="11" fill="#98A4B0">
          Showing {kClusters} Centroids (squares) grouping nearby unlabeled points
        </text>
      </svg>
    );
  }

  if (visualType === "neural_net") {
    const layers = [
      { x: 90, ys: [35, 75, 115], label: "Input (X)" },
      { x: 230, ys: [25, 60, 95, 130], label: "Hidden (ReLU)" },
      { x: 370, ys: [55, 95], label: "Output (y)" },
    ];
    return (
      <svg viewBox="0 0 460 160" className="w-full h-40">
        {layers[0].ys.map((y1, i) =>
          layers[1].ys.map((y2, j) => (
            <line key={`a-${i}-${j}`} x1={90} y1={y1} x2={230} y2={y2} stroke="#0E5A72" strokeOpacity="0.35" />
          ))
        )}
        {layers[1].ys.map((y1, i) =>
          layers[2].ys.map((y2, j) => (
            <line key={`b-${i}-${j}`} x1={230} y1={y1} x2={370} y2={y2} stroke="#06B6D4" strokeOpacity="0.45" />
          ))
        )}
        {layers.map((l, li) => (
          <g key={li}>
            {l.ys.map((y, ni) => (
              <circle key={ni} cx={l.x} cy={y} r={9} fill="#222830" stroke={li === 1 ? "#0E5A72" : "#06B6D4"} strokeWidth="2" />
            ))}
            <text x={l.x} y={152} textAnchor="middle" fontSize="10" fill="#98A4B0">{l.label}</text>
          </g>
        ))}
      </svg>
    );
  }

  // Clean general pipeline/concept illustration for remaining modules
  return (
    <svg viewBox="0 0 540 120" className="w-full h-32">
      {[
        { x: 20, label: "Raw Data" },
        { x: 150, label: "Split & Scale" },
        { x: 280, label: "Fit Estimator" },
        { x: 410, label: "Evaluate Test" },
      ].map((step, i) => (
        <g key={step.label}>
          <rect x={step.x} y={32} width="108" height="44" rx="8" fill="rgba(99,102,241,0.12)" stroke="#0E5A72" strokeWidth="1.2" />
          <text x={step.x + 54} y={58} textAnchor="middle" fontSize="11" fill="#EDF1F5">{step.label}</text>
          {i < 3 && (
            <line x1={step.x + 112} y1={54} x2={step.x + 126} y2={54} stroke="#06B6D4" strokeWidth="2" />
          )}
        </g>
      ))}
    </svg>
  );
};
