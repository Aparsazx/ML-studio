import React, { useMemo, useState } from "react";
import { Upload, Download, Trash2, Edit3, ArrowUpDown, Search, RotateCcw, AlertTriangle, Check } from "lucide-react";
import type { ColumnType, DataRow, DatasetProfile, DatasetRecord, Language, NavSection } from "../types.ts";
import { parseDatasetFile, exportRowsToCsv, type ParsedDatasetResult } from "../ml/importer.ts";
import { applyColumnDelete, applyColumnRename, applyColumnTypeConversion, type CleaningPreviewResult } from "../ml/cleaner.ts";
import { BENCHMARK_DATASETS } from "../data/benchmarks.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface DatasetExplorerProps {
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  language: Language;
  onSelectDataset: (datasetId: string) => void;
  onImportParsedDataset: (parsed: ParsedDatasetResult) => Promise<void>;
  onUpdateDataset: (datasetId: string, preview: CleaningPreviewResult) => Promise<void>;
  onRestoreOriginal: (datasetId: string) => Promise<void>;
  onDeleteDataset: (datasetId: string) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DatasetExplorer: React.FC<DatasetExplorerProps> = ({
  datasets,
  activeDataset,
  profile,
  language,
  onSelectDataset,
  onImportParsedDataset,
  onUpdateDataset,
  onRestoreOriginal,
  onDeleteDataset,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCol, setFilterCol] = useState<string>("__all__");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);
  const pageSize = 25;

  // Confirmation modal for destructive/modifying column operations
  const [pendingAction, setPendingAction] = useState<CleaningPreviewResult | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ oldName: string; newName: string } | null>(null);

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImporting(true);
    try {
      const parsed = await parseDatasetFile(file);
      await onImportParsedDataset(parsed);
      setPage(0);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to parse dataset");
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  };

  const handleLoadBenchmark = async (id: string) => {
    const bm = BENCHMARK_DATASETS.find((b) => b.id === id);
    if (!bm) return;
    setImportError(null);
    setImporting(true);
    try {
      await onImportParsedDataset(bm.load());
      setPage(0);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to load benchmark dataset");
    } finally {
      setImporting(false);
    }
  };

  const filteredSortedRows = useMemo(() => {
    if (!activeDataset) return [];
    let list: DataRow[] = activeDataset.rows;

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      list = list.filter((row) => {
        if (filterCol !== "__all__") {
          return String(row[filterCol] ?? "").toLowerCase().includes(q);
        }
        return activeDataset.columns.some((c) => String(row[c] ?? "").toLowerCase().includes(q));
      });
    }

    if (sortCol) {
      list = [...list].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        if (typeof av === "number" && typeof bv === "number") {
          return sortDir === "asc" ? av - bv : bv - av;
        }
        return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      });
    }

    return list;
  }, [activeDataset, searchTerm, filterCol, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredSortedRows.length / pageSize));
  const pagedRows = filteredSortedRows.slice(page * pageSize, (page + 1) * pageSize);

  const handleExportCsv = () => {
    if (!activeDataset) return;
    const csv = exportRowsToCsv(activeDataset.columns, activeDataset.rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDataset.name}_exported.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const confirmAndApply = async () => {
    if (!activeDataset || !pendingAction) return;
    await onUpdateDataset(activeDataset.id, pendingAction);
    setPendingAction(null);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header & Import Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.explorer}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Import CSV, Excel (.xlsx/.xls), JSON, or TXT datasets and inspect automated statistical profiles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {datasets.length > 0 && (
            <select
              value={activeDataset?.id || ""}
              onChange={(e) => {
                onSelectDataset(e.target.value);
                setPage(0);
              }}
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-900 dark:text-[#EDF1F5]"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.row_count} × {d.col_count})
                </option>
              ))}
            </select>
          )}

          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{importing ? "Importing..." : "Import File"}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.json,.txt,.tsv"
              onChange={handleFileInput}
              className="hidden"
            />
          </label>

          {activeDataset && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => onRestoreOriginal(activeDataset.id)}
                title={t.common.restoreOriginal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.common.restoreOriginal}
              </button>
              <button
                type="button"
                onClick={() => onDeleteDataset(activeDataset.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-red-500/30 text-xs font-medium text-red-500 hover:bg-red-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {importError && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-500">
          {importError}
        </div>
      )}

      {/* Benchmark Loader Strip */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-[#98A4B0]">
          <span className="font-semibold text-slate-900 dark:text-[#EDF1F5]">Sample Benchmark Datasets:</span> Load a real tabular dataset to explore profiling, cleaning, and training immediately.
        </div>
        <div className="flex flex-wrap gap-2">
          {BENCHMARK_DATASETS.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => handleLoadBenchmark(bm.id)}
              className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]/80 hover:border-[#14728F]/60 text-xs font-medium text-slate-800 dark:text-[#EDF1F5] transition-colors whitespace-nowrap"
            >
              {bm.title}
            </button>
          ))}
        </div>
      </div>

      {!activeDataset || !profile ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-3">
          <div className="text-base font-medium text-slate-900 dark:text-[#EDF1F5]">No active dataset loaded</div>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] max-w-md mx-auto">
            Upload a local CSV, Excel (.xlsx/.xls), JSON, or TXT file above, or load one of the benchmark datasets to start exploring.
          </p>
        </div>
      ) : (
        <>
          {/* Dataset Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">{t.common.rows}</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-[#EDF1F5] mt-1">
                {profile.rowCount.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">{t.common.columns}</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-[#EDF1F5] mt-1">
                {profile.colCount}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">Numeric / Categorical</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-[#EDF1F5] mt-1">
                {profile.numericColumns.length} / {profile.categoricalColumns.length}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">{t.common.missing}</div>
              <div className={`text-xl font-semibold tabular-nums mt-1 ${profile.totalMissing > 0 ? "text-amber-500" : "text-[#22C55E]"}`}>
                {profile.totalMissing}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">{t.common.duplicates}</div>
              <div className={`text-xl font-semibold tabular-nums mt-1 ${profile.duplicateRows > 0 ? "text-amber-500" : "text-[#22C55E]"}`}>
                {profile.duplicateRows}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">{t.common.memory}</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-[#EDF1F5] mt-1">
                {formatBytes(profile.memoryBytes)}
              </div>
            </div>
          </div>

          {/* Column Profile Table */}
          <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Column Profile & Statistics</h2>
              <div className="flex items-center gap-3 text-xs">
                <button type="button" onClick={() => onNavigate("cleaning")} className="text-[#0B4D63] dark:text-[#4BB2CC] hover:underline">
                  Open Data Cleaning
                </button>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <button type="button" onClick={() => onNavigate("visualization")} className="text-[#06B6D4] hover:underline">
                  Visualize Columns
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2E3640] text-slate-500 dark:text-[#98A4B0]">
                    <th className="py-2.5 px-4 text-start font-medium">Column</th>
                    <th className="py-2.5 px-3 text-start font-medium">Type</th>
                    <th className="py-2.5 px-3 text-end font-medium">Missing</th>
                    <th className="py-2.5 px-3 text-end font-medium">Unique</th>
                    <th className="py-2.5 px-3 text-end font-medium">Mean</th>
                    <th className="py-2.5 px-3 text-end font-medium">Median</th>
                    <th className="py-2.5 px-3 text-end font-medium">Std Dev</th>
                    <th className="py-2.5 px-3 text-end font-medium">Min / Max</th>
                    <th className="py-2.5 px-3 text-end font-medium">Outliers / Mode</th>
                    <th className="py-2.5 px-4 text-end font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/70">
                  {profile.columns.map((cp) => (
                    <tr key={cp.name} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-[#EDF1F5]">
                        {renameTarget?.oldName === cp.name ? (
                          <div className="flex items-center gap-1">
                            <input
                              autoFocus
                              value={renameTarget.newName}
                              onChange={(e) => setRenameTarget({ ...renameTarget, newName: e.target.value })}
                              className="w-28 px-2 py-0.5 rounded bg-slate-100 dark:bg-[#14171A] border border-[#14728F] text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  const res = applyColumnRename(activeDataset.columns, activeDataset.rows, cp.name, renameTarget.newName);
                                  setPendingAction(res);
                                  setRenameTarget(null);
                                } catch (err) {
                                  setImportError(err instanceof Error ? err.message : "Rename error");
                                }
                              }}
                              className="text-[#22C55E]"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          cp.name
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          aria-label={`Type for ${cp.name}`}
                          value={cp.inferredType}
                          onChange={(e) => {
                            const res = applyColumnTypeConversion(
                              activeDataset.columns,
                              activeDataset.rows,
                              cp.name,
                              e.target.value as ColumnType
                            );
                            setPendingAction(res);
                          }}
                          className="bg-transparent border border-slate-200 dark:border-[#343E49]/70 rounded px-1.5 py-0.5 text-xs text-slate-700 dark:text-slate-300"
                        >
                          <option value="numeric">numeric</option>
                          <option value="categorical">categorical</option>
                          <option value="boolean">boolean</option>
                        </select>
                      </td>
                      <td className={`py-2.5 px-3 text-end font-mono tabular-nums ${cp.missingCount > 0 ? "text-amber-500" : "text-slate-500 dark:text-[#98A4B0]"}`}>
                        {cp.missingCount} ({cp.missingPct.toFixed(1)}%)
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cp.uniqueCount}
                      </td>
                      {/* Numeric-only statistics; never display inappropriate numeric averages on categorical columns */}
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cp.inferredType === "numeric" && cp.mean !== undefined ? cp.mean.toFixed(2) : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cp.inferredType === "numeric" && cp.median !== undefined ? cp.median.toFixed(2) : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cp.inferredType === "numeric" && cp.std !== undefined ? cp.std.toFixed(2) : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {cp.inferredType === "numeric" && cp.min !== undefined && cp.max !== undefined
                          ? `${cp.min.toFixed(2)} / ${cp.max.toFixed(2)}`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-500 dark:text-[#98A4B0]">
                        {cp.inferredType === "numeric"
                          ? `${cp.outlierCount ?? 0} IQR outliers`
                          : cp.mode !== undefined && cp.mode !== null
                          ? `Mode: ${String(cp.mode)}`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-4 text-end">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setRenameTarget({ oldName: cp.name, newName: cp.name })}
                            title="Rename column"
                            className="text-slate-400 hover:text-[#4BB2CC]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                setPendingAction(applyColumnDelete(activeDataset.columns, activeDataset.rows, cp.name));
                              } catch (err) {
                                setImportError(err instanceof Error ? err.message : "Delete error");
                              }
                            }}
                            title="Delete column"
                            className="text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Interactive Data Table */}
          <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                Interactive Rows ({filteredSortedRows.length.toLocaleString()} matching)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={filterCol}
                  onChange={(e) => {
                    setFilterCol(e.target.value);
                    setPage(0);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-700 dark:text-[#EDF1F5]"
                >
                  <option value="__all__">All columns</option>
                  {activeDataset.columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-2" />
                  <input
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Filter values..."
                    className="ps-8 pe-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-[#1B2026] z-10">
                  <tr className="border-b border-slate-200 dark:border-[#2E3640] text-slate-500 dark:text-[#98A4B0]">
                    <th className="py-2.5 px-3 text-end font-mono w-12">#</th>
                    {activeDataset.columns.map((col) => (
                      <th key={col} className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
                            else {
                              setSortCol(col);
                              setSortDir("asc");
                            }
                          }}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#EDF1F5]"
                        >
                          <span>{col}</span>
                          <ArrowUpDown className="w-3 h-3 opacity-60" />
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/60">
                  {pagedRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="py-2 px-3 text-end font-mono tabular-nums text-slate-400">
                        {page * pageSize + idx + 1}
                      </td>
                      {activeDataset.columns.map((col) => {
                        const val = row[col];
                        const isMissing = val === null || val === undefined || val === "";
                        return (
                          <td
                            key={col}
                            className={`py-2 px-3 whitespace-nowrap ${
                              typeof val === "number" ? "font-mono tabular-nums" : ""
                            } ${isMissing ? "text-amber-500 italic" : "text-slate-800 dark:text-slate-200"}`}
                          >
                            {isMissing ? "null" : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-[#2E3640] flex items-center justify-between text-xs text-slate-500 dark:text-[#98A4B0]">
              <span className="tabular-nums">
                Page {page + 1} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-3 py-1 rounded border border-slate-200 dark:border-[#343E49] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-3 py-1 rounded border border-slate-200 dark:border-[#343E49] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Confirmation Dialog before modifying dataset */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">Confirm Dataset Modification</h3>
                <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">{pendingAction.summary}</p>
                <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-2">
                  Your original imported snapshot remains safely preserved and can be restored anytime.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#98A4B0]"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={confirmAndApply}
                className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
              >
                Confirm & Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
