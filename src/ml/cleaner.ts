import type { ColumnType, DataRow, DataValue, TransformationStep } from "../types.ts";
import { profileDataset } from "./profiler.ts";

export interface CleaningPreviewResult {
  columns: string[];
  rows: DataRow[];
  summary: string;
  rowsBefore: number;
  rowsAfter: number;
  colsBefore: number;
  colsAfter: number;
  affectedCells: number;
  step: TransformationStep;
}

function cloneRows(rows: DataRow[]): DataRow[] {
  return rows.map((r) => ({ ...r }));
}

export type MissingStrategy = "mean" | "median" | "mode" | "constant" | "drop_rows" | "drop_columns";
export type EncodingStrategy = "label" | "onehot" | "ordinal";
export type ScalingStrategy = "standard" | "minmax" | "robust";
export type OutlierStrategy = "iqr" | "zscore";

export function applyImputeMissing(
  columns: string[],
  rows: DataRow[],
  targetColumns: string[],
  strategy: MissingStrategy,
  constantValue: string = "0"
): CleaningPreviewResult {
  const colsToProcess = targetColumns.length > 0 ? targetColumns : columns;
  const profile = profileDataset(columns, rows);
  let nextCols = [...columns];
  let nextRows = cloneRows(rows);
  let affected = 0;

  if (strategy === "drop_rows") {
    nextRows = nextRows.filter((r) => {
      const hasMissing = colsToProcess.some((c) => r[c] === null || r[c] === undefined || r[c] === "");
      if (hasMissing) affected++;
      return !hasMissing;
    });
  } else if (strategy === "drop_columns") {
    const dropSet = new Set(
      colsToProcess.filter((c) => {
        const cp = profile.columns.find((p) => p.name === c);
        return cp && cp.missingCount > 0;
      })
    );
    affected = dropSet.size * rows.length;
    nextCols = nextCols.filter((c) => !dropSet.has(c));
    nextRows = nextRows.map((r) => {
      const out: DataRow = {};
      for (const c of nextCols) out[c] = r[c] ?? null;
      return out;
    });
  } else {
    for (const col of colsToProcess) {
      const cp = profile.columns.find((p) => p.name === col);
      if (!cp || cp.missingCount === 0) continue;

      let fillVal: DataValue = null;
      if (strategy === "mean" && cp.inferredType === "numeric") {
        fillVal = Number((cp.mean ?? 0).toFixed(4));
      } else if (strategy === "median" && cp.inferredType === "numeric") {
        fillVal = Number((cp.median ?? 0).toFixed(4));
      } else if (strategy === "mode") {
        fillVal = cp.mode ?? cp.sampleValues[0] ?? "Unknown";
      } else if (strategy === "constant") {
        const num = Number(constantValue);
        fillVal = cp.inferredType === "numeric" && !Number.isNaN(num) && constantValue.trim() !== "" ? num : constantValue;
      } else {
        // Fallback mode for categorical when mean/median chosen
        fillVal = cp.mode ?? cp.sampleValues[0] ?? "Unknown";
      }

      for (const r of nextRows) {
        if (r[col] === null || r[col] === undefined || r[col] === "") {
          r[col] = fillVal;
          affected++;
        }
      }
    }
  }

  const desc = `Missing values (${strategy}) on ${colsToProcess.length === columns.length ? "all columns" : colsToProcess.join(", ")}`;
  return {
    columns: nextCols,
    rows: nextRows,
    summary: `${desc}: ${affected} cells/rows affected`,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: nextCols.length,
    affectedCells: affected,
    step: {
      id: `step_${Date.now()}`,
      operation: "impute_missing",
      description: desc,
      params: { columns: colsToProcess, strategy, constantValue },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: nextCols.length,
    },
  };
}

export function applyRemoveDuplicates(columns: string[], rows: DataRow[]): CleaningPreviewResult {
  const seen = new Set<string>();
  const nextRows: DataRow[] = [];
  for (const r of rows) {
    const key = columns.map((c) => String(r[c] ?? "__NULL__")).join("\u0001");
    if (!seen.has(key)) {
      seen.add(key);
      nextRows.push({ ...r });
    }
  }
  const removed = rows.length - nextRows.length;
  return {
    columns: [...columns],
    rows: nextRows,
    summary: `Removed ${removed} duplicate rows`,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: columns.length,
    affectedCells: removed,
    step: {
      id: `step_${Date.now()}`,
      operation: "remove_duplicates",
      description: `Removed ${removed} duplicate rows`,
      params: {},
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: columns.length,
    },
  };
}

