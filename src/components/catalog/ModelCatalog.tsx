import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, GitCompare, Heart, Lock, Search, Sparkles } from "lucide-react";
import type {
  DatasetProfile,
  DatasetRecord,
  Language,
  NavSection,
  SubscriptionSummary,
} from "../../types.ts";
import {
  MODEL_REGISTRY,
  REGISTRY_CATEGORIES,
  recommendModelsForDataset,
  type ModelRegistryEntry,
  type RegistryCategory,
} from "../../ml/modelRegistry.ts";

interface ModelCatalogProps {
  language: Language;
  subscription: SubscriptionSummary;
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  favorites: string[];
  onToggleFavorite: (modelKey: string) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const ModelCatalog: React.FC<ModelCatalogProps> = ({
  language,
  subscription,
  activeDataset,
  profile,
  favorites,
  onToggleFavorite,
  onNavigate,
}) => {
  const isFa = language === "fa";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<RegistryCategory | "all" | "favorites">("all");
  const [tierFilter, setTierFilter] = useState<"all" | "free" | "pro">("all");
  const [sortBy, setSortBy] = useState<"default" | "name" | "difficulty" | "cost">("default");
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [selected, setSelected] = useState<ModelRegistryEntry | null>(null);
  const [pythonCaps, setPythonCaps] = useState<{ reachable: boolean; packages: Record<string, boolean> }>({
    reachable: false,
    packages: {},
  });

  useEffect(() => {
    fetch("/api/ml/capabilities")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { pythonServiceReachable?: boolean; pythonPackages?: Record<string, boolean> } | null) => {
        if (d) {
          setPythonCaps({ reachable: Boolean(d.pythonServiceReachable), packages: d.pythonPackages ?? {} });
        }
      })
      .catch(() => {});
  }, []);

  const recommendations = useMemo(() => {
    if (!profile) return [];
    const targetCol = profile.columns[profile.columns.length - 1];
    return recommendModelsForDataset({
      rowCount: profile.rowCount,
      numericCols: profile.numericColumns.length,
      categoricalCols: profile.categoricalColumns.length,
      hasTarget: Boolean(targetCol),
      targetIsNumeric: targetCol?.inferredType === "numeric",
      targetUniqueCount: targetCol?.uniqueCount ?? 0,
    });
  }, [profile]);

  const diffRank = { beginner: 1, intermediate: 2, advanced: 3 };
  const costRank = { low: 1, medium: 2, high: 3 };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = MODEL_REGISTRY.filter((m) => {
      if (category === "favorites" && !favorites.includes(m.key)) return false;
      if (category !== "all" && category !== "favorites" && m.category !== category) return false;
      if (tierFilter !== "all" && m.tier !== tierFilter) return false;
      if (q) {
        const hay = `${m.nameEn} ${m.nameFa} ${m.summaryEn} ${m.summaryFa} ${m.category} ${m.key}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "name") {
      list = [...list].sort((a, b) => (isFa ? a.nameFa.localeCompare(b.nameFa) : a.nameEn.localeCompare(b.nameEn)));
    } else if (sortBy === "difficulty") {
      list = [...list].sort((a, b) => diffRank[a.difficulty] - diffRank[b.difficulty]);
    } else if (sortBy === "cost") {
      list = [...list].sort((a, b) => costRank[a.computeCost] - costRank[b.computeCost]);
    }
    return list;
  }, [query, category, tierFilter, sortBy, favorites, isFa]);

  const isAvailableNow = (entry: ModelRegistryEntry): boolean => {
    if (entry.engine === "native-ts" || entry.engine === "hybrid") return true;
    if (!entry.optionalPackage) return false;
    return pythonCaps.reachable && Boolean(pythonCaps.packages[entry.optionalPackage]);
  };

  const toggleCompare = (key: string) => {
    setCompareKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : prev.length < 3 ? [...prev, key] : prev
    );
  };

  const handleLaunch = (entry: ModelRegistryEntry) => {
    if (entry.tier === "pro" && subscription.tier !== "pro") {
      onNavigate("pricing");
      return;
    }
    onNavigate(entry.launchTarget);
  };

  const comparedEntries = compareKeys
    .map((k) => MODEL_REGISTRY.find((m) => m.key === k))
    .filter((x): x is ModelRegistryEntry => Boolean(x));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#161C22] dark:text-[#EDF1F5]">
            {isFa ? "کاتالوگ مرکزی مدل‌ها و الگوریتم‌ها" : "Central Model Registry & Catalog"}
          </h1>
          <p className="text-xs text-[#4F5D6B] dark:text-[#98A4B0]">
            {isFa
              ? `${MODEL_REGISTRY.length} الگوریتم در ۱۰ دسته · موتور بومی فعال · سرویس پایتون اختیاری: ${pythonCaps.reachable ? "متصل" : "عدم اتصال"}`
              : `${MODEL_REGISTRY.length} algorithms across 10 categories · Native engine active · Optional Python service: ${pythonCaps.reachable ? "connected" : "offline"}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 start-3 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isFa ? "جستجوی الگوریتم..." : "Search algorithms..."}
              className="ps-8 pe-3 py-2 w-56 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] text-xs"
            />
          </div>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as "all" | "free" | "pro")}
            className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] text-xs"
          >
            <option value="all">{isFa ? "همه سطوح" : "All Tiers"}</option>
            <option value="free">{isFa ? "رایگان" : "Free"}</option>
            <option value="pro">{isFa ? "پرو" : "Pro"}</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "default" | "name" | "difficulty" | "cost")}
            className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] text-xs"
          >
            <option value="default">{isFa ? "ترتیب دسته" : "Category Order"}</option>
            <option value="name">{isFa ? "بر اساس نام" : "Name"}</option>
            <option value="difficulty">{isFa ? "سختی" : "Difficulty"}</option>
            <option value="cost">{isFa ? "هزینه محاسباتی" : "Compute Cost"}</option>
          </select>
        </div>
      </div>

      {/* Dataset-based recommendations */}
      {activeDataset && recommendations.length > 0 && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F4FAFC] dark:bg-[#16232B] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0B4D63] dark:text-[#4BB2CC]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {isFa
                ? `پیشنهاد هوشمند برای دیتاست «${activeDataset.name}» (${activeDataset.row_count} سطر)`
                : `Recommended for "${activeDataset.name}" (${activeDataset.row_count} rows)`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {recommendations.map((rec) => (
              <button
                key={rec.key}
                type="button"
                onClick={() => handleLaunch(rec)}
                className="px-3 py-1.5 rounded-lg border border-[#0E5A72]/30 bg-white dark:bg-[#1B2026] text-xs font-medium hover:border-[#0E5A72] inline-flex items-center gap-1.5"
              >
                <span>{isFa ? rec.nameFa : rec.nameEn}</span>
                <ArrowUpRight className="w-3 h-3 text-[#0B4D63] dark:text-[#4BB2CC]" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Category tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
            category === "all"
              ? "bg-[#0E5A72] text-white"
              : "border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] hover:border-[#0E5A72]/50"
          }`}
        >
          {isFa ? `همه (${MODEL_REGISTRY.length})` : `All (${MODEL_REGISTRY.length})`}
        </button>
        <button
          type="button"
          onClick={() => setCategory("favorites")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 ${
            category === "favorites"
              ? "bg-[#0E5A72] text-white"
              : "border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026]"
          }`}
        >
          <Heart className="w-3 h-3" />
          {isFa ? `علاقه‌مندی (${favorites.length})` : `Favorites (${favorites.length})`}
        </button>
        {REGISTRY_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap tabular-nums ${
              category === c.id
                ? "bg-[#0E5A72] text-white"
                : "border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] hover:border-[#0E5A72]/50"
            }`}
          >
            {isFa ? c.nameFa : c.nameEn} · {c.countLabel}
          </button>
        ))}
      </div>

      {/* Compare bar */}
      {comparedEntries.length > 0 && (
        <div className="rounded-xl border border-[#0E5A72]/50 bg-white dark:bg-[#1B2026] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold flex items-center gap-1.5 text-[#0B4D63] dark:text-[#4BB2CC]">
              <GitCompare className="w-4 h-4" />
              {isFa ? `مقایسه (${comparedEntries.length}/3)` : `Compare (${comparedEntries.length}/3)`}
            </div>
            <button type="button" onClick={() => setCompareKeys([])} className="text-xs text-[#64748B] hover:underline">
              {isFa ? "پاک کردن" : "Clear"}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#2E3640] text-[#64748B]">
                  <th className="py-2 text-start font-medium">{isFa ? "مدل" : "Model"}</th>
                  <th className="py-2 text-start font-medium">{isFa ? "سطح" : "Tier"}</th>
                  <th className="py-2 text-start font-medium">{isFa ? "سختی" : "Difficulty"}</th>
                  <th className="py-2 text-start font-medium">{isFa ? "هزینه" : "Cost"}</th>
                  <th className="py-2 text-start font-medium">{isFa ? "موتور" : "Engine"}</th>
                </tr>
              </thead>
              <tbody>
                {comparedEntries.map((m) => (
                  <tr key={m.key} className="border-b border-[#E2E8F0]/60 dark:border-[#2E3640]/60 last:border-0">
                    <td className="py-2 font-medium">{isFa ? m.nameFa : m.nameEn}</td>
                    <td className="py-2 uppercase">{m.tier}</td>
                    <td className="py-2 capitalize">{m.difficulty}</td>
                    <td className="py-2 capitalize">{m.computeCost}</td>
                    <td className="py-2 font-mono text-[11px]">
                      {isAvailableNow(m) ? (m.engine === "native-ts" ? "Native TS" : "Hybrid/Python") : `Optional (${m.optionalPackage})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Registry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((entry) => {
          const locked = entry.tier === "pro" && subscription.tier !== "pro";
          const runnable = isAvailableNow(entry);
          const isFav = favorites.includes(entry.key);
          const isComp = compareKeys.includes(entry.key);

          return (
            <div
              key={entry.key}
              className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[11px] text-[#64748B] dark:text-[#98A4B0]">
                    {entry.category.replace(/_/g, " ")} · {entry.tier.toUpperCase()} · {entry.difficulty}
                  </div>
                  <h3 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5] truncate">
                    {isFa ? entry.nameFa : entry.nameEn}
                  </h3>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(entry.key)}
                    className={`p-1.5 rounded-md hover:bg-[#ECEFF2] dark:hover:bg-[#222830] ${isFav ? "text-[#0E5A72] dark:text-[#4BB2CC]" : "text-[#64748B]"}`}
                    title="Favorite"
                  >
                    <Heart className="w-3.5 h-3.5" fill={isFav ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCompare(entry.key)}
                    className={`p-1.5 rounded-md hover:bg-[#ECEFF2] dark:hover:bg-[#222830] ${isComp ? "text-[#0E5A72] dark:text-[#4BB2CC]" : "text-[#64748B]"}`}
                    title="Compare"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-xs text-[#4F5D6B] dark:text-[#A4B2BF] leading-relaxed flex-1">
                {isFa ? entry.summaryFa : entry.summaryEn}
              </p>

              <div className="text-[11px] text-[#64748B] dark:text-[#98A4B0] flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#2E3640]">
                <span className="truncate">
                  {runnable
                    ? isFa ? "آماده اجرا (موتور بومی)" : "Ready (Native Engine)"
                    : isFa ? `نیازمند بسته ${entry.optionalPackage}` : `Requires optional ${entry.optionalPackage}`}
                </span>
                <span className="shrink-0 capitalize">{entry.computeCost} cost</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLaunch(entry)}
                  className={`flex-1 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    locked
                      ? "bg-[#222830] text-white hover:bg-[#0E5A72]"
                      : "bg-[#0E5A72] text-white hover:bg-[#14728F]"
                  }`}
                >
                  {locked ? <Lock className="w-3 h-3" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                  <span>{locked ? (isFa ? "ارتقا به پرو" : "Upgrade to Pro") : (isFa ? "باز کردن در استودیو" : "Open Studio")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(entry)}
                  className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] text-xs hover:bg-[#ECEFF2] dark:hover:bg-[#222830]"
                >
                  {isFa ? "جزئیات" : "Docs"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Model Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setSelected(null)}>
          <div
            className="w-full max-w-lg rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-[#0B4D63] dark:text-[#4BB2CC]">
                {selected.category.replace(/_/g, " ")} · {selected.tier} · {selected.engine}
              </div>
              <h3 className="text-lg font-semibold">{isFa ? selected.nameFa : selected.nameEn}</h3>
              <p className="text-xs text-[#4F5D6B] dark:text-[#A4B2BF] leading-relaxed">
                {isFa ? selected.summaryFa : selected.summaryEn}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold mb-1.5">{isFa ? "مزایا" : "Pros"}</div>
                <ul className="space-y-1 text-[#4F5D6B] dark:text-[#A4B2BF]">
                  {(isFa ? selected.prosFa : selected.prosEn).map((p, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#0E5A72] dark:text-[#4BB2CC] shrink-0 mt-0.5" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="font-semibold mb-1.5">{isFa ? "محدودیت‌ها" : "Cons"}</div>
                <ul className="space-y-1 text-[#4F5D6B] dark:text-[#A4B2BF] list-disc list-inside">
                  {(isFa ? selected.consFa : selected.consEn).map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="text-xs text-[#64748B] dark:text-[#98A4B0] border-t border-[#E2E8F0] dark:border-[#2E3640] pt-3">
              <strong>{isFa ? "نیازمندی داده:" : "Data Requirements:"}</strong> {selected.dataRequirements}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-4 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] text-xs"
              >
                {isFa ? "بستن" : "Close"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selected;
                  setSelected(null);
                  handleLaunch(target);
                }}
                className="px-4 py-2 rounded-lg bg-[#0E5A72] text-white text-xs font-medium"
              >
                {isFa ? "اجرا" : "Launch"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
