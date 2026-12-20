import React, { useMemo, useRef, useState } from "react";
import { ZoomIn, ZoomOut, RotateCcw, Download, BookmarkPlus, Sparkles } from "lucide-react";
import type { DatasetProfile, DatasetRecord, Language, NavSection } from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface VisualizationStudioProps {
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  language: Language;
  savedCharts: { id: string; title: string; config_json: string; created_at: string }[];
  onSaveChart: (title: string, config: Record<string, unknown>) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

type ChartType =
  | "scatter"
  | "line"
  | "bar"
  | "histogram"
  | "boxplot"
  | "heatmap"
  | "correlation"
  | "pairplot"
  | "distribution";

const SERIES_COLORS = ["#2D8FA8", "#4BB2CC", "#22C55E", "#F59E0B", "#EC4899", "#1F7A8C", "#14B8A6"];

export const VisualizationStudio: React.FC<VisualizationStudioProps> = ({
  activeDataset,
  profile,
  language,
  savedCharts,
  onSaveChart,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const svgRef = useRef<SVGSVGElement | null>(null);

  const numericCols = profile?.numericColumns ?? [];
  const allCols = activeDataset?.columns ?? [];

  const [chartType, setChartType] = useState<ChartType>("scatter");
  const [xCol, setXCol] = useState<string>(numericCols[0] || allCols[0] || "");
  const [yCol, setYCol] = useState<string>(numericCols[1] || numericCols[0] || allCols[1] || "");
  const [colorCol, setColorCol] = useState<string>("__none__");
  const [filterCol, setFilterCol] = useState<string>("__none__");
  const [filterVal, setFilterVal] = useState<string>("__all__");

  // Zoom & Pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [saveTitle, setSaveTitle] = useState("");

  // Sync defaults when dataset changes
  React.useEffect(() => {
    if (!activeDataset || !profile) return;
    setXCol((prev) => (allCols.includes(prev) ? prev : numericCols[0] || allCols[0] || ""));
    setYCol((prev) => (allCols.includes(prev) ? prev : numericCols[1] || numericCols[0] || allCols[0] || ""));
    setColorCol("__none__");
    setFilterCol("__none__");
    setFilterVal("__all__");
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeDataset?.id]);

  const filterValues = useMemo(() => {
    if (!activeDataset || filterCol === "__none__") return [];
    return Array.from(new Set(activeDataset.rows.map((r) => String(r[filterCol] ?? "null")))).slice(0, 30);
  }, [activeDataset, filterCol]);

  const filteredRows = useMemo(() => {
    if (!activeDataset) return [];
    if (filterCol === "__none__" || filterVal === "__all__") return activeDataset.rows;
    return activeDataset.rows.filter((r) => String(r[filterCol] ?? "null") === filterVal);
  }, [activeDataset, filterCol, filterVal]);

  const recommendations = useMemo(() => {
    if (!profile) return [];
    const recs: { label: string; type: ChartType; x: string; y: string; color?: string }[] = [];
    if (profile.numericColumns.length >= 2) {
      recs.push({
        label: `Scatter: ${profile.numericColumns[0]} vs ${profile.numericColumns[1]}`,
        type: "scatter",
        x: profile.numericColumns[0],
        y: profile.numericColumns[1],
        color: profile.categoricalColumns[0] || "__none__",
      });
      recs.push({
        label: "Correlation Matrix Heatmap",
        type: "correlation",
        x: profile.numericColumns[0],
        y: profile.numericColumns[1],
      });
      recs.push({
        label: "Pair Plot Matrix",
        type: "pairplot",
        x: profile.numericColumns[0],
        y: profile.numericColumns[1],
        color: profile.categoricalColumns[0] || "__none__",
      });
    }
    if (profile.categoricalColumns.length >= 1 && profile.numericColumns.length >= 1) {
      recs.push({
        label: `Bar Mean: ${profile.numericColumns[0]} by ${profile.categoricalColumns[0]}`,
        type: "bar",
        x: profile.categoricalColumns[0],
        y: profile.numericColumns[0],
      });
    }
    if (profile.numericColumns.length >= 1) {
      recs.push({
        label: `Distribution (KDE): ${profile.numericColumns[0]}`,
        type: "distribution",
        x: profile.numericColumns[0],
        y: profile.numericColumns[0],
      });
    }
    return recs;
  }, [profile]);

  if (!activeDataset || !profile) {
    return (
      <div className="max-w-3xl mx-auto p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">{t.nav.visualization}</h2>
        <p className="text-sm text-slate-500 dark:text-[#98A4B0]">{t.common.noDatasetSelected}</p>
        <button
          type="button"
          onClick={() => onNavigate("explorer")}
          className="px-4 py-2 rounded-lg bg-[#0E5A72] text-xs font-medium text-white"
        >
          {t.common.goToExplorer}
        </button>
      </div>
    );
  }

  const W = 780;
  const H = 430;
  const PAD = { top: 32, right: 32, bottom: 52, left: 64 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDataset.name}_${chartType}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    const title = saveTitle.trim() || `${chartType.toUpperCase()}: ${xCol}${yCol ? ` vs ${yCol}` : ""}`;
    await onSaveChart(title, { chartType, xCol, yCol, colorCol, filterCol, filterVal });
    setSaveTitle("");
  };

  // Color category lookup
  const colorCategories = useMemo(() => {
    if (colorCol === "__none__") return [];
    return Array.from(new Set(filteredRows.map((r) => String(r[colorCol] ?? "null")))).slice(0, 8);
  }, [filteredRows, colorCol]);

  const getColorForRow = (r: Record<string, unknown>) => {
    if (colorCol === "__none__") return SERIES_COLORS[0];
    const idx = colorCategories.indexOf(String(r[colorCol] ?? "null"));
    return SERIES_COLORS[(idx >= 0 ? idx : 0) % SERIES_COLORS.length];
  };

  const renderChartContent = () => {
    if (chartType === "scatter" || chartType === "line") {
      const pts = filteredRows
        .map((r, i) => ({
          x: typeof r[xCol] === "number" ? (r[xCol] as number) : i,
          y: typeof r[yCol] === "number" ? (r[yCol] as number) : NaN,
          color: getColorForRow(r),
          raw: r,
        }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
        .slice(0, 600);

      if (pts.length === 0) {
        return <text x={W / 2} y={H / 2} textAnchor="middle" fill="#98A4B0" fontSize="13">Select numeric X and Y columns for this chart.</text>;
      }

      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);

      const sx = (v: number) => PAD.left + ((v - minX) / (maxX - minX)) * plotW;
      const sy = (v: number) => PAD.top + plotH - ((v - minY) / (maxY - minY)) * plotH;

      const sortedPts = chartType === "line" ? [...pts].sort((a, b) => a.x - b.x) : pts;
      const linePath =
        chartType === "line"
          ? sortedPts.map((p, idx) => `${idx === 0 ? "M" : "L"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ")
          : "";

      return (
        <g>
          {[0, 0.25, 0.5, 0.75, 1].map((tFrac) => {
            const yVal = minY + tFrac * (maxY - minY);
            const yPos = sy(yVal);
            return (
              <g key={tFrac}>
                <line x1={PAD.left} y1={yPos} x2={W - PAD.right} y2={yPos} stroke="currentColor" strokeOpacity="0.1" />
                <text x={PAD.left - 8} y={yPos + 4} textAnchor="end" fontSize="10" fill="#98A4B0">
                  {yVal.toFixed(1)}
                </text>
              </g>
            );
          })}
          {[0, 0.25, 0.5, 0.75, 1].map((tFrac) => {
            const xVal = minX + tFrac * (maxX - minX);
            const xPos = sx(xVal);
            return (
              <text key={tFrac} x={xPos} y={H - PAD.bottom + 18} textAnchor="middle" fontSize="10" fill="#98A4B0">
                {xVal.toFixed(1)}
              </text>
            );
          })}
          {chartType === "line" && (
            <path d={linePath} fill="none" stroke="#2D8FA8" strokeWidth="2" />
          )}
          {sortedPts.map((p, idx) => (
            <circle
              key={idx}
              cx={sx(p.x)}
              cy={sy(p.y)}
              r={chartType === "line" ? 3 : 4.2}
              fill={p.color}
              fillOpacity={0.82}
              className="cursor-pointer"
              onMouseEnter={() => setTooltip({ x: sx(p.x), y: sy(p.y), text: `${xCol}: ${p.x.toFixed(2)}, ${yCol}: ${p.y.toFixed(2)}` })}
              onMouseLeave={() => setTooltip(null)}
            />
          ))}
          <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#98A4B0">
            {xCol}
          </text>
          <text x={16} y={H / 2} textAnchor="middle" fontSize="12" fill="#98A4B0" transform={`rotate(-90 16 ${H / 2})`}>
            {yCol}
          </text>
        </g>
      );
    }

    if (chartType === "bar") {
      const groups = new Map<string, { sum: number; count: number }>();
      const yIsNum = profile.numericColumns.includes(yCol);
      for (const r of filteredRows) {
        const key = String(r[xCol] ?? "null");
        const entry = groups.get(key) ?? { sum: 0, count: 0 };
        entry.count++;
        if (yIsNum && typeof r[yCol] === "number") entry.sum += r[yCol] as number;
        groups.set(key, entry);
      }
      const bars = Array.from(groups.entries())
        .map(([k, v]) => ({ label: k, value: yIsNum ? v.sum / Math.max(1, v.count) : v.count }))
        .slice(0, 14);
      const maxV = Math.max(1, ...bars.map((b) => b.value));
      const bw = Math.max(14, (plotW / Math.max(1, bars.length)) * 0.65);

      return (
        <g>
          {bars.map((b, i) => {
            const x = PAD.left + (i + 0.5) * (plotW / bars.length) - bw / 2;
            const h = (b.value / maxV) * plotH;
            const y = PAD.top + plotH - h;
            return (
              <g key={b.label}>
                <rect
                  x={x}
                  y={y}
                  width={bw}
                  height={h}
                  rx={4}
                  fill={SERIES_COLORS[i % SERIES_COLORS.length]}
                  onMouseEnter={() => setTooltip({ x: x + bw / 2, y, text: `${b.label}: ${b.value.toFixed(2)}` })}
                  onMouseLeave={() => setTooltip(null)}
                />
                <text x={x + bw / 2} y={H - PAD.bottom + 16} textAnchor="middle" fontSize="10" fill="#98A4B0">
                  {b.label.slice(0, 10)}
                </text>
              </g>
            );
          })}
          <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#98A4B0">
            {xCol} ({yIsNum ? `Mean ${yCol}` : "Count"})
          </text>
        </g>
      );
    }

    if (chartType === "histogram" || chartType === "distribution") {
      const vals = filteredRows.map((r) => r[xCol]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (vals.length === 0) {
        return <text x={W / 2} y={H / 2} textAnchor="middle" fill="#98A4B0" fontSize="13">Select a numeric column for histogram/distribution.</text>;
      }
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals) === minV ? minV + 1 : Math.max(...vals);
      const nBins = 16;
      const binSize = (maxV - minV) / nBins;
      const bins = new Array(nBins).fill(0);
      for (const v of vals) {
        const idx = Math.min(nBins - 1, Math.floor((v - minV) / binSize));
        bins[idx]++;
      }
      const maxBin = Math.max(1, ...bins);
      const bw = plotW / nBins - 2;

      // KDE curve for distribution plot
      let kdePath = "";
      if (chartType === "distribution") {
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || 1;
        const bwKde = 1.06 * std * Math.pow(vals.length, -0.2);
        const pts: { x: number; y: number }[] = [];
        for (let s = 0; s <= 50; s++) {
          const xVal = minV + (s / 50) * (maxV - minV);
          let density = 0;
          for (const v of vals) {
            const u = (xVal - v) / bwKde;
            density += Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI);
          }
          density /= vals.length * bwKde;
          pts.push({ x: PAD.left + (s / 50) * plotW, y: density });
        }
        const maxDens = Math.max(1e-9, ...pts.map((p) => p.y));
        kdePath = pts
          .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${(PAD.top + plotH - (p.y / maxDens) * plotH * 0.92).toFixed(1)}`)
          .join(" ");
      }

      return (
        <g>
          {bins.map((count, i) => {
            const x = PAD.left + i * (plotW / nBins);
            const h = (count / maxBin) * plotH;
            const y = PAD.top + plotH - h;
            const lo = (minV + i * binSize).toFixed(1);
            const hi = (minV + (i + 1) * binSize).toFixed(1);
            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={bw}
                height={h}
                rx={2}
                fill="#0E5A72"
                fillOpacity={chartType === "distribution" ? 0.45 : 0.85}
                onMouseEnter={() => setTooltip({ x: x + bw / 2, y, text: `[${lo}, ${hi}): ${count} rows` })}
                onMouseLeave={() => setTooltip(null)}
              />
            );
          })}
          {chartType === "distribution" && <path d={kdePath} fill="none" stroke="#06B6D4" strokeWidth="2.5" />}
          <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#98A4B0">
            {xCol}
          </text>
        </g>
      );
    }

    if (chartType === "boxplot") {
      const cols = numericCols.slice(0, 6);
      if (cols.length === 0) {
        return <text x={W / 2} y={H / 2} textAnchor="middle" fill="#98A4B0" fontSize="13">No numeric columns available.</text>;
      }
      const stats = cols.map((c) => {
        const vals = filteredRows.map((r) => r[c]).filter((v): v is number => typeof v === "number").sort((a, b) => a - b);
        const q = (p: number) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] ?? 0;
        return { col: c, min: vals[0] ?? 0, q1: q(0.25), med: q(0.5), q3: q(0.75), max: vals[vals.length - 1] ?? 0 };
      });
      const gMin = Math.min(...stats.map((s) => s.min));
      const gMax = Math.max(...stats.map((s) => s.max)) === gMin ? gMin + 1 : Math.max(...stats.map((s) => s.max));
      const sy = (v: number) => PAD.top + plotH - ((v - gMin) / (gMax - gMin)) * plotH;

      return (
        <g>
          {stats.map((s, i) => {
            const cx = PAD.left + (i + 0.5) * (plotW / stats.length);
            const bw = 34;
            return (
              <g key={s.col}>
                <line x1={cx} y1={sy(s.min)} x2={cx} y2={sy(s.max)} stroke="#98A4B0" strokeWidth="1.5" />
                <rect
                  x={cx - bw / 2}
                  y={sy(s.q3)}
                  width={bw}
                  height={Math.max(2, sy(s.q1) - sy(s.q3))}
                  fill="#0E5A72"
                  fillOpacity={0.35}
                  stroke="#0E5A72"
                  strokeWidth="1.5"
                  onMouseEnter={() =>
                    setTooltip({ x: cx, y: sy(s.q3), text: `${s.col}: Med ${s.med.toFixed(2)} (Q1 ${s.q1.toFixed(1)} – Q3 ${s.q3.toFixed(1)})` })
                  }
                  onMouseLeave={() => setTooltip(null)}
                />
                <line x1={cx - bw / 2} y1={sy(s.med)} x2={cx + bw / 2} y2={sy(s.med)} stroke="#06B6D4" strokeWidth="2.5" />
                <text x={cx} y={H - PAD.bottom + 18} textAnchor="middle" fontSize="10" fill="#98A4B0">
                  {s.col.slice(0, 12)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (chartType === "correlation") {
      const cols = profile.correlationMatrix.columns.slice(0, 8);
      const vals = profile.correlationMatrix.values;
      if (cols.length < 2) {
        return <text x={W / 2} y={H / 2} textAnchor="middle" fill="#98A4B0" fontSize="13">Need at least 2 numeric columns for correlation matrix.</text>;
      }
      const cellSize = Math.min(44, Math.floor(Math.min(plotW, plotH) / cols.length));
      const startX = PAD.left + (plotW - cellSize * cols.length) / 2;
      const startY = PAD.top + (plotH - cellSize * cols.length) / 2;

      return (
        <g>
          {cols.map((rCol, r) =>
            cols.map((cCol, c) => {
              const v = vals[r]?.[c] ?? 0;
              const color = v >= 0 ? `rgba(99, 102, 241, ${0.15 + Math.abs(v) * 0.85})` : `rgba(239, 68, 68, ${0.15 + Math.abs(v) * 0.85})`;
              const x = startX + c * cellSize;
              const y = startY + r * cellSize;
              return (
                <g key={`${r}-${c}`}>
                  <rect
                    x={x}
                    y={y}
                    width={cellSize - 2}
                    height={cellSize - 2}
                    rx={4}
                    fill={color}
                    onMouseEnter={() => setTooltip({ x: x + cellSize / 2, y, text: `${rCol} × ${cCol}: r = ${v.toFixed(3)}` })}
                    onMouseLeave={() => setTooltip(null)}
                  />
                  <text x={x + cellSize / 2 - 1} y={y + cellSize / 2 + 3} textAnchor="middle" fontSize="10" fill="#EDF1F5">
                    {v.toFixed(2)}
                  </text>
                </g>
              );
            })
          )}
          {cols.map((c, i) => (
            <React.Fragment key={c}>
              <text x={startX - 8} y={startY + i * cellSize + cellSize / 2 + 3} textAnchor="end" fontSize="10" fill="#98A4B0">
                {c.slice(0, 12)}
              </text>
              <text x={startX + i * cellSize + cellSize / 2} y={startY + cols.length * cellSize + 14} textAnchor="middle" fontSize="10" fill="#98A4B0">
                {c.slice(0, 9)}
              </text>
            </React.Fragment>
          ))}
        </g>
      );
    }

    if (chartType === "heatmap") {
      const xs = filteredRows.map((r) => r[xCol]).filter((v): v is number => typeof v === "number");
      const ys = filteredRows.map((r) => r[yCol]).filter((v): v is number => typeof v === "number");
      if (xs.length === 0 || ys.length === 0) {
        return <text x={W / 2} y={H / 2} textAnchor="middle" fill="#98A4B0" fontSize="13">Select two numeric columns for 2D density heatmap.</text>;
      }
      const minX = Math.min(...xs), maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);
      const g = 10;
      const grid: number[][] = Array.from({ length: g }, () => new Array(g).fill(0));
      for (const r of filteredRows) {
        const xv = r[xCol], yv = r[yCol];
        if (typeof xv !== "number" || typeof yv !== "number") continue;
        const gx = Math.min(g - 1, Math.floor(((xv - minX) / (maxX - minX)) * g));
        const gy = Math.min(g - 1, Math.floor(((yv - minY) / (maxY - minY)) * g));
        grid[g - 1 - gy][gx]++;
      }
      const maxCell = Math.max(1, ...grid.flat());
      const cw = plotW / g;
      const ch = plotH / g;

      return (
        <g>
          {grid.map((row, r) =>
            row.map((count, c) => (
              <rect
                key={`${r}-${c}`}
                x={PAD.left + c * cw}
                y={PAD.top + r * ch}
                width={cw - 1.5}
                height={ch - 1.5}
                rx={3}
                fill={`rgba(6, 182, 212, ${count === 0 ? 0.06 : 0.2 + (count / maxCell) * 0.8})`}
                onMouseEnter={() => setTooltip({ x: PAD.left + c * cw + cw / 2, y: PAD.top + r * ch, text: `Density bin: ${count} samples` })}
                onMouseLeave={() => setTooltip(null)}
              />
            ))
          )}
          <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#98A4B0">{xCol}</text>
          <text x={16} y={H / 2} textAnchor="middle" fontSize="12" fill="#98A4B0" transform={`rotate(-90 16 ${H / 2})`}>{yCol}</text>
        </g>
      );
    }

    // Pair Plot (up to 3x3 numeric grid)
    const pCols = numericCols.slice(0, 3);
    if (pCols.length < 2) {
      return <text x={W / 2} y={H / 2} textAnchor="middle" fill="#98A4B0" fontSize="13">Need at least 2 numeric columns for Pair Plot.</text>;
    }
    const cellW = plotW / pCols.length;
    const cellH = plotH / pCols.length;

    return (
      <g>
        {pCols.map((rowCol, r) =>
          pCols.map((colCol, c) => {
            const ox = PAD.left + c * cellW + 6;
            const oy = PAD.top + r * cellH + 6;
            const cw = cellW - 12;
            const ch = cellH - 12;

            if (r === c) {
              return (
                <g key={`${r}-${c}`}>
                  <rect x={ox} y={oy} width={cw} height={ch} rx={4} fill="rgba(99,102,241,0.08)" stroke="rgba(148,163,184,0.2)" />
                  <text x={ox + cw / 2} y={oy + ch / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#EDF1F5">
                    {rowCol}
                  </text>
                </g>
              );
            }
            const pts = filteredRows.slice(0, 150).filter((rw) => typeof rw[colCol] === "number" && typeof rw[rowCol] === "number");
            const xs = pts.map((p) => p[colCol] as number);
            const ys = pts.map((p) => p[rowCol] as number);
            const minX = Math.min(...xs), maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
            const minY = Math.min(...ys), maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);

            return (
              <g key={`${r}-${c}`}>
                <rect x={ox} y={oy} width={cw} height={ch} rx={4} fill="transparent" stroke="rgba(148,163,184,0.2)" />
                {pts.map((p, idx) => (
                  <circle
                    key={idx}
                    cx={ox + 6 + (((p[colCol] as number) - minX) / (maxX - minX)) * (cw - 12)}
                    cy={oy + ch - 6 - (((p[rowCol] as number) - minY) / (maxY - minY)) * (ch - 12)}
                    r={2.3}
                    fill={getColorForRow(p)}
                    fillOpacity={0.8}
                  />
                ))}
              </g>
            );
          })
        )}
      </g>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.visualization}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Interactive charts with pan, zoom, filtering, recommendations, and SVG export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} className="p-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49]" title="Zoom In">
            <ZoomIn className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.6, z - 0.25))} className="p-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49]" title="Zoom Out">
            <ZoomOut className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="p-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49]" title="Reset View">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleExportSvg} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium">
            <Download className="w-3.5 h-3.5" />
            Export SVG
          </button>
        </div>
      </div>

      {/* Automatic Recommendations */}
      {recommendations.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-[#EDF1F5] me-2">
            <Sparkles className="w-3.5 h-3.5 text-[#06B6D4]" />
            Recommended Views:
          </span>
          {recommendations.map((rec, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setChartType(rec.type);
                setXCol(rec.x);
                setYCol(rec.y);
                setColorCol(rec.color || "__none__");
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]/80 hover:border-[#14728F] text-xs text-slate-700 dark:text-[#EDF1F5]"
            >
              {rec.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Controls */}
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Chart Type</label>
            <select
              value={chartType}
              onChange={(e) => setChartType(e.target.value as ChartType)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
            >
              <option value="scatter">Scatter Plot</option>
              <option value="line">Line Chart</option>
              <option value="bar">Bar Chart</option>
              <option value="histogram">Histogram</option>
              <option value="distribution">Distribution Plot (KDE)</option>
              <option value="boxplot">Box Plot</option>
              <option value="heatmap">2D Density Heatmap</option>
              <option value="correlation">Correlation Matrix</option>
              <option value="pairplot">Pair Plot Matrix</option>
            </select>
          </div>

          {chartType !== "correlation" && chartType !== "boxplot" && chartType !== "pairplot" && (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">X Axis</label>
              <select
                value={xCol}
                onChange={(e) => setXCol(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                {allCols.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          )}

          {(chartType === "scatter" || chartType === "line" || chartType === "bar" || chartType === "heatmap") && (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Y Axis</label>
              <select
                value={yCol}
                onChange={(e) => setYCol(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                {allCols.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          )}

          {(chartType === "scatter" || chartType === "pairplot") && (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Color Grouping</label>
              <select
                value={colorCol}
                onChange={(e) => setColorCol(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="__none__">None</option>
                {allCols.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Row Filter Column</label>
            <select
              value={filterCol}
              onChange={(e) => {
                setFilterCol(e.target.value);
                setFilterVal("__all__");
              }}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
            >
              <option value="__none__">No Filter</option>
              {allCols.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {filterCol !== "__none__" && (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Filter Value</label>
              <select
                value={filterVal}
                onChange={(e) => setFilterVal(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="__all__">All Values</option>
                {filterValues.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-[#2E3640] space-y-2">
            <input
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder="Visualization title..."
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
            />
            <button
              type="button"
              onClick={handleSave}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save Visualization
            </button>
          </div>
        </div>

        {/* Interactive Chart Canvas */}
        <div className="lg:col-span-3 space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] relative overflow-hidden">
            <div className="text-xs text-slate-500 dark:text-[#98A4B0] mb-2 flex items-center justify-between">
              <span>Drag canvas to pan · Zoom {Math.round(zoom * 100)}% · {filteredRows.length} rows plotted</span>
              {colorCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  {colorCategories.map((cat, idx) => (
                    <span key={cat} className="inline-flex items-center gap-1.5 text-[11px]">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }} />
                      {cat}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-[430px] cursor-grab active:cursor-grabbing select-none"
              onMouseDown={(e) => setDragging({ x: e.clientX - pan.x, y: e.clientY - pan.y })}
              onMouseMove={(e) => {
                if (dragging) setPan({ x: e.clientX - dragging.x, y: e.clientY - dragging.y });
              }}
              onMouseUp={() => setDragging(null)}
              onMouseLeave={() => setDragging(null)}
            >
              <g transform={`translate(${pan.x} ${pan.y}) translate(${W / 2} ${H / 2}) scale(${zoom}) translate(${-W / 2} ${-H / 2})`}>
                {renderChartContent()}
              </g>
              {tooltip && (
                <g transform={`translate(${Math.min(W - 190, Math.max(10, tooltip.x + 10))}, ${Math.max(12, tooltip.y - 28)})`}>
                  <rect width="180" height="24" rx="5" fill="#14171A" stroke="#0E5A72" strokeWidth="1" />
                  <text x="8" y="16" fontSize="11" fill="#EDF1F5">{tooltip.text.slice(0, 30)}</text>
                </g>
              )}
            </svg>
          </div>

          {savedCharts.length > 0 && (
            <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
              <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5] mb-2">Saved Visualizations</div>
              <div className="flex flex-wrap gap-2">
                {savedCharts.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      try {
                        const cfg = JSON.parse(sc.config_json) as Record<string, string>;
                        if (cfg.chartType) setChartType(cfg.chartType as ChartType);
                        if (cfg.xCol) setXCol(cfg.xCol);
                        if (cfg.yCol) setYCol(cfg.yCol);
                        if (cfg.colorCol) setColorCol(cfg.colorCol);
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-800 dark:text-[#EDF1F5]"
                  >
                    {sc.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