export function applyRemoveOutliers(
  columns: string[],
  rows: DataRow[],
  targetColumns: string[],
  strategy: OutlierStrategy = "iqr"
): CleaningPreviewResult {
  const profile = profileDataset(columns, rows);
  const colsToCheck = (targetColumns.length > 0 ? targetColumns : profile.numericColumns).filter((c) =>
    profile.numericColumns.includes(c)
  );

  const bounds = new Map<string, [number, number]>();
  for (const col of colsToCheck) {
    const cp = profile.columns.find((p) => p.name === col);
    if (!cp) continue;
    if (strategy === "iqr" && cp.q1 !== undefined && cp.q3 !== undefined) {
      const iqr = cp.q3 - cp.q1;
      bounds.set(col, [cp.q1 - 1.5 * iqr, cp.q3 + 1.5 * iqr]);
    } else if (strategy === "zscore" && cp.mean !== undefined && cp.std !== undefined && cp.std > 0) {
      bounds.set(col, [cp.mean - 3 * cp.std, cp.mean + 3 * cp.std]);
    }
  }

  const nextRows = rows.filter((r) => {
    for (const [col, [lo, hi]] of bounds.entries()) {
      const v = r[col];
      if (typeof v === "number" && (v < lo || v > hi)) {
        return false;
      }
    }
    return true;
  }).map((r) => ({ ...r }));

  const removed = rows.length - nextRows.length;
  const desc = `Removed ${removed} outlier rows (${strategy.toUpperCase()}) on ${colsToCheck.join(", ") || "numeric columns"}`;
  return {
    columns: [...columns],
    rows: nextRows,
    summary: desc,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: columns.length,
    affectedCells: removed,
    step: {
      id: `step_${Date.now()}`,
      operation: "remove_outliers",
      description: desc,
      params: { columns: colsToCheck, strategy },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: columns.length,
    },
  };
}

export function applyEncodeCategorical(
  columns: string[],
  rows: DataRow[],
  targetColumns: string[],
  strategy: EncodingStrategy
): CleaningPreviewResult {
  const profile = profileDataset(columns, rows);
  const colsToEncode = (targetColumns.length > 0 ? targetColumns : profile.categoricalColumns).filter((c) =>
    columns.includes(c)
  );

  let nextCols = [...columns];
  let nextRows = cloneRows(rows);
  let affected = 0;

  for (const col of colsToEncode) {
    const uniqueVals = Array.from(
      new Set(nextRows.map((r) => r[col]).filter((v) => v !== null && v !== undefined && v !== "").map(String))
    ).sort();

    if (strategy === "label" || strategy === "ordinal") {
      const mapping = new Map(uniqueVals.map((v, idx) => [v, idx]));
      for (const r of nextRows) {
        const val = r[col];
        if (val !== null && val !== undefined && val !== "") {
          r[col] = mapping.get(String(val)) ?? 0;
          affected++;
        }
      }
    } else if (strategy === "onehot") {
      const limitedVals = uniqueVals.slice(0, 15);
      const colIndex = nextCols.indexOf(col);
      const newColNames = limitedVals.map((v) => `${col}_${v.replace(/[^a-zA-Z0-9_]/g, "_")}`);
      nextCols.splice(colIndex, 1, ...newColNames);

      nextRows = nextRows.map((r) => {
        const val = String(r[col] ?? "");
        const copy = { ...r };
        delete copy[col];
        for (let i = 0; i < limitedVals.length; i++) {
          copy[newColNames[i]] = val === limitedVals[i] ? 1 : 0;
        }
        affected++;
        return copy;
      });
    }
  }

  const desc = `Encoded (${strategy}) columns: ${colsToEncode.join(", ")}`;
  return {
    columns: nextCols,
    rows: nextRows,
    summary: desc,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: nextCols.length,
    affectedCells: affected,
    step: {
      id: `step_${Date.now()}`,
      operation: "encode_categorical",
      description: desc,
      params: { columns: colsToEncode, strategy },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: nextCols.length,
    },
  };
}

