import React, { useState } from "react";
import {
  ArrowUpRight,
  BookOpenCheck,
  BrainCircuit,
  Boxes,
  CheckCircle2,
  Circle,
  CreditCard,
  Database,
  Download,
  FlaskConical,
  FolderPlus,
  GraduationCap,
  Layers,
  PlayCircle,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  ExperimentRecord,
  Language,
  ModelRecord,
  NavSection,
  ProjectRecord,
  SaaSUser,
  SubscriptionSummary,
  UsageSnapshot,
} from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface DashboardProps {
  stats: {
    totalDatasets: number;
    totalModels: number;
    totalProjects: number;
    totalExperiments: number;
    learningCompleted: number;
  };
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  recentExperiments: ExperimentRecord[];
  recentModels: ModelRecord[];
  language: Language;
  user?: SaaSUser | null;
  subscription?: SubscriptionSummary | null;
  usage?: UsageSnapshot | null;
  onNavigate: (section: NavSection) => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (name: string, description: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onSaveProjectNotes: (projectId: string, notes: string) => Promise<void>;
}

function formatPrimaryMetric(problemType: string, metrics: Record<string, number | undefined>): string {
  if (problemType === "regression") {
    return metrics.r2 !== undefined ? `R² ${metrics.r2.toFixed(3)} · RMSE ${(metrics.rmse ?? 0).toFixed(3)}` : "—";
  }
  if (problemType === "classification") {
    return metrics.accuracy !== undefined
      ? `Acc ${(metrics.accuracy * 100).toFixed(1)}% · F1 ${((metrics.f1 ?? 0) * 100).toFixed(1)}%`
      : "—";
  }
  return metrics.silhouetteScore !== undefined ? `Silhouette ${metrics.silhouetteScore.toFixed(3)}` : "—";
}

export const Dashboard: React.FC<DashboardProps> = ({
  stats,
  projects,
  activeProject,
  recentExperiments,
  recentModels,
  language,
  user,
  subscription,
  usage,
  onNavigate,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onSaveProjectNotes,
}) => {
  const t = TRANSLATIONS[language];
  const isFa = language === "fa";
  const [newName, setNewName] = useState("");
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [notesDraft, setNotesDraft] = useState(activeProject?.notes ?? "");
  const [notesSavedMsg, setNotesSavedMsg] = useState(false);

  React.useEffect(() => {
    setNotesDraft(activeProject?.notes ?? "");
  }, [activeProject?.id, activeProject?.notes]);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateProject(newName.trim(), "");
    setNewName("");
    setShowQuickCreate(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Architectural Gray & Petrol Blue Hero Strip */}
      <section className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-gradient-to-br from-[#F7F9FB] via-[#EFF4F7] to-[#DFEAEE] dark:from-[#1B2026] dark:via-[#19232B] dark:to-[#12303D] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-[#161C22] dark:text-[#EDF1F5]">
              {user?.fullName
                ? isFa
                  ? `سلام، ${user.fullName} — خوش آمدید`
                  : `Welcome back, ${user.fullName}`
                : t.dashboard.title}
            </h1>
            <p className="text-sm text-[#4F5D6B] dark:text-[#A4B2BF] leading-relaxed">
              {t.dashboard.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("explorer")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {t.dashboard.importDataset}
            </button>
            <button
              type="button"
              onClick={() => setShowQuickCreate((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white/90 dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] hover:border-[#0E5A72]/60 dark:hover:border-[#4BB2CC]/50 text-xs font-medium text-[#161C22] dark:text-[#EDF1F5] whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
              {t.dashboard.createProject}
            </button>
            <button
              type="button"
              onClick={() => onNavigate("training")}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white/90 dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] hover:border-[#0E5A72]/60 dark:hover:border-[#4BB2CC]/50 text-xs font-medium text-[#161C22] dark:text-[#EDF1F5] whitespace-nowrap"
            >
              <PlayCircle className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
              {t.dashboard.startTraining}
            </button>
            <a
              href="/api/installer/windows-bundle"
              download="ML-Studio-AI-Windows-Setup.zip"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white/90 dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] hover:border-emerald-600/50 text-xs font-medium text-[#161C22] dark:text-[#EDF1F5] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {isFa ? "دانلود فایل نصب (.zip)" : "Desktop Setup (.zip)"}
            </a>
          </div>
        </div>
      </section>

      {showQuickCreate && (
        <form
          onSubmit={handleQuickCreate}
          className="p-4 rounded-xl bg-white dark:bg-[#1B2026] border border-[#0E5A72]/40 flex items-center gap-3"
        >
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={isFa ? "نام پروژه جدید..." : "New project name..."}
            className="flex-1 px-3 py-2 rounded-lg bg-[#F4F6F8] dark:bg-[#14171A] border border-[#CBD3DC] dark:border-[#343E49] text-sm text-[#161C22] dark:text-[#EDF1F5]"
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white">
            {t.common.save}
          </button>
          <button
            type="button"
            onClick={() => setShowQuickCreate(false)}
            className="px-3 py-2 text-xs text-[#515E6B] dark:text-[#98A4B0]"
          >
            {t.common.cancel}
          </button>
        </form>
      )}

      {/* Real KPI Summary Strip (100% SQLite-backed) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t.dashboard.totalDatasets, value: stats.totalDatasets, icon: Database },
          { label: t.dashboard.trainedModels, value: stats.totalModels, icon: Layers },
          { label: t.dashboard.experiments, value: stats.totalExperiments, icon: FlaskConical },
          {
            label: t.dashboard.lessonsCompleted,
            value: stats.learningCompleted,
            suffix: "/ 15",
            icon: GraduationCap,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="p-5 rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] flex items-start justify-between gap-3"
            >
              <div>
                <div className="text-xs font-medium text-[#515E6B] dark:text-[#98A4B0]">{kpi.label}</div>
                <div className="text-3xl font-semibold text-[#161C22] dark:text-[#EDF1F5] mt-2 tabular-nums">
                  {kpi.value}
                  {kpi.suffix && (
                    <span className="text-sm font-normal text-[#6A7785] dark:text-[#7E8C99] ms-1.5">
                      {kpi.suffix}
                    </span>
                  )}
                </div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-[#0B4D63]/10 dark:bg-[#0E5A72]/25 text-[#0B4D63] dark:text-[#4BB2CC] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Subscription Status & Quick Usage Strip */}
      {subscription && (
        <section className="rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#0B4D63]/10 dark:bg-[#0E5A72]/25 text-[#0B4D63] dark:text-[#4BB2CC] flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                {isFa
                  ? `پلن فعلی: ${subscription.planNameFa}`
                  : `Current Plan: ${subscription.planNameEn}`}
                {subscription.tier === "pro" && subscription.daysRemaining > 0 && (
                  <span className="ms-2 text-xs font-normal text-[#0B4D63] dark:text-[#4BB2CC] tabular-nums">
                    {isFa
                      ? `(${subscription.daysRemaining} روز باقی‌مانده)`
                      : `(${subscription.daysRemaining} days left)`}
                  </span>
                )}
              </div>
              {usage && (
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#515E6B] dark:text-[#98A4B0] tabular-nums">
                  <span>
                    {isFa ? "پروژه‌ها" : "Projects"}: {usage.projects}/{subscription.entitlements.max_projects}
                  </span>
                  <span>
                    {isFa ? "دیتاست‌ها" : "Datasets"}: {usage.datasets}/{subscription.entitlements.max_datasets}
                  </span>
                  <span>
                    {isFa ? "مدل‌های این ماه" : "Models/mo"}: {usage.trainedModelsThisMonth}/
                    {subscription.entitlements.max_trained_models_per_month}
                  </span>
                  <span>
                    {isFa ? "پیام‌های AI" : "AI msgs/mo"}: {usage.aiMessagesThisMonth}/
                    {subscription.entitlements.max_ai_messages_per_month}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(subscription.tier === "pro" ? "account" : "pricing")}
              className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white whitespace-nowrap"
            >
              {subscription.tier === "pro"
                ? isFa
                  ? "مدیریت اشتراک"
                  : "Manage Subscription"
                : isFa
                ? "ارتقا به پرو"
                : "Upgrade to Pro"}
            </button>
            <button
              type="button"
              onClick={() => onNavigate("catalog")}
              className="px-3.5 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-xs font-medium text-[#161C22] dark:text-[#EDF1F5] hover:bg-[#F1F4F7] dark:hover:bg-[#242B33] whitespace-nowrap"
            >
              {isFa ? "کاتالوگ ۹۱ مدل" : "91-Model Catalog"}
            </button>
          </div>
        </section>
      )}

      {/* 10-Step Guided Onboarding Workflow */}
      <section className="rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
            {isFa ? "مسیر ۱۰ مرحله‌ای شروع سریع" : "10-Step ML Workflow Checklist"}
          </h2>
          <span className="text-xs text-[#515E6B] dark:text-[#98A4B0] tabular-nums">
            {isFa ? "تکمیل‌شده از روی داده‌های واقعی حساب" : "Synced with real workspace progress"}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {[
            { done: Boolean(user), labelFa: "۱. ساخت حساب", labelEn: "1. Account Ready", target: "account" as NavSection },
            { done: stats.totalDatasets > 0, labelFa: "۲. ورود داده", labelEn: "2. Import Data", target: "explorer" as NavSection },
            { done: stats.totalDatasets > 0, labelFa: "۳. پاک‌سازی داده", labelEn: "3. Clean Features", target: "cleaning" as NavSection },
            { done: stats.totalDatasets > 0, labelFa: "۴. مصورسازی", labelEn: "4. Visualize", target: "visualization" as NavSection },
            { done: true, labelFa: "۵. انتخاب از کاتالوگ", labelEn: "5. Browse Catalog", target: "catalog" as NavSection },
            { done: stats.totalExperiments > 0, labelFa: "۶. آموزش مدل", labelEn: "6. Train Model", target: "training" as NavSection },
            { done: stats.totalExperiments > 0, labelFa: "۷. ارزیابی دقیق", labelEn: "7. Evaluate", target: "evaluation" as NavSection },
            { done: stats.totalModels > 0, labelFa: "۸. پیش‌بینی عملی", labelEn: "8. Run Inference", target: "inference" as NavSection },
            { done: (usage?.nnRunsThisMonth ?? 0) > 0, labelFa: "۹. شبکه عصبی / RL / RAG", labelEn: "9. NN / RL / RAG", target: "nn_studio" as NavSection },
            { done: subscription?.tier === "pro", labelFa: "۱۰. ارتقا به پرو", labelEn: "10. Go Pro", target: "pricing" as NavSection },
          ].map((step) => (
            <button
              key={step.labelEn}
              type="button"
              onClick={() => onNavigate(step.target)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E2E7EC] dark:border-[#2E3640] hover:border-[#0E5A72]/50 text-start text-xs transition-colors"
            >
              {step.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Circle className="w-3.5 h-3.5 shrink-0 text-[#7A8794]" />
              )}
              <span className="truncate text-[#161C22] dark:text-[#EDF1F5]">
                {isFa ? step.labelFa : step.labelEn}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Studio Workbenches Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate("builder")}
          className="group text-start p-5 rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] hover:border-[#0E5A72]/60 dark:hover:border-[#4BB2CC]/50 transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
              <Boxes className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
              <span>{isFa ? "کارگاه یادگیری ماشین کلاسیک" : "Classical ML Workbench"}</span>
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#6A7785] group-hover:text-[#0B4D63] dark:group-hover:text-[#4BB2CC] transition-colors" />
          </div>
          <p className="text-xs text-[#515E6B] dark:text-[#98A4B0] mt-2 leading-relaxed">
            {isFa
              ? "پاکسازی داده، نمودارهای تعاملی و ۱۵ الگوریتم رگرسیون، طبقه‌بندی و خوشه‌بندی با کد پایتون."
              : "Explore data, clean features, and benchmark 15 regression, classification, and clustering algorithms."}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("nn_studio")}
          className="group text-start p-5 rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] hover:border-[#0E5A72]/60 dark:hover:border-[#4BB2CC]/50 transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
              <BrainCircuit className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
              <span>{isFa ? "استودیو شبکه‌های عصبی" : "Neural Network Studio"}</span>
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#6A7785] group-hover:text-[#0B4D63] dark:group-hover:text-[#4BB2CC] transition-colors" />
          </div>
          <p className="text-xs text-[#515E6B] dark:text-[#98A4B0] mt-2 leading-relaxed">
            {isFa
              ? "طراحی بصری لایه‌ها، آموزش زنده با نمودار خطا/دقت، ذخیره وزن‌ها و گفتگوی مستقیم با مدل."
              : "Design multi-layer topologies, monitor live epoch curves, and test inference directly in chat."}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("rag_studio")}
          className="group text-start p-5 rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] hover:border-[#0E5A72]/60 dark:hover:border-[#4BB2CC]/50 transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
              <BookOpenCheck className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
              <span>{isFa ? "استودیو جامع RAG" : "RAG Studio"}</span>
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#6A7785] group-hover:text-[#0B4D63] dark:group-hover:text-[#4BB2CC] transition-colors" />
          </div>
          <p className="text-xs text-[#515E6B] dark:text-[#98A4B0] mt-2 leading-relaxed">
            {isFa
              ? "پایگاه‌های دانش ایزوله، قطعه‌بندی هوشمند، جستجوی ترکیبی، پایپ‌لاین تصویری و ارزیابی دقیق."
              : "Build isolated Knowledge Bases, test hybrid retrieval & chunking, and evaluate grounded Q&A."}
          </p>
        </button>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Training Sessions & Model Performance (2 cols) */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E7EC] dark:border-[#2E3640] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                {t.dashboard.recentExperiments}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("evaluation")}
                className="text-xs font-medium text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
              >
                {isFa ? "مشاهده ارزیابی‌ها" : "Open Evaluation"}
              </button>
            </div>
            {recentExperiments.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#515E6B] dark:text-[#98A4B0]">
                <p>{t.dashboard.emptyExperiments}</p>
                <button
                  type="button"
                  onClick={() => onNavigate("explorer")}
                  className="mt-4 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
                >
                  {t.dashboard.importDataset}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="bg-[#F2F5F8] dark:bg-[#222830] border-b border-[#E2E7EC] dark:border-[#2E3640] text-xs text-[#515E6B] dark:text-[#98A4B0]">
                      <th className="py-2.5 px-4 text-start font-medium">Algorithm</th>
                      <th className="py-2.5 px-4 text-start font-medium">Dataset</th>
                      <th className="py-2.5 px-4 text-start font-medium">Task</th>
                      <th className="py-2.5 px-4 text-end font-medium">Metrics</th>
                      <th className="py-2.5 px-4 text-end font-medium">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E7EC] dark:divide-[#2A323B] text-[13px]">
                    {recentExperiments.map((exp) => (
                      <tr key={exp.id} className="hover:bg-[#F5F8FA] dark:hover:bg-[#222830]/70">
                        <td className="py-2.5 px-4 font-medium text-[#161C22] dark:text-[#EDF1F5]">
                          {exp.algorithm.replace(/_/g, " ")}
                        </td>
                        <td className="py-2.5 px-4 text-[#515E6B] dark:text-[#98A4B0]">
                          {exp.dataset_name || "—"}
                        </td>
                        <td className="py-2.5 px-4 text-[#515E6B] dark:text-[#98A4B0] capitalize">
                          {exp.problem_type}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono text-xs tabular-nums text-[#161C22] dark:text-[#D5DEE6]">
                          {formatPrimaryMetric(exp.problem_type, exp.metrics as Record<string, number | undefined>)}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono text-xs tabular-nums text-[#515E6B] dark:text-[#98A4B0]">
                          {exp.duration_ms} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E7EC] dark:border-[#2E3640] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                {t.dashboard.modelPerformance}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("library")}
                className="text-xs font-medium text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
              >
                {isFa ? "کتابخانه مدل‌ها" : "Open Model Library"}
              </button>
            </div>
            {recentModels.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#515E6B] dark:text-[#98A4B0]">
                No saved models yet. Save trained models from the Training Center or Evaluation view.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E7EC] dark:divide-[#2A323B]">
                {recentModels.map((m) => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#F5F8FA] dark:hover:bg-[#222830]/50">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#161C22] dark:text-[#EDF1F5] truncate">{m.name}</div>
                      <div className="text-xs text-[#515E6B] dark:text-[#98A4B0] mt-0.5">
                        {m.algorithm.replace(/_/g, " ")} · {m.problem_type} · v{m.version}
                      </div>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#0B4D63] dark:text-[#4BB2CC] shrink-0">
                      {formatPrimaryMetric(m.problem_type, m.metrics as Record<string, number | undefined>)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Projects & Active Project Notes (1 col) */}
        <div className="space-y-6">
          <div className="rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E7EC] dark:border-[#2E3640]">
              <h2 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                {t.dashboard.recentProjects}
              </h2>
            </div>
            <div className="divide-y divide-[#E2E7EC] dark:divide-[#2A323B]">
              {projects.map((p) => {
                const isActive = activeProject?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`px-5 py-3 flex items-center justify-between gap-3 ${
                      isActive ? "bg-[#0B4D63]/8 dark:bg-[#0E5A72]/20" : "hover:bg-[#F5F8FA] dark:hover:bg-[#222830]/50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProject(p.id)}
                      className="text-start min-w-0 flex-1"
                    >
                      <div className="text-sm font-medium text-[#161C22] dark:text-[#EDF1F5] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[#515E6B] dark:text-[#98A4B0] mt-0.5 tabular-nums">
                        {p.dataset_count ?? 0} datasets · {p.model_count ?? 0} models
                      </div>
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(p.id)}
                        title="Delete project"
                        className="p-1.5 rounded text-[#6A7785] hover:text-rose-500 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {activeProject && (
            <div className="p-5 rounded-xl bg-white dark:bg-[#1B2026] border border-[#CBD3DC] dark:border-[#2E3640] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                  {isFa ? `یادداشت‌های پروژه · ${activeProject.name}` : `Project Notes · ${activeProject.name}`}
                </h2>
                {notesSavedMsg && <span className="text-xs text-emerald-600 dark:text-emerald-400">Saved</span>}
              </div>
              <textarea
                rows={4}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Document experiment hypotheses, preprocessing choices, and evaluation takeaways..."
                className="w-full px-3 py-2 rounded-lg bg-[#F4F6F8] dark:bg-[#14171A] border border-[#CBD3DC] dark:border-[#343E49] text-xs text-[#161C22] dark:text-[#EDF1F5] resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveProjectNotes(activeProject.id, notesDraft);
                    setNotesSavedMsg(true);
                    setTimeout(() => setNotesSavedMsg(false), 2000);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
                >
                  {isFa ? "ذخیره یادداشت" : "Save Notes"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
