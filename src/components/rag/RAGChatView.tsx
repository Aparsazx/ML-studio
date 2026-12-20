import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, BookOpen, MessageSquarePlus, Send, Trash2, X } from "lucide-react";
import type {
  AppSettings,
  KnowledgeBase,
  Language,
  PromptTemplate,
  RAGCitation,
  RAGConversation,
  RAGMessage,
  RAGSearchMode,
  RetrievedChunk,
} from "../../types.ts";

interface RAGChatViewProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  projectId: string;
  settings: AppSettings;
  language: Language;
  onSelectKb: (id: string) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const RAGChatView: React.FC<RAGChatViewProps> = ({
  knowledgeBases,
  activeKbId,
  projectId,
  settings,
  language,
  onSelectKb,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [conversations, setConversations] = useState<RAGConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<RAGMessage[]>([]);
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);

  const [llmProvider, setLlmProvider] = useState<"gemini" | "ollama" | "openai_compatible">(settings.ai_provider || "gemini");
  const [llmModel, setLlmModel] = useState(settings.ai_model || "gemini-4-hydrogen");
  const [searchMode, setSearchMode] = useState<RAGSearchMode>("hybrid");
  const [topK, setTopK] = useState(5);
  const [rerankEnabled, setRerankEnabled] = useState(true);
  const [promptTemplateId, setPromptTemplateId] = useState("prm_default_grounded");

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [inspectingSource, setInspectingSource] = useState<{
    citation: RAGCitation;
    chunk?: RetrievedChunk;
    fullDocText?: string;
  } | null>(null);

  const loadConversationsAndPrompts = useCallback(async () => {
    const [cRes, pRes] = await Promise.all([
      fetch(`/api/rag/conversations?project_id=${encodeURIComponent(projectId)}`),
      fetch(`/api/rag/prompts?project_id=${encodeURIComponent(projectId)}`),
    ]);
    if (cRes.ok) {
      const list = (await cRes.json()) as RAGConversation[];
      setConversations(list);
      if (list.length > 0 && !activeConvId) {
        setActiveConvId(list[0].id);
      }
    }
    if (pRes.ok) {
      const plist = (await pRes.json()) as PromptTemplate[];
      setPrompts(plist);
      if (plist.length > 0 && !plist.some((x) => x.id === promptTemplateId)) {
        setPromptTemplateId(plist[0].id);
      }
    }
  }, [projectId, activeConvId, promptTemplateId]);

  useEffect(() => {
    loadConversationsAndPrompts();
  }, [projectId]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    fetch(`/api/rag/conversations/${encodeURIComponent(activeConvId)}/messages`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setMessages);
  }, [activeConvId]);

  const handleNewConversation = async () => {
    const res = await fetch("/api/rag/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectId,
        knowledge_base_id: activeKbId,
        title: isFa ? "گفتگوی جدید RAG" : "New RAG Conversation",
        llm_provider: llmProvider,
        llm_model: llmModel,
        prompt_template_id: promptTemplateId,
      }),
    });
    if (res.ok) {
      const created = (await res.json()) as RAGConversation;
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(created.id);
      setMessages([]);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    await fetch(`/api/rag/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKbId) {
      onNotify("Select Knowledge Base", isFa ? "ابتدا یک پایگاه دانش انتخاب کنید." : "Please select a Knowledge Base.", "warning");
      return;
    }
    if (!input.trim() || sending) return;

    const q = input.trim();
    setInput("");
    setSending(true);
    try {
      const res = await fetch("/api/rag/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConvId || undefined,
          projectId,
          knowledgeBaseId: activeKbId,
          question: q,
          llmProvider,
          llmModel,
          retrievalConfig: {
            searchMode,
            topK,
            similarityThreshold: 0.1,
            rrfK: 60,
            denseWeight: 0.65,
            keywordWeight: 0.35,
            rerankEnabled,
            rerankTopN: topK,
          },
          promptTemplateId,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify("RAG Query Error", data.error || "Failed to generate answer", "error");
        return;
      }
      setActiveConvId(data.conversationId);
      const msgsRes = await fetch(`/api/rag/conversations/${encodeURIComponent(data.conversationId)}/messages`);
      if (msgsRes.ok) setMessages(await msgsRes.json());
      const convRes = await fetch(`/api/rag/conversations?project_id=${encodeURIComponent(projectId)}`);
      if (convRes.ok) setConversations(await convRes.json());
    } finally {
      setSending(false);
    }
  };

  const openCitationModal = async (cit: RAGCitation, chunk?: RetrievedChunk) => {
    setInspectingSource({ citation: cit, chunk });
    const res = await fetch(`/api/rag/documents/${encodeURIComponent(cit.documentId)}/content`);
    if (res.ok) {
      const d = await res.json();
      setInspectingSource({ citation: cit, chunk, fullDocText: d.content });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 min-h-[620px]">
      {/* Left Sidebar: Conversations & Config */}
      <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5 flex flex-col gap-3">
        <button
          type="button"
          onClick={handleNewConversation}
          className="w-full py-2 px-3 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium flex items-center justify-center gap-1.5"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          {isFa ? "گفتگوی جدید" : "New Conversation"}
        </button>

        <div className="space-y-2 text-xs border-b border-slate-100 dark:border-[#2E3640] pb-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{isFa ? "پایگاه دانش" : "Knowledge Base"}</label>
            <select
              value={activeKbId || ""}
              onChange={(e) => onSelectKb(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
            >
              {knowledgeBases.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} ({k.document_count ?? 0} docs)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Provider</label>
              <select
                value={llmProvider}
                onChange={(e) => {
                  const p = e.target.value as "gemini" | "ollama" | "openai_compatible";
                  setLlmProvider(p);
                  if (p === "gemini") setLlmModel("gemini-4-hydrogen");
                  else if (p === "ollama") setLlmModel(settings.ollama_model || "llama3.1");
                  else setLlmModel(settings.openai_model || "local-model");
                }}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
              >
                <option value="gemini">Gemini</option>
                <option value="ollama">Ollama</option>
                <option value="openai_compatible">OpenAI API</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Model</label>
              <input
                value={llmModel}
                onChange={(e) => setLlmModel(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono text-[11px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Search</label>
              <select
                value={searchMode}
                onChange={(e) => setSearchMode(e.target.value as RAGSearchMode)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
              >
                <option value="hybrid">Hybrid RRF</option>
                <option value="dense">Dense</option>
                <option value="keyword">BM25</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Top-K</label>
              <input
                type="number"
                min={1}
                max={20}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{isFa ? "قالب پرامپت" : "Prompt Template"}</label>
            <select
              value={promptTemplateId}
              onChange={(e) => setPromptTemplateId(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
            >
              {prompts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer text-[11px]">
            <input type="checkbox" checked={rerankEnabled} onChange={(e) => setRerankEnabled(e.target.checked)} />
            <span>{isFa ? "رتبه‌بندی مجدد (Rerank)" : "Enable Reranking"}</span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1">
          <div className="text-[11px] font-semibold text-slate-500 px-1 mb-1">{isFa ? "گفتگوها" : "Conversations"}</div>
          {conversations.map((c) => (
            <div
              key={c.id}
              onClick={() => setActiveConvId(c.id)}
              className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer ${
                activeConvId === c.id
                  ? "bg-[#0E5A72]/12 text-[#0B4D63] dark:text-[#4BB2CC] font-medium"
                  : "text-slate-600 dark:text-[#98A4B0] hover:bg-slate-100 dark:hover:bg-white/5"
              }`}
            >
              <span className="truncate">{c.title}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteConversation(c.id);
                }}
                className="opacity-0 group-hover:opacity-100 text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Panel */}
      <div className="lg:col-span-3 bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
          <div className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "چت مستند RAG (همراه با منبع و ارجاع)" : "Grounded RAG Chat"}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {llmProvider}:{llmModel} · {searchMode} (K={topK})
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[540px]">
          {messages.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-[#0B4D63] dark:text-[#4BB2CC] mx-auto" />
              <div className="text-sm font-medium">{isFa ? "پرسش خود را از پایگاه دانش بپرسید" : "Ask Your Indexed Knowledge Base"}</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isFa
                  ? "پاسخ‌ها صرفاً بر اساس قطعات بازیابی‌شده از اسناد تولید می‌شوند و منابع قابل کلیک نمایش داده می‌شوند."
                  : "Every query embeds your question, retrieves matching chunks, grounds the prompt, and attaches clickable source citations."}
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[88%] rounded-xl px-4 py-3 text-xs leading-relaxed space-y-2.5 ${
                    m.role === "user"
                      ? "bg-[#0E5A72] text-white"
                      : "bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-slate-800 dark:text-slate-200"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>

                  {m.role === "assistant" && !m.grounded_match && (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-500 pt-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{isFa ? "هیچ سند مرتبطی بازیابی نشد (بدون حدس یا تولید ساختگی)." : "No matching documents retrieved (strict grounding enforced)."}</span>
                    </div>
                  )}

                  {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-[#2E3640] space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500">
                        {isFa ? "منابع و ارجاعات (کلیک برای مشاهده متن کامل):" : "Source Citations (click to inspect passage & document):"}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.citations.map((cit) => {
                          const matchingChunk = m.retrieved_chunks?.find((c) => c.chunkId === cit.chunkId);
                          return (
                            <button
                              key={`${m.id}_${cit.index}_${cit.chunkId}`}
                              type="button"
                              onClick={() => openCitationModal(cit, matchingChunk)}
                              className="px-2.5 py-1 rounded-md bg-[#0E5A72]/10 hover:bg-[#0E5A72]/20 text-[#0B4D63] dark:text-[#4BB2CC] text-[11px] font-mono transition-colors"
                            >
                              [Source {cit.index}] {cit.documentName} · #{cit.chunkIndex} ({cit.score})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {m.role === "assistant" && (
                    <div className="pt-1 flex flex-wrap gap-3 text-[10px] font-mono text-slate-500 tabular-nums">
                      <span>Chunks: {m.retrieved_count}</span>
                      <span>Retrieval: {m.retrieval_time_ms} ms</span>
                      <span>Generation: {m.generation_time_ms} ms</span>
                      <span>Total: {m.total_time_ms} ms</span>
                      <span>Engine: {m.provider_used}:{m.model_used}</span>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-[#2E3640] flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isFa ? "پرسش خود را از اسناد بپرسید..." : "Ask a question grounded in the selected Knowledge Base..."}
            className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sending ? (isFa ? "در حال پردازش..." : "Running...") : isFa ? "ارسال" : "Send"}
          </button>
        </form>
      </div>

      {/* Clickable Citation Passage & Document Modal */}
      {inspectingSource && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] rounded-xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">
                  [Source {inspectingSource.citation.index}] {inspectingSource.citation.documentName}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Chunk #{inspectingSource.citation.chunkIndex}
                  {inspectingSource.citation.pageNumber ? ` · Page ${inspectingSource.citation.pageNumber}` : ""}
                  {inspectingSource.citation.section ? ` · ${inspectingSource.citation.section}` : ""} · Score{" "}
                  {inspectingSource.citation.score}
                </div>
              </div>
              <button type="button" onClick={() => setInspectingSource(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <div>
                <div className="font-semibold text-[#0B4D63] dark:text-[#4BB2CC] mb-1">{isFa ? "قطعه بازیابی‌شده:" : "Retrieved Passage:"}</div>
                <div className="p-3 rounded-lg bg-[#0E5A72]/5 border border-[#14728F]/20 whitespace-pre-wrap">
                  {inspectingSource.chunk?.content || inspectingSource.citation.snippet}
                </div>
                {inspectingSource.chunk?.selectionReason && (
                  <div className="text-[11px] font-mono text-slate-500 mt-1">{inspectingSource.chunk.selectionReason}</div>
                )}
              </div>
              {inspectingSource.fullDocText && (
                <div>
                  <div className="font-semibold text-slate-500 mb-1">{isFa ? "متن کامل سند:" : "Full Extracted Document:"}</div>
                  <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] whitespace-pre-wrap font-mono max-h-72 overflow-y-auto">
                    {inspectingSource.fullDocText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
