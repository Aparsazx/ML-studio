import type { ColumnProfile, ColumnType, DataRow, DataValue, DatasetProfile } from "../types.ts";

function inferColumnType(values: DataValue[]): ColumnType {
  const nonNull = values.filter((v) => v !== null && v !== undefined && v !== "");
  if (nonNull.length === 0) return "categorical";

  let numCount = 0;
  let boolCount = 0;
  for (const v of nonNull) {
    if (typeof v === "boolean") boolCount++;
    else if (typeof v === "number" && Number.isFinite(v)) numCount++;
  }

  if (boolCount === nonNull.length) return "boolean";
  if (numCount / nonNull.length >= 0.85) return "numeric";
  return "categorical";
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  return denom === 0 ? 0 : num / denom;
}

export function profileDataset(columns: string[], rows: DataRow[], memoryBytes?: number): DatasetProfile {
  const rowCount = rows.length;
  const colCount = columns.length;

  // Duplicate row detection via canonical row serialization
  const seenRows = new Set<string>();
  let duplicateRows = 0;
  for (const r of rows) {
    const key = columns.map((c) => String(r[c] ?? "__NULL__")).join("\u0001");
    if (seenRows.has(key)) duplicateRows++;
    else seenRows.add(key);
  }

  let totalMissing = 0;
  const numericColumns: string[] = [];
  const categoricalColumns: string[] = [];
  const colProfiles: ColumnProfile[] = [];

  for (const col of columns) {
    const values = rows.map((r) => r[col] ?? null);
    const missingCount = values.filter((v) => v === null || v === undefined || v === "").length;
    totalMissing += missingCount;

    const nonNull = values.filter((v) => v !== null && v !== undefined && v !== "");
    const uniqueSet = new Set(nonNull.map((v) => String(v)));
    const inferredType = inferColumnType(values);

    const base: ColumnProfile = {
      name: col,
      inferredType,
      missingCount,
      missingPct: rowCount > 0 ? (missingCount / rowCount) * 100 : 0,
      uniqueCount: uniqueSet.size,
      sampleValues: nonNull.slice(0, 5),
    };

    if (inferredType === "numeric") {
      numericColumns.push(col);
      const nums = nonNull
        .map((v) => (typeof v === "number" ? v : Number(v)))
        .filter((n) => Number.isFinite(n));

      if (nums.length > 0) {
        const sorted = [...nums].sort((a, b) => a - b);
        const sum = nums.reduce((acc, v) => acc + v, 0);
        const mean = sum / nums.length;
        const median = percentile(sorted, 0.5);
        const q1 = percentile(sorted, 0.25);
        const q3 = percentile(sorted, 0.75);
        const iqr = q3 - q1;
        const lowerFence = q1 - 1.5 * iqr;
        const upperFence = q3 + 1.5 * iqr;
        const outlierCount = nums.filter((v) => v < lowerFence || v > upperFence).length;
        const variance = nums.reduce((acc, v) => acc + (v - mean) ** 2, 0) / nums.length;

        base.mean = mean;
        base.median = median;
        base.std = Math.sqrt(variance);
        base.min = sorted[0];
        base.max = sorted[sorted.length - 1];
        base.q1 = q1;
        base.q3 = q3;
        base.outlierCount = outlierCount;
      }
    } else {
      categoricalColumns.push(col);
      const freq = new Map<string, number>();
      for (const v of nonNull) {
        const k = String(v);
        freq.set(k, (freq.get(k) ?? 0) + 1);
      }
      const sortedCats = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({ value, count }));

      base.topCategories = sortedCats;
      base.mode = sortedCats[0]?.value ?? null;
    }

    colProfiles.push(base);
  }

  // Correlation matrix for numeric columns (limit to first 14 for display readability)
  const corrCols = numericColumns.slice(0, 14);
  const corrValues: number[][] = corrCols.map(() => new Array(corrCols.length).fill(0));
  for (let i = 0; i < corrCols.length; i++) {
    corrValues[i][i] = 1;
    for (let j = i + 1; j < corrCols.length; j++) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of rows) {
        const a = r[corrCols[i]];
        const b = r[corrCols[j]];
        if (typeof a === "number" && typeof b === "number" && Number.isFinite(a) && Number.isFinite(b)) {
          xs.push(a);
          ys.push(b);
        }
      }
      const corr = pearsonCorrelation(xs, ys);
      corrValues[i][j] = corr;
      corrValues[j][i] = corr;
    }
  }

  const estimatedBytes = memoryBytes ?? JSON.stringify(rows).length;

  return {
    rowCount,
    colCount,
    memoryBytes: estimatedBytes,
    duplicateRows,
    totalMissing,
    numericColumns,
    categoricalColumns,
    columns: colProfiles,
    correlationMatrix: {
      columns: corrCols,
      values: corrValues,
    },
  };
}
