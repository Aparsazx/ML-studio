import React, { useEffect, useRef, useState } from "react";
import { Send, Trash2, Wifi, Copy, Check, Code2, AlertCircle } from "lucide-react";
import type {
  AlgorithmId,
  AppSettings,
  DatasetProfile,
  DatasetRecord,
  Language,
  NavSection,
  ProblemType,
  TrainingResult,
} from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  model?: string;
  created_at: string;
}

interface AIAssistantProps {
  projectId: string;
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  problemType: ProblemType;
  selectedAlgorithm: AlgorithmId;
  targetColumn: string | null;
  featureColumns: string[];
  lastTrainingResult: TrainingResult | null;
  settings: AppSettings;
  language: Language;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onSendToCodeWorkspace: (code: string) => void;
  onNavigate: (section: NavSection) => void;
}

export const AIAssistant: React.FC<AIAssistantProps> = ({
  projectId,
  activeDataset,
  profile,
  problemType,
  selectedAlgorithm,
  targetColumn,
  featureColumns,
  lastTrainingResult,
  settings,
  language,
  pendingPrompt,
  onConsumePendingPrompt,
  onSendToCodeWorkspace,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<{ ok?: boolean; msg: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = async () => {
    try {
      const r = await fetch(`/api/ai/history?project_id=${encodeURIComponent(projectId)}`);
      if (r.ok) {
        const data = (await r.json()) as ChatMessage[];
        setMessages(data);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, [projectId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  useEffect(() => {
    if (pendingPrompt) {
      setInput(pendingPrompt);
      onConsumePendingPrompt();
    }
  }, [pendingPrompt]);

  const workspaceContext = {
    dataset: activeDataset
      ? {
          name: activeDataset.name,
          filename: activeDataset.filename,
          rows: activeDataset.row_count,
          columns: activeDataset.col_count,
          totalMissing: profile?.totalMissing ?? 0,
          duplicateRows: profile?.duplicateRows ?? 0,
          numericColumns: profile?.numericColumns ?? [],
          categoricalColumns: profile?.categoricalColumns ?? [],
          appliedTransformations: activeDataset.history.map((h) => h.description),
        }
      : null,
    modeling: {
      problemType,
      selectedAlgorithm,
      targetColumn,
      featureColumns,
    },
    latestEvaluation: lastTrainingResult
      ? {
          algorithm: lastTrainingResult.config.algorithm,
          problemType: lastTrainingResult.config.problemType,
          metrics: lastTrainingResult.metrics,
          warnings: lastTrainingResult.warnings,
          durationMs: lastTrainingResult.durationMs,
        }
      : null,
  };

  const activeModel =
    settings.ai_provider === "ollama"
      ? settings.ollama_model
      : settings.ai_provider === "openai_compatible"
      ? settings.openai_model
      : settings.ai_model;

  const handleTestConnection = async () => {
    setTestStatus({ msg: "Testing connection..." });
    try {
      const r = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: settings.ai_provider,
          ollamaUrl: settings.ollama_url,
          openaiBaseUrl: settings.openai_base_url,
        }),
      });
      const data = (await r.json()) as { ok: boolean; message?: string; error?: string };
      setTestStatus({ ok: data.ok, msg: data.ok ? data.message || "Connected" : data.error || "Connection failed" });
    } catch (err) {
      setTestStatus({ ok: false, msg: err instanceof Error ? err.message : "Network error" });
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const promptText = (textOverride ?? input).trim();
    if (!promptText || streaming) return;

    setErrorMsg(null);
    if (!textOverride) setInput("");

    const userMsg: ChatMessage = {
      id: `local_u_${Date.now()}`,
      role: "user",
      content: promptText,
      created_at: new Date().toISOString(),
    };
    const assistantMsgId = `local_a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      provider: settings.ai_provider,
      model: activeModel,
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          message: promptText,
          context: workspaceContext,
          provider: settings.ai_provider,
          model: activeModel,
          ollamaUrl: settings.ollama_url,
          openaiBaseUrl: settings.openai_base_url,
          language,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const payload = JSON.parse(line.slice(5).trim()) as { delta?: string; error?: string; done?: boolean };
            if (payload.error) {
              setErrorMsg(payload.error);
            }
            if (payload.delta) {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, content: m.content + payload.delta } : m))
              );
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to reach AI assistant");
    } finally {
      setStreaming(false);
    }
  };

  const handleClear = async () => {
    await fetch(`/api/ai/history?project_id=${encodeURIComponent(projectId)}`, { method: "DELETE" });
    setMessages([]);
  };

  const quickPrompts = [
    "Explain my current dataset structure and potential data quality issues.",
    "Recommend the best preprocessing steps before training.",
    "Which ML algorithms fit this dataset best and why?",
    "Explain my latest model evaluation metrics and how to improve them.",
  ];

  const extractPythonBlocks = (text: string): string[] => {
    const matches: string[] = [];
    const regex = /```python\s*([\s\S]*?)```/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      matches.push(m[1].trim());
    }
    return matches;
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto h-[calc(100vh-8rem)] flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.assistant}
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            Provider: <strong className="text-slate-700 dark:text-slate-200">{settings.ai_provider}</strong> · Model: <span className="font-mono">{activeModel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTestConnection}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
          >
            <Wifi className="w-3.5 h-3.5 text-[#06B6D4]" />
            Test Connection
          </button>
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
          >
            Provider Settings
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs text-red-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {testStatus && (
        <div
          className={`px-4 py-2 rounded-lg text-xs border shrink-0 ${
            testStatus.ok === true
              ? "bg-emerald-500/10 border-emerald-500/30 text-[#22C55E]"
              : testStatus.ok === false
              ? "bg-red-500/10 border-red-500/30 text-red-500"
              : "bg-slate-100 dark:bg-[#222830] border-slate-200 dark:border-[#343E49] text-slate-500"
          }`}
        >
          {testStatus.msg}
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-500 flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 flex-1 min-h-0">
        {/* Context & Quick Prompts Sidebar */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4 overflow-y-auto">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5] mb-2">Attached Studio Context</div>
            <div className="space-y-1.5 text-xs text-slate-500 dark:text-[#98A4B0]">
              <div>Dataset: {activeDataset ? `${activeDataset.name} (${activeDataset.row_count}×${activeDataset.col_count})` : "None"}</div>
              <div>Task: {problemType}</div>
              <div>Algorithm: {selectedAlgorithm.replace(/_/g, " ")}</div>
              <div>Target: {targetColumn || "None"}</div>
              <div>Features: {featureColumns.length} selected</div>
              <div>Last Run: {lastTrainingResult ? "Included" : "None"}</div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-[#2E3640] space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Quick Analysis Prompts</div>
            {quickPrompts.map((qp, i) => (
              <button
                key={i}
                type="button"
                disabled={streaming}
                onClick={() => sendMessage(qp)}
                className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] hover:border-[#14728F]/50 text-start text-xs text-slate-700 dark:text-slate-300 transition-colors"
              >
                {qp}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Stream Area */}
        <div className="lg:col-span-3 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 p-5 overflow-y-auto space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  Context-Aware ML Assistant
                </div>
                <p className="text-xs text-slate-500 dark:text-[#98A4B0]">
                  Ask questions about your active dataset, preprocessing strategy, model metrics, Scikit-Learn code, or ML concepts. Generated code is always reviewed before export.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const codeBlocks = m.role === "assistant" ? extractPythonBlocks(m.content) : [];
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                        m.role === "user"
                          ? "bg-[#0E5A72] text-white"
                          : "bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-slate-900 dark:text-[#EDF1F5]"
                      }`}
                    >
                      {m.content || (streaming ? "..." : "")}
                    </div>
                    {codeBlocks.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(codeBlocks[0]);
                            setCopiedId(m.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-[11px] text-slate-600 dark:text-slate-300"
                        >
                          {copiedId === m.id ? <Check className="w-3 h-3 text-[#22C55E]" /> : <Copy className="w-3 h-3" />}
                          Copy Python Snippet
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSendToCodeWorkspace(codeBlocks[0]);
                            onNavigate("code");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0E5A72]/15 border border-[#14728F]/30 text-[11px] text-[#4BB2CC]"
                        >
                          <Code2 className="w-3 h-3" />
                          Review in Code Workspace
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 border-t border-slate-200 dark:border-[#2E3640] flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your dataset, metrics, hyperparameters, or Python code..."
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm text-slate-900 dark:text-[#EDF1F5] focus:outline-none focus:ring-2 focus:ring-[#14728F]/40"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-40 text-xs font-medium text-white"
            >
              <Send className="w-3.5 h-3.5" />
              {streaming ? "Streaming..." : "Send"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
