import React from "react";
import {
  LayoutDashboard,
  Database,
  Sparkles,
  BarChart3,
  Boxes,
  PlayCircle,
  LineChart,
  Rocket,
  BrainCircuit,
  MessageSquareCode,
  BookOpenCheck,
  Bot,
  Code2,
  FolderArchive,
  GraduationCap,
  Settings,
  ChevronLeft,
  ChevronRight,
  Compass,
  FlaskConical,
  Gamepad2,
  UserCircle2,
  CreditCard,
  ShieldCheck,
  Lock,
} from "lucide-react";
import type { Language, NavSection } from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  language: Language;
  collapsed: boolean;
  onToggleCollapse: () => void;
  isPro?: boolean;
  isAdmin?: boolean;
}

interface NavGroup {
  labelEn: string;
  labelFa: string;
  items: {
    id: NavSection;
    icon: React.ComponentType<{ className?: string }>;
    proOnly?: boolean;
    adminOnly?: boolean;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelEn: "Workspace",
    labelFa: "محیط کار",
    items: [
      { id: "dashboard", icon: LayoutDashboard },
      { id: "explorer", icon: Database },
      { id: "cleaning", icon: Sparkles },
      { id: "visualization", icon: BarChart3 },
    ],
  },
  {
    labelEn: "Machine Learning",
    labelFa: "یادگیری ماشین",
    items: [
      { id: "catalog", icon: Compass },
      { id: "builder", icon: Boxes },
      { id: "training", icon: PlayCircle },
      { id: "evaluation", icon: LineChart },
      { id: "inference", icon: Rocket },
      { id: "specialized", icon: FlaskConical, proOnly: true },
    ],
  },
  {
    labelEn: "Deep, RL & RAG",
    labelFa: "عمیق، تقویتی و RAG",
    items: [
      { id: "nn_studio", icon: BrainCircuit },
      { id: "nn_chat", icon: MessageSquareCode },
      { id: "rl_studio", icon: Gamepad2, proOnly: true },
      { id: "rag_studio", icon: BookOpenCheck, proOnly: true },
    ],
  },
  {
    labelEn: "Tools & Assets",
    labelFa: "ابزار و منابع",
    items: [
      { id: "assistant", icon: Bot },
      { id: "code", icon: Code2 },
      { id: "library", icon: FolderArchive },
      { id: "learning", icon: GraduationCap },
      { id: "settings", icon: Settings },
    ],
  },
  {
    labelEn: "Account & Admin",
    labelFa: "حساب و مدیریت",
    items: [
      { id: "account", icon: UserCircle2 },
      { id: "pricing", icon: CreditCard },
      { id: "admin", icon: ShieldCheck, adminOnly: true },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelect,
  language,
  collapsed,
  onToggleCollapse,
  isPro = false,
  isAdmin = false,
}) => {
  const t = TRANSLATIONS[language];
  const isRtl = language === "fa";

  return (
    <aside
      className={`${
        collapsed ? "w-[68px]" : "w-64"
      } shrink-0 bg-[#F7F9FB] dark:bg-[#1B2026] border-e border-[#CBD3DC] dark:border-[#2E3640] flex flex-col transition-all duration-150 select-none`}
    >
      {/* Brand Header */}
      <div className="h-14 px-3.5 flex items-center justify-between border-b border-[#CBD3DC] dark:border-[#2E3640]">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              width="26"
              height="26"
              viewBox="0 0 28 28"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="shrink-0"
              aria-hidden="true"
            >
              <rect width="28" height="28" rx="7" className="fill-[#0E5A72]" />
              <path
                d="M7.5 19.5V8.5L14 14L20.5 8.5V19.5"
                stroke="#EDF1F5"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="14" cy="14" r="2.2" fill="#4BB2CC" />
            </svg>
            <span className="text-[15px] font-semibold tracking-tight text-[#161C22] dark:text-[#EDF1F5] whitespace-nowrap truncate">
              {t.appTitle}
            </span>
          </div>
        )}
        {collapsed && (
          <svg
            width="24"
            height="24"
            viewBox="0 0 28 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="mx-auto shrink-0 hidden"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="7" className="fill-[#0E5A72]" />
          </svg>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Toggle sidebar"
          className={`p-1.5 rounded-lg text-[#515E6B] hover:text-[#161C22] dark:text-[#98A4B0] dark:hover:text-[#EDF1F5] hover:bg-[#E2E7EC] dark:hover:bg-[#272E37] transition-colors ${
            collapsed ? "mx-auto" : ""
          }`}
        >
          {collapsed ? (
            isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />
          ) : isRtl ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 py-3 px-2.5 space-y-4 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.labelEn} className="space-y-0.5">
              {!collapsed && (
                <div className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-[#6A7785] dark:text-[#6E7C8B]">
                  {isRtl ? group.labelFa : group.labelEn}
                </div>
              )}
              {visibleItems.map(({ id, icon: Icon, proOnly }) => {
                const active = activeSection === id;
                const locked = Boolean(proOnly && !isPro);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelect(id)}
                    title={collapsed ? t.nav[id] : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-[#0B4D63]/12 text-[#0B4D63] dark:bg-[#0E5A72]/28 dark:text-[#57C1DB] border border-[#0B4D63]/20 dark:border-[#3AA8C1]/30"
                        : "text-[#4D5966] dark:text-[#98A4B0] hover:text-[#161C22] dark:hover:text-[#EDF1F5] hover:bg-[#E6EBEF] dark:hover:bg-[#232A31] border border-transparent"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#0B4D63] dark:text-[#57C1DB]" : "text-[#657381] dark:text-[#7E8C99]"
                      }`}
                    />
                    {!collapsed && (
                      <span className="flex-1 text-start truncate">{t.nav[id]}</span>
                    )}
                    {!collapsed && locked && (
                      <Lock className="w-3.5 h-3.5 shrink-0 text-[#7A8794] dark:text-[#6E7C8B]" aria-label="Pro" />
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>
    </aside>
  );
};
