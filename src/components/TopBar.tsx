import React, { useState, useEffect, useMemo } from "react";
import { Search, Bell, Settings as SettingsIcon, Sun, Moon, Plus, X, FolderKanban, LogOut, UserCircle2 } from "lucide-react";
import type {
  AppNotification,
  DatasetRecord,
  Language,
  ModelRecord,
  NNModelRecord,
  NavSection,
  ProjectRecord,
  SaaSUser,
  SubscriptionSummary,
  ThemeMode,
} from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface TopBarProps {
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  activeDataset: DatasetRecord | null;
  activeModelName: string | null;
  models: ModelRecord[];
  nnModels?: NNModelRecord[];
  theme: ThemeMode;
  language: Language;
  notifications: AppNotification[];
  user?: SaaSUser | null;
  subscription?: SubscriptionSummary | null;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (name: string, description: string) => Promise<void>;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onNavigate: (section: NavSection) => void;
  onClearNotifications: () => void;
  onLogout?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projects,
  activeProject,
  activeDataset,
  activeModelName,
  models,
  nnModels = [],
  theme,
  language,
  notifications,
  user,
  subscription,
  onSelectProject,
  onCreateProject,
  onToggleTheme,
  onToggleLanguage,
  onNavigate,
  onClearNotifications,
  onLogout,
}) => {
  const t = TRANSLATIONS[language];
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const items: { label: string; category: string; action: () => void }[] = [];

    (Object.keys(t.nav) as NavSection[]).forEach((sec) => {
      if (!q || t.nav[sec].toLowerCase().includes(q) || sec.includes(q)) {
        items.push({
          label: t.nav[sec],
          category: "Workspace",
          action: () => {
            onNavigate(sec);
            setSearchOpen(false);
          },
        });
      }
    });

    if (activeDataset) {
      activeDataset.columns.forEach((col) => {
        if (!q || col.toLowerCase().includes(q)) {
          items.push({
            label: col,
            category: `Column · ${activeDataset.name}`,
            action: () => {
              onNavigate("explorer");
              setSearchOpen(false);
            },
          });
        }
      });
    }

    models.forEach((m) => {
      if (!q || m.name.toLowerCase().includes(q) || m.algorithm.toLowerCase().includes(q)) {
        items.push({
          label: m.name,
          category: `Model · ${m.algorithm}`,
          action: () => {
            onNavigate("library");
            setSearchOpen(false);
          },
        });
      }
    });

    nnModels.forEach((nm) => {
      if (!q || nm.name.toLowerCase().includes(q) || nm.task_type.toLowerCase().includes(q)) {
        items.push({
          label: nm.name,
          category: `Neural Net · ${nm.task_type}`,
          action: () => {
            onNavigate("nn_chat");
            setSearchOpen(false);
          },
        });
      }
    });

    return items.slice(0, 12);
  }, [searchQuery, t.nav, activeDataset, models, nnModels, onNavigate]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleCreateProjSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    await onCreateProject(projName.trim(), projDesc.trim());
    setProjName("");
    setProjDesc("");
    setNewProjOpen(false);
  };

  return (
    <>
      <header className="h-14 px-5 bg-[#F7F9FB] dark:bg-[#1B2026] border-b border-[#CBD3DC] dark:border-[#2E3640] flex items-center justify-between gap-6 shrink-0">
        {/* Zone 1: Project Selector & Context Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <FolderKanban className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC] shrink-0" />
            <select
              aria-label={t.topBar.project}
              value={activeProject?.id || ""}
              onChange={(e) => onSelectProject(e.target.value)}
              className="bg-white dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[#161C22] dark:text-[#EDF1F5] max-w-[190px] truncate"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setNewProjOpen(true)}
              title={t.topBar.newProject}
              className="p-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-[#515E6B] dark:text-[#98A4B0] hover:text-[#161C22] dark:hover:text-[#EDF1F5] hover:bg-[#E6EBEF] dark:hover:bg-[#272E37] shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-[#515E6B] dark:text-[#98A4B0] truncate">
            <span aria-hidden="true">/</span>
            <span className="truncate max-w-[200px] tabular-nums">
              {activeDataset ? `${activeDataset.name} (${activeDataset.row_count} × ${activeDataset.col_count})` : t.topBar.noDataset}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[180px]">{activeModelName ? activeModelName : t.topBar.noModel}</span>
          </div>
        </div>

        {/* Zone 2 & 3: Global Search & Utility Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#EAEFF3] dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] text-xs text-[#515E6B] dark:text-[#98A4B0] hover:text-[#161C22] dark:hover:text-[#EDF1F5] whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
            <span>{t.topBar.searchPlaceholder}</span>
            <kbd className="ms-2 text-[11px] font-mono text-[#6A7785]">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={onToggleLanguage}
            className="px-2.5 py-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-xs font-medium text-[#161C22] dark:text-[#EDF1F5] hover:bg-[#E6EBEF] dark:hover:bg-[#272E37] whitespace-nowrap"
          >
            {language === "en" ? "FA" : "EN"}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={t.topBar.themeToggle}
            className="p-2 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-[#515E6B] dark:text-[#98A4B0] hover:text-[#161C22] dark:hover:text-[#EDF1F5] hover:bg-[#E6EBEF] dark:hover:bg-[#272E37]"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((p) => !p)}
              aria-label={t.topBar.notifications}
              className="p-2 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-[#515E6B] dark:text-[#98A4B0] hover:text-[#161C22] dark:hover:text-[#EDF1F5] hover:bg-[#E6EBEF] dark:hover:bg-[#272E37] relative"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 px-1 min-w-[16px] h-4 rounded bg-[#0E5A72] text-[10px] font-semibold text-white flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute end-0 mt-2 w-80 bg-white dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] rounded-xl shadow-xl z-50 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[#E2E7EC] dark:border-[#2E3640] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                    {t.topBar.notifications}
                  </span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearNotifications}
                      className="text-xs text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
                    >
                      {t.topBar.clearAll}
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E7EC] dark:divide-[#2E3640]">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-[#515E6B] dark:text-[#98A4B0] text-center">
                      No recent workspace events.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className="px-3.5 py-2.5 text-xs">
                        <div className="font-medium text-[#161C22] dark:text-[#EDF1F5]">{n.title}</div>
                        <div className="text-[#515E6B] dark:text-[#98A4B0] mt-0.5">{n.detail}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate("settings")}
            aria-label={t.nav.settings}
            className="p-2 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-[#515E6B] dark:text-[#98A4B0] hover:text-[#161C22] dark:hover:text-[#EDF1F5] hover:bg-[#E6EBEF] dark:hover:bg-[#272E37]"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>

          {user && (
            <div className="flex items-center gap-1.5 ps-2 ms-1 border-s border-[#CBD3DC] dark:border-[#343E49]">
              <button
                type="button"
                onClick={() => onNavigate("account")}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] hover:bg-[#E6EBEF] dark:hover:bg-[#272E37] text-xs whitespace-nowrap"
                title={user.email}
              >
                <UserCircle2 className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC] shrink-0" />
                <span className="hidden md:inline font-medium text-[#161C22] dark:text-[#EDF1F5] max-w-[110px] truncate">
                  {user.fullName || user.email.split("@")[0]}
                </span>
                <span className="text-[11px] font-medium text-[#0B4D63] dark:text-[#57C1DB]">
                  {user.role === "admin"
                    ? language === "fa"
                      ? "ادمین"
                      : "Admin"
                    : subscription?.tier === "pro"
                    ? language === "fa"
                      ? "پرو"
                      : "Pro"
                    : language === "fa"
                    ? "رایگان"
                    : "Free"}
                </span>
              </button>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label={language === "fa" ? "خروج" : "Sign out"}
                  title={language === "fa" ? "خروج از حساب" : "Sign out"}
                  className="p-2 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-[#515E6B] dark:text-[#98A4B0] hover:text-rose-500 hover:border-rose-500/40 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Global Search Modal */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center pt-24 px-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E2E7EC] dark:border-[#2E3640]">
              <Search className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.topBar.searchPlaceholder}
                className="flex-1 bg-transparent text-sm text-[#161C22] dark:text-[#EDF1F5] focus:outline-none"
              />
              <button type="button" onClick={() => setSearchOpen(false)} className="text-[#6A7785] hover:text-[#161C22] dark:hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E7EC] dark:divide-[#2E3640]">
              {searchResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#515E6B] dark:text-[#98A4B0]">No matching workspace items.</div>
              ) : (
                searchResults.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={item.action}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-start hover:bg-[#F1F4F7] dark:hover:bg-[#2A313B]"
                  >
                    <span className="text-sm font-medium text-[#161C22] dark:text-[#EDF1F5]">{item.label}</span>
                    <span className="text-xs text-[#515E6B] dark:text-[#98A4B0]">{item.category}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {newProjOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateProjSubmit}
            className="w-full max-w-md bg-white dark:bg-[#222830] border border-[#CBD3DC] dark:border-[#343E49] rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#161C22] dark:text-[#EDF1F5]">{t.topBar.newProject}</h3>
              <button type="button" onClick={() => setNewProjOpen(false)} className="text-[#6A7785] hover:text-[#161C22] dark:hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#515E6B] dark:text-[#98A4B0] mb-1.5">Project Name</label>
              <input
                required
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="e.g. Housing Price Regression"
                className="w-full px-3 py-2 rounded-lg bg-[#F4F6F8] dark:bg-[#14171A] border border-[#CBD3DC] dark:border-[#343E49] text-sm text-[#161C22] dark:text-[#EDF1F5]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#515E6B] dark:text-[#98A4B0] mb-1.5">Description</label>
              <textarea
                rows={3}
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                placeholder="Goal, dataset notes, or hypothesis..."
                className="w-full px-3 py-2 rounded-lg bg-[#F4F6F8] dark:bg-[#14171A] border border-[#CBD3DC] dark:border-[#343E49] text-sm text-[#161C22] dark:text-[#EDF1F5]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewProjOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#343E49] text-xs font-medium text-[#515E6B] dark:text-[#98A4B0]"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
