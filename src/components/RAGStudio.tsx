import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  Cpu,
  Database,
  FileText,
  HardDrive,
  LayoutDashboard,
  MessageSquare,
  Scissors,
  Search,
  Settings,
  Terminal,
  Workflow,
  X,
} from "lucide-react";
import type {
  AppSettings,
  KnowledgeBase,
  Language,
  RAGProject,
  RAGSubSection,
} from "../types.ts";
import { RAGDashboard } from "./rag/RAGDashboard.tsx";
import { KnowledgeBaseManager } from "./rag/KnowledgeBaseManager.tsx";
import { DocumentManager } from "./rag/DocumentManager.tsx";
import { ChunkingStudio } from "./rag/ChunkingStudio.tsx";
import { EmbeddingAndVectorStudio } from "./rag/EmbeddingAndVectorStudio.tsx";
import { RetrievalAndPromptStudio } from "./rag/RetrievalAndPromptStudio.tsx";
import { RAGChatView } from "./rag/RAGChatView.tsx";
import { RAGPipelineBuilder } from "./rag/RAGPipelineBuilder.tsx";
import { RAGEvaluationCenter } from "./rag/RAGEvaluationCenter.tsx";
import { RAGSettingsAndLearn } from "./rag/RAGSettingsAndLearn.tsx";
import { RAG_EDUCATION_TOPICS, getTopicText } from "./rag/ragEducationData.ts";

interface RAGStudioProps {
  projectId: string;
  settings: AppSettings;
  language: Language;
  onSaveSettings: (updates: Record<string, string>) => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

const SUB_TABS: {
  id: RAGSubSection;
  labelEn: string;
  labelFa: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "dashboard", labelEn: "RAG Dashboard", labelFa: "داشبورد RAG", icon: LayoutDashboard },
  { id: "knowledge_bases", labelEn: "Knowledge Bases", labelFa: "پایگاه‌های دانش", icon: Database },
  { id: "documents", labelEn: "Document Manager", labelFa: "مدیریت اسناد", icon: FileText },
  { id: "chunking", labelEn: "Chunking Studio", labelFa: "استودیو قطعه‌بندی", icon: Scissors },
  { id: "embeddings", labelEn: "Embedding Studio", labelFa: "استودیو Embedding", icon: Cpu },
  { id: "vector_db", labelEn: "Vector Database", labelFa: "پایگاه برداری", icon: HardDrive },
  { id: "retrieval", labelEn: "Retrieval Playground", labelFa: "آزمایشگاه بازیابی", icon: Search },
  { id: "prompts", labelEn: "Prompt Engineering", labelFa: "مهندسی پرامپت", icon: Terminal },
  { id: "chat", labelEn: "RAG Chat", labelFa: "چت با اسناد", icon: MessageSquare },
  { id: "pipeline", labelEn: "RAG Pipeline Builder", labelFa: "سازنده پایپ‌لاین", icon: Workflow },
  { id: "evaluation", labelEn: "Evaluation Center", labelFa: "مرکز ارزیابی", icon: Award },
  { id: "settings", labelEn: "RAG Settings", labelFa: "تنظیمات و آموزش", icon: Settings },
];

