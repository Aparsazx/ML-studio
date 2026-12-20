import React, { useState } from "react";
import { CheckCircle2, Wifi, Download, Monitor } from "lucide-react";
import type { AppSettings, Language } from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface SettingsViewProps {
  settings: AppSettings;
  language: Language;
  onSaveSettings: (updates: Partial<AppSettings>) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ settings, language, onSaveSettings }) => {
  const t = TRANSLATIONS[language];
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedMsg, setSavedMsg] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(draft);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2000);
  };

  const handleTest = async () => {
    setTestResult({ ok: true, text: "Checking provider..." });
    try {
      const r = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: draft.ai_provider,
          ollamaUrl: draft.ollama_url,
          openaiBaseUrl: draft.openai_base_url,
        }),
      });
      const data = (await r.json()) as { ok: boolean; message?: string; error?: string };
      setTestResult({ ok: data.ok, text: data.ok ? data.message || "Connected" : data.error || "Failed" });
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : "Network error" });
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.settings}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Configure theme, English/Persian RTL interface, AI provider endpoints, and default training parameters.
          </p>
        </div>

        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
        >
          Save Settings
        </button>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-[#22C55E] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          Settings saved to SQLite database.
        </div>
      )}

      {/* Interface & Localization */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Appearance & Localization</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Theme</label>
            <select
              value={draft.theme}
              onChange={(e) => setDraft({ ...draft, theme: e.target.value as "dark" | "light" })}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
            >
              <option value="dark">Dark IDE (Default)</option>
              <option value="light">Light Workspace</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Interface Language</label>
            <select
              value={draft.language}
              onChange={(e) => setDraft({ ...draft, language: e.target.value as "en" | "fa" })}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
            >
              <option value="en">English (LTR)</option>
              <option value="fa">فارسی — Persian (RTL)</option>
            </select>
          </div>
        </div>
      </div>

      {/* AI Provider Settings */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">AI Assistant Provider</h2>
          <button
            type="button"
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            <Wifi className="w-3.5 h-3.5 text-[#06B6D4]" />
            Test Connection
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Active Provider</label>
            <select
              value={draft.ai_provider}
              onChange={(e) => setDraft({ ...draft, ai_provider: e.target.value as AppSettings["ai_provider"] })}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
            >
              <option value="gemini">Cloud Gemini (Built-in Server Proxy)</option>
              <option value="ollama">Ollama (Local Inference)</option>
              <option value="openai_compatible">OpenAI-Compatible Local API</option>
            </select>
          </div>

          {draft.ai_provider === "gemini" && (
            <div>
              <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Gemini Model</label>
              <select
                value={draft.ai_model}
                onChange={(e) => setDraft({ ...draft, ai_model: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Fast & Capable)</option>
                <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
              </select>
            </div>
          )}

          {draft.ai_provider === "ollama" && (
            <>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Ollama Server URL</label>
                <input
                  value={draft.ollama_url}
                  onChange={(e) => setDraft({ ...draft, ollama_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Ollama Model Name</label>
                <input
                  value={draft.ollama_model}
                  onChange={(e) => setDraft({ ...draft, ollama_model: e.target.value })}
                  placeholder="llama3.1, qwen2.5-coder, mistral..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
                />
              </div>
            </>
          )}

          {draft.ai_provider === "openai_compatible" && (
            <>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Base URL</label>
                <input
                  value={draft.openai_base_url}
                  onChange={(e) => setDraft({ ...draft, openai_base_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Model Identifier</label>
                <input
                  value={draft.openai_model}
                  onChange={(e) => setDraft({ ...draft, openai_model: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
                />
              </div>
            </>
          )}
        </div>

        {testResult && (
          <div className={`text-xs ${testResult.ok ? "text-[#22C55E]" : "text-red-500"}`}>{testResult.text}</div>
        )}
      </div>

      {/* Default ML Training & Storage */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Default ML Training & Workspace Preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Default Test Split</label>
            <input
              type="number"
              step="0.05"
              min="0.1"
              max="0.5"
              value={draft.default_test_size}
              onChange={(e) => setDraft({ ...draft, default_test_size: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Default Random State</label>
            <input
              type="number"
              value={draft.default_random_state}
              onChange={(e) => setDraft({ ...draft, default_random_state: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1.5">Default CV Folds</label>
            <input
              type="number"
              min="2"
              max="10"
              value={draft.default_cv_folds}
              onChange={(e) => setDraft({ ...draft, default_cv_folds: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
            />
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-[#98A4B0]">
          Persistent SQLite storage active at <span className="font-mono">./data/ml_studio.db</span>.
        </div>
      </div>

      {/* Desktop Installer & Offline Package */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
        <div className="flex items-start gap-3">
          <Monitor className="w-5 h-5 text-[#06B6D4] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {language === "fa" ? "دانلود و نصب روی سیستم (فایل نصاب ویندوز)" : "Download & Local Desktop Installer"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1 leading-relaxed">
              {language === "fa"
                ? "پکیج کامل برنامه را دانلود کرده، از حالت ZIP خارج کنید و فقط روی فایل install-windows.bat دوبار کلیک کنید. این نصاب به‌صورت خودکار پکیج‌ها را نصب، پروژه را بیلد و میانبر دسکتاپ ML Studio AI را ایجاد و اجرا می‌کند (نیازمند Node.js نسخه ۲۲ یا بالاتر)."
                : "Download the complete setup bundle, extract the ZIP, and double-click install-windows.bat. It automatically runs npm install, builds the production app, creates an ML Studio AI Desktop shortcut, and launches localhost:3000 (requires Node.js 22+)."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/api/installer/windows-bundle"
            download="ML-Studio-AI-Windows-Setup.zip"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
          >
            <Download className="w-3.5 h-3.5" />
            {language === "fa" ? "دانلود پکیج نصبی کامل ویندوز (.zip)" : "Download Full Windows Setup Bundle (.zip)"}
          </a>
          <a
            href="/api/installer/windows-script"
            download="install-windows.bat"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-800 dark:text-[#EDF1F5] hover:border-[#06B6D4]"
          >
            <Download className="w-3.5 h-3.5 text-[#06B6D4]" />
            {language === "fa" ? "دانلود فایل نصاب تکی (install-windows.bat)" : "Download Windows Installer Only (.bat)"}
          </a>
        </div>
      </div>
    </form>
  );
};
