import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { DataRow, DataValue } from "../types.ts";

export interface ParsedDatasetResult {
  name: string;
  filename: string;
  format: string;
  columns: string[];
  rows: DataRow[];
  memoryBytes: number;
}

function normalizeCell(val: unknown): DataValue {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;

  const str = String(val).trim();
  if (str === "" || str.toLowerCase() === "null" || str.toLowerCase() === "na" || str.toLowerCase() === "nan" || str === "N/A") {
    return null;
  }
  if (str.toLowerCase() === "true") return true;
  if (str.toLowerCase() === "false") return false;

  // Preserve strings with leading zeros like zip codes ("02138")
  if (/^0\d+$/.test(str)) return str;

  const num = Number(str);
  if (!Number.isNaN(num) && Number.isFinite(num) && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(str)) {
    return num;
  }
  return str;
}

function normalizeRows(rawRows: Record<string, unknown>[]): { columns: string[]; rows: DataRow[] } {
  const colSet = new Set<string>();
  for (const r of rawRows) {
    if (r && typeof r === "object") {
      for (const k of Object.keys(r)) {
        const cleanKey = String(k).trim();
        if (cleanKey) colSet.add(cleanKey);
      }
    }
  }
  const columns = Array.from(colSet);
  const rows: DataRow[] = [];

  for (const r of rawRows) {
    if (!r || typeof r !== "object") continue;
    const row: DataRow = {};
    let hasAnyValue = false;
    for (const col of columns) {
      const val = normalizeCell(r[col]);
      row[col] = val;
      if (val !== null) hasAnyValue = true;
    }
    if (hasAnyValue) rows.push(row);
  }

  return { columns, rows };
}

export function parseCsvOrTxt(content: string, filename: string): ParsedDatasetResult {
  const ext = filename.split(".").pop()?.toLowerCase() || "csv";
  const parsed = Papa.parse<Record<string, unknown>>(content, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(`Failed to parse ${filename}: ${parsed.errors[0].message}`);
  }

  const { columns, rows } = normalizeRows(parsed.data);
  if (columns.length === 0 || rows.length === 0) {
    throw new Error("The imported file contains no valid tabular rows or headers.");
  }

  return {
    name: filename.replace(/\.[^.]+$/, ""),
    filename,
    format: ext,
    columns,
    rows,
    memoryBytes: content.length * 2,
  };
}

export function parseJsonDataset(content: string, filename: string): ParsedDatasetResult {
  const parsed = JSON.parse(content) as unknown;
  let rawRows: Record<string, unknown>[] = [];

  if (Array.isArray(parsed)) {
    rawRows = parsed.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  } else if (parsed && typeof parsed === "object") {
    // Support columnar JSON { colA: [...], colB: [...] }
    const obj = parsed as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length > 0 && Array.isArray(obj[keys[0]])) {
      const len = (obj[keys[0]] as unknown[]).length;
      for (let i = 0; i < len; i++) {
        const row: Record<string, unknown> = {};
        for (const k of keys) {
          const arr = obj[k];
          row[k] = Array.isArray(arr) ? arr[i] : null;
        }
        rawRows.push(row);
      }
    } else if (Array.isArray(obj.data)) {
      rawRows = obj.data as Record<string, unknown>[];
    }
  }

  const { columns, rows } = normalizeRows(rawRows);
  if (columns.length === 0 || rows.length === 0) {
    throw new Error("JSON file must be an array of objects or a columnar object with arrays.");
  }

  return {
    name: filename.replace(/\.[^.]+$/, ""),
    filename,
    format: "json",
    columns,
    rows,
    memoryBytes: content.length * 2,
  };
}

export async function parseDatasetFile(file: File): Promise<ParsedDatasetResult> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("Dataset file exceeds the 20 MB browser limit.");
  }

  if (ext === "csv" || ext === "txt" || ext === "tsv") {
    const text = await file.text();
    return parseCsvOrTxt(text, file.name);
  }

  if (ext === "json") {
    const text = await file.text();
    return parseJsonDataset(text, file.name);
  }

  if (ext === "xlsx" || ext === "xls") {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error("Workbook does not contain any sheets.");
    }
    const sheet = workbook.Sheets[firstSheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
    const { columns, rows } = normalizeRows(jsonRows);
    if (columns.length === 0 || rows.length === 0) {
      throw new Error("Excel sheet is empty or missing headers.");
    }
    return {
      name: file.name.replace(/\.[^.]+$/, ""),
      filename: file.name,
      format: ext,
      columns,
      rows,
      memoryBytes: file.size,
    };
  }

  throw new Error(`Unsupported file format ".${ext}". Supported formats: CSV, XLSX, XLS, JSON, TXT.`);
}

export function exportRowsToCsv(columns: string[], rows: DataRow[]): string {
  return Papa.unparse({
    fields: columns,
    data: rows.map((r) => columns.map((c) => r[c] ?? "")),
  });
}