export const RAGStudio: React.FC<RAGStudioProps> = ({
  projectId,
  settings,
  language,
  onSaveSettings,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [activeSub, setActiveSub] = useState<RAGSubSection>("dashboard");
  const [advancedMode, setAdvancedMode] = useState(true);
  const [learnDrawerOpen, setLearnDrawerOpen] = useState(false);

  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [activeKbId, setActiveKbId] = useState<string | null>(null);
  const [ragProjects, setRagProjects] = useState<RAGProject[]>([]);
  const [dashboardStats, setDashboardStats] = useState({
    totalProjects: 0,
    totalKnowledgeBases: 0,
    totalDocuments: 0,
    totalChunks: 0,
    totalEmbeddings: 0,
    totalQueries: 0,
    avgResponseTimeMs: 0,
    retrievalSuccessRate: 0,
    lastIndexingOp: null as { id: string; status: string; completed_at?: string; created_at: string } | null,
    currentEmbeddingModel: "local-multilingual-v1",
    currentLlmProvider: "gemini",
  });

  const [extendedSettings, setExtendedSettings] = useState<AppSettings & Record<string, string>>({
    ...settings,
  });

  const refreshAll = useCallback(async () => {
    const [dashRes, kbRes, setRes] = await Promise.all([
      fetch(`/api/rag/dashboard?project_id=${encodeURIComponent(projectId)}`),
      fetch(`/api/rag/knowledge-bases?project_id=${encodeURIComponent(projectId)}`),
      fetch("/api/settings"),
    ]);

    if (dashRes.ok) {
      const d = await dashRes.json();
      if (d.stats) setDashboardStats(d.stats);
      if (Array.isArray(d.recentProjects)) setRagProjects(d.recentProjects);
    }

    if (kbRes.ok) {
      const kbs = (await kbRes.json()) as KnowledgeBase[];
      setKnowledgeBases(kbs);
      if (kbs.length > 0 && (!activeKbId || !kbs.some((k) => k.id === activeKbId))) {
        setActiveKbId(kbs[0].id);
      } else if (kbs.length === 0) {
        setActiveKbId(null);
      }
    }

    if (setRes.ok) {
      const s = (await setRes.json()) as Record<string, string>;
      setExtendedSettings((prev) => ({ ...prev, ...s }));
    }
  }, [projectId, activeKbId]);

  useEffect(() => {
    refreshAll();
  }, [projectId]);

  return (
    <div className="space-y-5">
      {/* RAG Studio Top Header + Sub-Navigation */}
      <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0E5A72]/15 border border-[#0E5A72]/25 text-[#0B4D63] dark:text-[#4BB2CC] flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                {isFa ? "استودیو کامل RAG (بازیابی و تولید مستند)" : "RAG Studio — Retrieval-Augmented Generation"}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-[#98A4B0] tabular-nums">
                {knowledgeBases.length > 0
                  ? `${knowledgeBases.length} KB · ${dashboardStats.totalDocuments} docs · ${dashboardStats.totalChunks} chunks`
                  : isFa
                  ? "پایگاه‌های دانش ایزوله، قطعه‌بندی، Embedding، پایپ‌لاین تصویری و ارزیابی دقیق"
                  : "Isolated Knowledge Bases, Ingestion, Chunking, Embeddings, Hybrid Retrieval, Visual Pipelines & Eval"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setAdvancedMode(false)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  !advancedMode ? "bg-[#0E5A72] text-white font-medium" : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
                }`}
              >
                {isFa ? "ساده" : "Beginner"}
              </button>
              <button
                type="button"
                onClick={() => setAdvancedMode(true)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  advancedMode ? "bg-[#0E5A72] text-white font-medium" : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
                }`}
              >
                {isFa ? "پیشرفته" : "Advanced"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setLearnDrawerOpen(true)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-[11px] font-medium text-[#0B4D63] dark:text-[#4BB2CC] hover:bg-[#0E5A72]/10 flex items-center gap-1.5 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {isFa ? "راهنمای آموزشی RAG" : "Learn RAG"}
            </button>
          </div>
        </div>

        {/* 12-Section Navigation Strip */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {SUB_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeSub === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSub(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "bg-[#0E5A72] text-white"
                    : "text-slate-600 dark:text-[#98A4B0] hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{isFa ? tab.labelFa : tab.labelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Subsection Content */}
      {activeSub === "dashboard" && (
        <RAGDashboard
          stats={dashboardStats}
          ragProjects={ragProjects}
          knowledgeBases={knowledgeBases}
          language={language}
          onNavigateSub={setActiveSub}
          onOpenProject={(proj) => {
            if (proj.knowledge_base_id) setActiveKbId(proj.knowledge_base_id);
            setActiveSub("chat");
          }}
          onRefresh={refreshAll}
          onNotify={onNotify}
          workspaceProjectId={projectId}
        />
      )}

      {activeSub === "knowledge_bases" && (
        <KnowledgeBaseManager
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          projectId={projectId}
          language={language}
          advancedMode={advancedMode}
          onSelectKb={setActiveKbId}
          onRefresh={refreshAll}
          onNotify={onNotify}
        />
      )}

      {activeSub === "documents" && (
        <DocumentManager
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          language={language}
          onSelectKb={setActiveKbId}
          onRefreshGlobal={refreshAll}
          onNotify={onNotify}
        />
      )}

      {activeSub === "chunking" && (
        <ChunkingStudio
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          language={language}
          advancedMode={advancedMode}
          onSelectKb={setActiveKbId}
          onRefreshGlobal={refreshAll}
          onNotify={onNotify}
        />
      )}

      {(activeSub === "embeddings" || activeSub === "vector_db") && (
        <EmbeddingAndVectorStudio
          mode={activeSub}
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          language={language}
          onSelectKb={setActiveKbId}
          onRefreshGlobal={refreshAll}
          onNotify={onNotify}
        />
      )}

      {(activeSub === "retrieval" || activeSub === "prompts") && (
        <RetrievalAndPromptStudio
          mode={activeSub}
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          projectId={projectId}
          language={language}
          advancedMode={advancedMode}
          onSelectKb={setActiveKbId}
          onNotify={onNotify}
        />
      )}

      {activeSub === "chat" && (
        <RAGChatView
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          projectId={projectId}
          settings={settings}
          language={language}
          onSelectKb={setActiveKbId}
          onNotify={onNotify}
        />
      )}

      {activeSub === "pipeline" && (
        <RAGPipelineBuilder
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          projectId={projectId}
          language={language}
          onSelectKb={setActiveKbId}
          onNotify={onNotify}
        />
      )}

      {activeSub === "evaluation" && (
        <RAGEvaluationCenter
          knowledgeBases={knowledgeBases}
          activeKbId={activeKbId}
          projectId={projectId}
          settings={settings}
          language={language}
          advancedMode={advancedMode}
          onSelectKb={setActiveKbId}
          onNotify={onNotify}
        />
      )}

      {activeSub === "settings" && (
        <RAGSettingsAndLearn
          settings={extendedSettings}
          language={language}
          advancedMode={advancedMode}
          onToggleAdvanced={setAdvancedMode}
          onSaveSettings={async (updates) => {
            await onSaveSettings(updates);
            await refreshAll();
          }}
          onNotify={onNotify}
        />
      )}

      {/* Quick Educational Modal Drawer */}
      {learnDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] rounded-xl max-w-3xl w-full max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <BookOpen className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
                {isFa ? "راهنمای سریع مفاهیم RAG" : "Interactive RAG Educational Guide"}
              </div>
              <button
                type="button"
                onClick={() => setLearnDrawerOpen(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              {RAG_EDUCATION_TOPICS.map((topic) => {
                const txt = getTopicText(topic, language);
                return (
                  <div
                    key={topic.id}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-[#0B4D63] dark:text-[#4BB2CC]">{txt.title}</div>
                    <div className="text-xs font-medium text-slate-900 dark:text-[#EDF1F5]">{txt.summary}</div>
                    <div className="text-xs text-slate-600 dark:text-[#98A4B0] leading-relaxed">{txt.details}</div>
                    <div className="text-[11px] font-mono text-slate-500 pt-1">{txt.example}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
