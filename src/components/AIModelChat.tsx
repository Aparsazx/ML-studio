import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  BrainCircuit,
  Cpu,
  MessageSquareCode,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import type {
  AppSettings,
  DataRow,
  Language,
  NNChatMessage,
  NNModelRecord,
  NNPredictionResult,
  NavSection,
} from "../types.ts";

interface AIModelChatProps {
  projectId: string;
  nnModels: NNModelRecord[];
  selectedModelId: string | null;
  onSelectModelId: (id: string) => void;
  settings: AppSettings;
  language: Language;
  onNavigate: (section: NavSection) => void;
}

export const AIModelChat: React.FC<AIModelChatProps> = ({
  projectId,
  nnModels,
  selectedModelId,
  onSelectModelId,
  settings,
  language,
  onNavigate,
}) => {
  const isFa = language === "fa";

  const activeModel = useMemo(
    () => nnModels.find((m) => m.id === selectedModelId) ?? nnModels[0] ?? null,
    [nnModels, selectedModelId]
  );

  const [mode, setMode] = useState<"auto" | "prediction" | "assistant">("auto");
  const [messages, setMessages] = useState<NNChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [featureInputs, setFeatureInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Sync active model selection
  useEffect(() => {
    if (!selectedModelId && nnModels.length > 0) {
      onSelectModelId(nnModels[0].id);
    }
  }, [nnModels, selectedModelId, onSelectModelId]);

  // Reset structured input fields when switching models
  useEffect(() => {
    if (!activeModel) return;
    const init: Record<string, string> = {};
    for (const f of activeModel.feature_columns) {
      init[f] = "";
    }
    setFeatureInputs(init);
  }, [activeModel?.id]);

  // Load persisted chat history for project + model
  useEffect(() => {
    if (!activeModel) {
      setMessages([]);
      return;
    }
    fetch(
      `/api/nn/chat/history?project_id=${encodeURIComponent(projectId)}&model_id=${encodeURIComponent(activeModel.id)}`
    )
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setMessages(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [projectId, activeModel?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy]);

  const lastPrediction = useMemo<NNPredictionResult | undefined>(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].meta?.predictionResult) return messages[i].meta?.predictionResult;
    }
    return undefined;
  }, [messages]);

  const sendMessage = async (overrideMessage?: string, useStructured = false) => {
    if (!activeModel) return;
    const trimmed = (overrideMessage ?? inputText).trim();

    let structuredPayload: DataRow | null = null;
    if (useStructured) {
      const built: DataRow = {};
      for (const f of activeModel.feature_columns) {
        const raw = (featureInputs[f] ?? "").trim();
        if (raw !== "") {
          const num = Number(raw);
          built[f] = Number.isFinite(num) && /^-?\d+(\.\d+)?$/.test(raw) ? num : raw;
        }
      }
      if (Object.keys(built).length > 0) structuredPayload = built;
    }

    if (!trimmed && !structuredPayload) return;

    setBusy(true);
    setErrorMsg(null);
    if (!overrideMessage) setInputText("");

    try {
      const activeAiModel =
        settings.ai_provider === "ollama"
          ? settings.ollama_model
          : settings.ai_provider === "openai_compatible"
          ? settings.openai_model
          : settings.ai_model;

      const res = await fetch("/api/nn/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          modelId: activeModel.id,
          mode: useStructured ? "prediction" : mode,
          message: trimmed,
          structuredInput: structuredPayload,
          provider: settings.ai_provider,
          aiModel: activeAiModel,
          ollamaUrl: settings.ollama_url,
          openaiBaseUrl: settings.openai_base_url,
          language,
          lastPrediction,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chat request failed");
      setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to process message");
    } finally {
      setBusy(false);
    }
  };

  const handleClearChat = async () => {
    if (!activeModel) return;
    await fetch(
      `/api/nn/chat/history?project_id=${encodeURIComponent(projectId)}&model_id=${encodeURIComponent(activeModel.id)}`,
      { method: "DELETE" }
    );
    setMessages([]);
  };

  if (nnModels.length === 0) {
    return (
      <div className="max-w-3xl mx-auto p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-4">
        <BrainCircuit className="w-10 h-10 text-[#0B4D63] dark:text-[#4BB2CC] mx-auto" />
        <h2 className="text-xl font-semibold text-slate-900 dark:text-[#EDF1F5]">
          {isFa ? "هنوز مدل شبکه عصبی ذخیره نشده است" : "No Trained Neural Network Models Saved Yet"}
        </h2>
        <p className="text-sm text-slate-500 dark:text-[#98A4B0]">
          {isFa
            ? "ابتدا در استودیو شبکه عصبی یک مدل آموزش دهید و ذخیره کنید تا در این بخش بتوانید با آن پیش‌بینی واقعی انجام دهید و درباره نتایج آن گفتگو کنید."
            : "Train and save a neural network in Neural Network Studio first, then return here to run real model predictions and discuss its metrics and behavior."}
        </p>
        <button
          type="button"
          onClick={() => onNavigate("nn_studio")}
          className="px-5 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-semibold text-white"
        >
          {isFa ? "رفتن به استودیو شبکه عصبی" : "Open Neural Network Studio"}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-8.5rem)] min-h-[620px]">
      {/* Left Sidebar: Model Context & Quick Structured Prediction (Mode A) */}
      <div className="lg:col-span-4 flex flex-col gap-4 overflow-y-auto pr-1">
        <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {isFa ? "مدل شبکه عصبی فعال" : "Active Trained Model"}
            </label>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#06B6D4]">
              <Cpu className="w-3 h-3" />
              {activeModel?.backend_engine}
            </span>
          </div>

          <select
            value={activeModel?.id || ""}
            onChange={(e) => onSelectModelId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            {nnModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.task_type} · {m.target_column})
              </option>
            ))}
          </select>

          {activeModel && (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {Object.entries(activeModel.metrics)
                  .slice(0, 4)
                  .map(([k, v]) =>
                    typeof v === "number" ? (
                      <div key={k} className="p-2 rounded bg-slate-50 dark:bg-[#14171A] flex justify-between">
                        <span className="text-slate-400 uppercase">{k}</span>
                        <span className="font-mono font-semibold">{v.toFixed(4)}</span>
                      </div>
                    ) : null
                  )}
              </div>

              <div className="text-[11px] text-slate-500 dark:text-[#98A4B0]">
                Target: <strong className="font-mono text-[#22C55E]">{activeModel.target_column}</strong> ·{" "}
                {activeModel.architecture.length} layers · {activeModel.feature_columns.length} features
              </div>

              {activeModel.feature_importance.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-[#2E3640] space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase">
                    Top Statistical Feature Drivers
                  </div>
                  {activeModel.feature_importance.slice(0, 4).map((fi) => (
                    <div key={fi.feature} className="flex items-center justify-between text-xs">
                      <span className="truncate max-w-[160px]">{fi.feature}</span>
                      <span className="font-mono text-[#06B6D4]">{(fi.importance * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Mode A: Structured Feature Quick-Fill */}
        {activeModel && (
          <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Play className="w-3.5 h-3.5 text-[#22C55E]" />
                {isFa ? "ورودی سریع پیش‌بینی (Mode A)" : "Quick Structured Prediction (Mode A)"}
              </div>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {activeModel.feature_columns.map((col) => (
                <div key={col} className="flex items-center gap-2">
                  <label className="text-[11px] text-slate-400 w-28 truncate" title={col}>
                    {col}
                  </label>
                  <input
                    value={featureInputs[col] ?? ""}
                    onChange={(e) => setFeatureInputs((p) => ({ ...p, [col]: e.target.value }))}
                    placeholder="value..."
                    className="flex-1 px-2.5 py-1 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => sendMessage(undefined, true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-slate-950"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isFa ? "اجرای پیش‌بینی واقعی مدل" : "Execute Real NN Prediction"}
            </button>
          </div>
        )}
      </div>

      {/* Right Main Chat Workspace */}
      <div className="lg:col-span-8 flex flex-col rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
        {/* Chat Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquareCode className="w-5 h-5 text-[#06B6D4]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                {isFa ? "چت هوشمند با مدل شبکه عصبی" : "AI Model Chat"}
              </h2>
              <p className="text-[11px] text-slate-400">
                Mode A executes real neural network inference · Mode B answers from measured model metadata & metrics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "auto" | "prediction" | "assistant")}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
            >
              <option value="auto">Auto (Smart Mode A + B)</option>
              <option value="prediction">Mode A: Model Prediction Only</option>
              <option value="assistant">Mode B: AI Analyst Only</option>
            </select>

            <button
              type="button"
              onClick={handleClearChat}
              title="Clear conversation"
              className="p-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-slate-400 hover:text-red-500"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Messages Feed */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && activeModel && (
            <div className="p-6 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-3">
              <div className="text-xs font-semibold text-[#06B6D4]">
                {isFa ? "پیشنهادهای شروع گفتگو با مدل:" : "Try asking or predicting with this model:"}
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  isFa ? "مهم‌ترین ویژگی‌های این مدل کدام‌ها هستند؟" : "Which features are most important and why?",
                  isFa ? "دقت و متریک‌های مدل را تحلیل کن" : "Analyze this model's evaluation metrics and training loss",
                  isFa ? "معماری این شبکه عصبی را توضیح بده" : "Explain this neural network's architecture",
                  `${activeModel.feature_columns[0]} = 5.1`,
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt, false)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs hover:border-[#0E5A72]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => {
            const pred = m.meta?.predictionResult;
            return (
              <div
                key={m.id}
                className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {m.role === "assistant" && (
                  <div className="w-8 h-8 rounded-lg bg-[#0E5A72]/20 text-[#0B4D63] dark:text-[#4BB2CC] flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-xl p-4 space-y-3 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#0E5A72] text-white"
                      : "bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-slate-800 dark:text-slate-100"
                  }`}
                >
                  {/* Structured Source Distinction Badge */}
                  {m.role === "assistant" && m.meta?.responseKind && (
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                        <ShieldCheck className="w-3 h-3" />
                        {m.meta.responseKind === "prediction"
                          ? "Measured Model Inference"
                          : m.meta.responseKind === "hybrid"
                          ? "Measured Inference + Grounded Interpretation"
                          : "Grounded Model Metadata & Metrics"}
                      </span>
                    </div>
                  )}

                  {/* Measured Prediction Result Card */}
                  {pred && (
                    <div className="p-3 rounded-lg bg-white dark:bg-[#222830] border border-emerald-500/30 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] uppercase text-slate-400">
                            Measured Prediction ({pred.targetColumn})
                          </div>
                          <div className="text-lg font-mono font-bold text-[#22C55E]">
                            {String(pred.prediction)}
                          </div>
                        </div>

                        {pred.confidence !== null ? (
                          <div className="text-end">
                            <div className="text-[10px] uppercase text-slate-400">Confidence</div>
                            <div className="text-base font-mono font-semibold text-[#06B6D4]">
                              {(pred.confidence * 100).toFixed(1)}%
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] font-mono text-slate-400">
                            Regression Output (no confidence score)
                          </span>
                        )}
                      </div>

                      {pred.probabilities && pred.probabilities.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-[#2E3640]">
                          {pred.probabilities.slice(0, 4).map((p) => (
                            <div key={p.label} className="flex items-center gap-2 text-[11px]">
                              <span className="w-24 truncate">{p.label}</span>
                              <div className="flex-1 h-1.5 rounded-md bg-slate-200 dark:bg-[#2E3640] overflow-hidden">
                                <div
                                  className="h-full bg-[#14728F] dark:bg-[#3AA8C1]"
                                  style={{ width: `${Math.round(p.probability * 100)}%` }}
                                />
                              </div>
                              <span className="font-mono w-12 text-end">{(p.probability * 100).toFixed(1)}%</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="text-[11px] text-slate-400 font-mono">
                        Processed: {JSON.stringify(pred.processedFeatures)}
                      </div>

                      {pred.validationNotes.length > 0 && (
                        <div className="text-[11px] text-amber-400">
                          Note: {pred.validationNotes.join(" · ")}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>

                {m.role === "user" && (
                  <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-[#2E3640] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {busy && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-xs text-slate-500 dark:text-[#98A4B0]">
              Running neural network inference / grounded analysis...
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(undefined, false);
          }}
          className="p-4 border-t border-slate-200 dark:border-[#2E3640] flex items-center gap-2"
        >
          <input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              isFa
                ? "سوالی درباره مدل بپرسید یا ویژگی‌ها را وارد کنید (مثلاً feature1=12, feature2=4.5)..."
                : "Ask about model metrics/features, or enter inputs like feature1=12, feature2=4.5..."
            }
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs focus:outline-none focus:ring-2 focus:ring-[#0E5A72]/50"
          />
          <button
            type="submit"
            disabled={busy || !inputText.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-50 text-xs font-semibold text-white"
          >
            <Send className="w-3.5 h-3.5" />
            {isFa ? "ارسال" : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
};
