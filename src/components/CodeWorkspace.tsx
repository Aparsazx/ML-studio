import React, { useEffect, useState } from "react";
import JSZip from "jszip";
import { Copy, Check, Download, RefreshCw, Bot, Package } from "lucide-react";
import type { DatasetRecord, Language, NavSection, TrainingConfig } from "../types.ts";
import { generatePythonPipeline } from "../ml/codeGenerator.ts";
import { exportRowsToCsv } from "../ml/importer.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface CodeWorkspaceProps {
  activeDataset: DatasetRecord | null;
  currentConfig: TrainingConfig;
  customCodeSnippet: string | null;
  language: Language;
  onClearCustomSnippet: () => void;
  onAskAIWithPrompt: (prompt: string) => void;
  onNavigate: (section: NavSection) => void;
}

export const CodeWorkspace: React.FC<CodeWorkspaceProps> = ({
  activeDataset,
  currentConfig,
  customCodeSnippet,
  language,
  onClearCustomSnippet,
  onAskAIWithPrompt,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const generatedCode = generatePythonPipeline(activeDataset, currentConfig, activeDataset?.history ?? []);
  const [code, setCode] = useState(generatedCode);
  const [viewMode, setViewMode] = useState<"highlight" | "edit">("highlight");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (customCodeSnippet) {
      setCode(customCodeSnippet);
    } else {
      setCode(generatedCode);
    }
  }, [generatedCode, customCodeSnippet]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExportPy = () => {
    const blob = new Blob([code], { type: "text/x-python;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentConfig.algorithm}_pipeline.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBundle = async () => {
    const zip = new JSZip();
    zip.file("pipeline.py", code);
    zip.file(
      "requirements.txt",
      "numpy>=1.26.0\npandas>=2.2.0\nscikit-learn>=1.5.0\njoblib>=1.4.0\nopenpyxl>=3.1.2\n"
    );
    zip.file(
      "README.md",
      `# ML Studio AI Exported Pipeline\n\nRun:\n\`\`\`bash\npip install -r requirements.txt\npython pipeline.py\n\`\`\`\n`
    );
    if (activeDataset) {
      zip.file(activeDataset.filename, exportRowsToCsv(activeDataset.columns, activeDataset.rows));
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDataset?.name || "ml_studio"}_python_project.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const highlightLine = (line: string): React.ReactNode => {
    if (line.trim().startsWith("#")) {
      return <span className="text-slate-400 italic">{line}</span>;
    }
    const keywords = /\b(import|from|as|if|else|def|return|print|True|False|None|for|in)\b/g;
    const parts = line.split(keywords);
    return parts.map((part, idx) => {
      if (/^(import|from|as|if|else|def|return|print|True|False|None|for|in)$/.test(part)) {
        return (
          <span key={idx} className="text-[#4BB2CC] font-medium">
            {part}
          </span>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.code}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Reproducible Scikit-Learn Python pipeline synchronized with your dataset, preprocessing steps, and model config.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode("highlight")}
              className={`px-3 py-1 rounded text-xs font-medium ${
                viewMode === "highlight" ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white" : "text-slate-500"
              }`}
            >
              Syntax View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("edit")}
              className={`px-3 py-1 rounded text-xs font-medium ${
                viewMode === "edit" ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white" : "text-slate-500"
              }`}
            >
              Edit Mode
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClearCustomSnippet();
              setCode(generatedCode);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Pipeline
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>

          <button
            type="button"
            onClick={handleExportPy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export .py
          </button>

          <button
            type="button"
            onClick={handleExportBundle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
          >
            <Package className="w-3.5 h-3.5" />
            Export Project (.zip)
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-[#0D1017] border border-slate-800 overflow-hidden">
        <div className="px-4 py-2.5 bg-[#1B2026] border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono">{currentConfig.algorithm}_pipeline.py</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onAskAIWithPrompt(`Please explain this Scikit-Learn Python pipeline step by step:\n\n\`\`\`python\n${code}\n\`\`\``);
                onNavigate("assistant");
              }}
              className="inline-flex items-center gap-1 text-[#06B6D4] hover:underline"
            >
              <Bot className="w-3.5 h-3.5" />
              Explain Code with AI
            </button>
            <button
              type="button"
              onClick={() => {
                onAskAIWithPrompt(`Review this Python code for edge cases, leakage risks, or potential runtime errors:\n\n\`\`\`python\n${code}\n\`\`\``);
                onNavigate("assistant");
              }}
              className="text-[#4BB2CC] hover:underline"
            >
              Debug / Review with AI
            </button>
          </div>
        </div>

        {viewMode === "edit" ? (
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            className="w-full h-[540px] p-4 bg-[#0D1017] text-[#EDF1F5] font-mono text-[13px] leading-6 focus:outline-none resize-y"
          />
        ) : (
          <div className="max-h-[540px] overflow-auto p-4 font-mono text-[13px] leading-6 text-[#E2E8F0]">
            {code.split("\n").map((line, i) => (
              <div key={i} className="flex">
                <span className="w-10 shrink-0 text-end pe-4 text-slate-600 select-none tabular-nums">
                  {i + 1}
                </span>
                <span className="whitespace-pre">{highlightLine(line)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