export function applyScaleNumeric(
  columns: string[],
  rows: DataRow[],
  targetColumns: string[],
  strategy: ScalingStrategy
): CleaningPreviewResult {
  const profile = profileDataset(columns, rows);
  const colsToScale = (targetColumns.length > 0 ? targetColumns : profile.numericColumns).filter((c) =>
    profile.numericColumns.includes(c)
  );
  const nextRows = cloneRows(rows);
  let affected = 0;

  for (const col of colsToScale) {
    const cp = profile.columns.find((p) => p.name === col);
    if (!cp) continue;

    for (const r of nextRows) {
      const v = r[col];
      if (typeof v !== "number" || !Number.isFinite(v)) continue;

      if (strategy === "standard") {
        const std = cp.std && cp.std > 0 ? cp.std : 1;
        r[col] = Number(((v - (cp.mean ?? 0)) / std).toFixed(5));
      } else if (strategy === "minmax") {
        const range = (cp.max ?? 1) - (cp.min ?? 0);
        r[col] = Number((range > 0 ? (v - (cp.min ?? 0)) / range : 0).toFixed(5));
      } else if (strategy === "robust") {
        const iqr = (cp.q3 ?? 1) - (cp.q1 ?? 0);
        r[col] = Number((iqr > 0 ? (v - (cp.median ?? 0)) / iqr : 0).toFixed(5));
      }
      affected++;
    }
  }

  const desc = `Scaled (${strategy}) columns: ${colsToScale.join(", ")}`;
  return {
    columns: [...columns],
    rows: nextRows,
    summary: desc,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: columns.length,
    affectedCells: affected,
    step: {
      id: `step_${Date.now()}`,
      operation: "scale_numeric",
      description: desc,
      params: { columns: colsToScale, strategy },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: columns.length,
    },
  };
}

export function applyColumnRename(columns: string[], rows: DataRow[], oldName: string, newName: string): CleaningPreviewResult {
  const trimmed = newName.trim();
  if (!trimmed || columns.includes(trimmed)) {
    throw new Error("New column name is empty or already exists.");
  }
  const nextCols = columns.map((c) => (c === oldName ? trimmed : c));
  const nextRows = rows.map((r) => {
    const out: DataRow = {};
    for (const c of columns) {
      out[c === oldName ? trimmed : c] = r[c];
    }
    return out;
  });
  return {
    columns: nextCols,
    rows: nextRows,
    summary: `Renamed column "${oldName}" to "${trimmed}"`,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: nextCols.length,
    affectedCells: rows.length,
    step: {
      id: `step_${Date.now()}`,
      operation: "rename_column",
      description: `Renamed "${oldName}" → "${trimmed}"`,
      params: { oldName, newName: trimmed },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: nextCols.length,
    },
  };
}

export function applyColumnDelete(columns: string[], rows: DataRow[], colName: string): CleaningPreviewResult {
  if (columns.length <= 1) throw new Error("Cannot delete the only remaining column.");
  const nextCols = columns.filter((c) => c !== colName);
  const nextRows = rows.map((r) => {
    const out: DataRow = {};
    for (const c of nextCols) out[c] = r[c];
    return out;
  });
  return {
    columns: nextCols,
    rows: nextRows,
    summary: `Deleted column "${colName}"`,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: nextCols.length,
    affectedCells: rows.length,
    step: {
      id: `step_${Date.now()}`,
      operation: "delete_column",
      description: `Deleted column "${colName}"`,
      params: { column: colName },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: nextCols.length,
    },
  };
}

export function applyColumnTypeConversion(
  columns: string[],
  rows: DataRow[],
  colName: string,
  targetType: ColumnType
): CleaningPreviewResult {
  const nextRows = cloneRows(rows);
  let affected = 0;
  for (const r of nextRows) {
    const v = r[colName];
    if (v === null || v === undefined) continue;
    if (targetType === "numeric") {
      const n = Number(v);
      r[colName] = Number.isFinite(n) ? n : null;
    } else if (targetType === "boolean") {
      const s = String(v).toLowerCase();
      r[colName] = s === "true" || s === "1" || s === "yes";
    } else {
      r[colName] = String(v);
    }
    affected++;
  }
  return {
    columns: [...columns],
    rows: nextRows,
    summary: `Converted "${colName}" to ${targetType}`,
    rowsBefore: rows.length,
    rowsAfter: nextRows.length,
    colsBefore: columns.length,
    colsAfter: columns.length,
    affectedCells: affected,
    step: {
      id: `step_${Date.now()}`,
      operation: "convert_type",
      description: `Converted "${colName}" to ${targetType}`,
      params: { column: colName, targetType },
      timestamp: new Date().toISOString(),
      rowsBefore: rows.length,
      rowsAfter: nextRows.length,
      colsBefore: columns.length,
      colsAfter: columns.length,
    },
  };
}
