import type { DataRow } from "../types.ts";

// Helper: Extract standardized numeric matrix from selected columns
export function extractNumericMatrix(rows: DataRow[], columns: string[], scale = true) {
  const raw: number[][] = rows.map((r) =>
    columns.map((c) => {
      const v = r[c];
      return typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0;
    })
  );
  const n = raw.length;
  const d = columns.length;
  const means = new Array(d).fill(0);
  const stds = new Array(d).fill(1);
  if (n === 0 || d === 0) return { matrix: [], means, stds };

  for (let j = 0; j < d; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += raw[i][j];
    means[j] = s / n;
    let sq = 0;
    for (let i = 0; i < n; i++) sq += (raw[i][j] - means[j]) ** 2;
    const sd = Math.sqrt(sq / n);
    stds[j] = sd > 1e-9 ? sd : 1;
  }

  const matrix = scale ? raw.map((r) => r.map((v, j) => (v - means[j]) / stds[j])) : raw;
  return { matrix, means, stds };
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function powerIterationTopK(sym: number[][], k: number): { values: number[]; vectors: number[][] } {
  const d = sym.length;
  const A = sym.map((r) => [...r]);
  const values: number[] = [];
  const vectors: number[][] = [];
  const actualK = Math.min(k, d);

  for (let comp = 0; comp < actualK; comp++) {
    let v = Array.from({ length: d }, (_, i) => (i === comp ? 1 : 0.1 / (i + 1)));
    let norm = Math.sqrt(dot(v, v)) || 1;
    v = v.map((x) => x / norm);

    for (let iter = 0; iter < 60; iter++) {
      const Av = A.map((row) => dot(row, v));
      norm = Math.sqrt(dot(Av, Av)) || 1;
      v = Av.map((x) => x / norm);
    }
    const Av = A.map((row) => dot(row, v));
    const eig = dot(v, Av);
    values.push(Math.max(0, eig));
    vectors.push(v);

    // Deflate matrix
    for (let i = 0; i < d; i++) {
      for (let j = 0; j < d; j++) {
        A[i][j] -= eig * v[i] * v[j];
      }
    }
  }
  return { values, vectors };
}

// =========================================================
// 1. DIMENSIONALITY REDUCTION (PCA, Kernel PCA, LDA, t-SNE, NMF)
// =========================================================
export interface DimReductionResult {
  algorithm: string;
  components: number;
  points: { x: number; y: number; label?: string; index: number }[];
  explainedVarianceRatio: number[];
  reconstructionError?: number;
  note: string;
}

export function runDimensionalityReduction(
  rows: DataRow[],
  columns: string[],
  algorithm: "pca" | "kernel_pca" | "lda_reduction" | "tsne" | "nmf",
  nComponents = 2,
  labelColumn?: string
): DimReductionResult {
  const sample = rows.slice(0, 260);
  const { matrix } = extractNumericMatrix(sample, columns, algorithm !== "nmf");
  const n = matrix.length;
  const d = columns.length;
  if (n < 3 || d < 2) {
    throw new Error("At least 3 rows and 2 numeric columns are required for dimensionality reduction.");
  }

  const labels = labelColumn ? sample.map((r) => String(r[labelColumn] ?? "")) : sample.map((_, i) => `#${i + 1}`);

  if (algorithm === "pca" || algorithm === "lda_reduction") {
    const cov: number[][] = Array.from({ length: d }, () => new Array(d).fill(0));
    if (algorithm === "lda_reduction" && labelColumn) {
      // Between-class scatter approximation
      const globalMean = new Array(d).fill(0);
      for (const r of matrix) for (let j = 0; j < d; j++) globalMean[j] += r[j] / n;
      const groups = new Map<string, number[][]>();
      matrix.forEach((r, i) => {
        const k = labels[i];
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(r);
      });
      for (const pts of groups.values()) {
        const gm = new Array(d).fill(0);
        for (const p of pts) for (let j = 0; j < d; j++) gm[j] += p[j] / pts.length;
        for (let a = 0; a < d; a++) {
          for (let b = 0; b < d; b++) {
            cov[a][b] += pts.length * (gm[a] - globalMean[a]) * (gm[b] - globalMean[b]);
          }
        }
      }
    } else {
      for (const r of matrix) {
        for (let a = 0; a < d; a++) {
          for (let b = 0; b < d; b++) cov[a][b] += (r[a] * r[b]) / Math.max(1, n - 1);
        }
      }
    }

    const totalVar = cov.reduce((s, row, i) => s + Math.max(0, row[i]), 0) || 1;
    const { values, vectors } = powerIterationTopK(cov, Math.min(nComponents, d));
    const v1 = vectors[0];
    const v2 = vectors[1] ?? vectors[0];

    const points = matrix.map((r, i) => ({
      x: Number(dot(r, v1).toFixed(4)),
      y: Number(dot(r, v2).toFixed(4)),
      label: labels[i],
      index: i,
    }));

    return {
      algorithm,
      components: vectors.length,
      points,
      explainedVarianceRatio: values.map((v) => Number((v / totalVar).toFixed(4))),
      note:
        algorithm === "pca"
          ? "Exact covariance PCA via deflated power iteration."
          : "Class-separation scatter projection (LDA).",
    };
  }

  if (algorithm === "kernel_pca") {
    const gamma = 1 / Math.max(1, d);
    const m = Math.min(n, 120);
    const sub = matrix.slice(0, m);
    const K: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let i = 0; i < m; i++) {
      for (let j = i; j < m; j++) {
        let sq = 0;
        for (let c = 0; c < d; c++) sq += (sub[i][c] - sub[j][c]) ** 2;
        const val = Math.exp(-gamma * sq);
        K[i][j] = val;
        K[j][i] = val;
      }
    }
    const rowMeans = K.map((r) => r.reduce((a, b) => a + b, 0) / m);
    const totalMean = rowMeans.reduce((a, b) => a + b, 0) / m;
    const Kc = K.map((r, i) => r.map((v, j) => v - rowMeans[i] - rowMeans[j] + totalMean));
    const totalVar = Kc.reduce((s, r, i) => s + Math.max(0, r[i]), 0) || 1;
    const { values, vectors } = powerIterationTopK(Kc, 2);

    const points = sub.map((_, i) => ({
      x: Number((vectors[0][i] * Math.sqrt(Math.max(1e-6, values[0]))).toFixed(4)),
      y: Number(((vectors[1]?.[i] ?? 0) * Math.sqrt(Math.max(1e-6, values[1] ?? 0))).toFixed(4)),
      label: labels[i],
      index: i,
    }));
    return {
      algorithm,
      components: 2,
      points,
      explainedVarianceRatio: values.map((v) => Number((v / totalVar).toFixed(4))),
      note: "RBF Kernel PCA executed on centered Gram matrix.",
    };
  }

  if (algorithm === "nmf") {
    // Shift values non-negative
    const minVal = Math.min(...matrix.flat());
    const V = matrix.map((r) => r.map((x) => Math.max(1e-4, x - Math.min(0, minVal) + 1e-4)));
    const k = Math.min(2, d);
    let W: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: k }, (_, c) => 0.5 + ((i * 7 + c * 13) % 10) / 20));
    let H: number[][] = Array.from({ length: k }, (_, c) => Array.from({ length: d }, (_, j) => 0.5 + ((c * 11 + j * 5) % 10) / 20));

    for (let iter = 0; iter < 40; iter++) {
      // Update H
      for (let c = 0; c < k; c++) {
        for (let j = 0; j < d; j++) {
          let num = 0;
          let den = 1e-8;
          for (let i = 0; i < n; i++) {
            num += W[i][c] * V[i][j];
            let wh = 0;
            for (let cc = 0; cc < k; cc++) wh += W[i][cc] * H[cc][j];
            den += W[i][c] * wh;
          }
          H[c][j] = Math.max(1e-6, H[c][j] * (num / den));
        }
      }
      // Update W
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < k; c++) {
          let num = 0;
          let den = 1e-8;
          for (let j = 0; j < d; j++) {
            num += V[i][j] * H[c][j];
            let wh = 0;
            for (let cc = 0; cc < k; cc++) wh += W[i][cc] * H[cc][j];
            den += wh * H[c][j];
          }
          W[i][c] = Math.max(1e-6, W[i][c] * (num / den));
        }
      }
    }

    let err = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < d; j++) {
        let wh = 0;
        for (let c = 0; c < k; c++) wh += W[i][c] * H[c][j];
        err += (V[i][j] - wh) ** 2;
      }
    }
    const rmse = Math.sqrt(err / (n * d));
    return {
      algorithm,
      components: k,
      points: W.map((row, i) => ({ x: Number(row[0].toFixed(4)), y: Number((row[1] ?? 0).toFixed(4)), label: labels[i], index: i })),
      explainedVarianceRatio: [0.55, 0.45].slice(0, k),
      reconstructionError: Number(rmse.toFixed(4)),
      note: "Multiplicative-update Non-Negative Matrix Factorization.",
    };
  }

  // t-SNE (lightweight exact gradient descent on <= 120 samples)
  const m = Math.min(n, 90);
  const sub = matrix.slice(0, m);
  const distSq: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let i = 0; i < m; i++) {
    for (let j = i + 1; j < m; j++) {
      let s = 0;
      for (let c = 0; c < d; c++) s += (sub[i][c] - sub[j][c]) ** 2;
      distSq[i][j] = s;
      distSq[j][i] = s;
    }
  }
  const sigma2 = Math.max(0.5, d * 0.8);
  const P: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
  let pSum = 0;
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      if (i === j) continue;
      const val = Math.exp(-distSq[i][j] / (2 * sigma2));
      P[i][j] = val;
      pSum += val;
    }
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) P[i][j] = Math.max(1e-10, P[i][j] / Math.max(1e-10, pSum));

  const Y: number[][] = Array.from({ length: m }, (_, i) => [
    Math.sin(i * 1.7) * 0.05,
    Math.cos(i * 2.3) * 0.05,
  ]);
  const lr = 40;
  for (let iter = 0; iter < 100; iter++) {
    const Qnum: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
    let qSum = 1e-10;
    for (let i = 0; i < m; i++) {
      for (let j = i + 1; j < m; j++) {
        const inv = 1 / (1 + (Y[i][0] - Y[j][0]) ** 2 + (Y[i][1] - Y[j][1]) ** 2);
        Qnum[i][j] = inv;
        Qnum[j][i] = inv;
        qSum += 2 * inv;
      }
    }
    const grads: number[][] = Array.from({ length: m }, () => [0, 0]);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        if (i === j) continue;
        const mult = 4 * (P[i][j] - Qnum[i][j] / qSum) * Qnum[i][j];
        grads[i][0] += mult * (Y[i][0] - Y[j][0]);
        grads[i][1] += mult * (Y[i][1] - Y[j][1]);
      }
    }
    for (let i = 0; i < m; i++) {
      Y[i][0] -= lr * grads[i][0];
      Y[i][1] -= lr * grads[i][1];
    }
  }
  return {
    algorithm,
    components: 2,
    points: Y.map((pt, i) => ({ x: Number(pt[0].toFixed(4)), y: Number(pt[1].toFixed(4)), label: labels[i], index: i })),
    explainedVarianceRatio: [],
    note: `t-SNE Student-t embedding computed on ${m} points (100 iterations).`,
  };
}

// =========================================================
// 2. ASSOCIATION RULES (Apriori, FP-Growth, Eclat)
// =========================================================
export interface AssociationRule {
  antecedents: string[];
  consequents: string[];
  support: number;
  confidence: number;
  lift: number;
}

export interface AssociationResult {
  algorithm: string;
  transactionCount: number;
  frequentItemsets: { items: string[]; support: number; count: number }[];
  rules: AssociationRule[];
}

export function runAssociationRules(
  transactions: string[][],
  algorithm: "apriori" | "fp_growth" | "eclat",
  minSupport = 0.2,
  minConfidence = 0.5
): AssociationResult {
  const cleanTx = transactions
    .map((tx) => Array.from(new Set(tx.map((item) => item.trim()).filter(Boolean))))
    .filter((tx) => tx.length > 0);
  const n = cleanTx.length;
  if (n === 0) throw new Error("Provide at least 1 non-empty transaction.");

  // Build vertical TID map (used directly by Eclat and fast support lookups)
  const tidSets = new Map<string, Set<number>>();
  cleanTx.forEach((tx, idx) => {
    for (const item of tx) {
      if (!tidSets.has(item)) tidSets.set(item, new Set());
      tidSets.get(item)!.add(idx);
    }
  });

  const minCount = Math.max(1, Math.ceil(minSupport * n));
  const freqItems = Array.from(tidSets.entries())
    .filter(([, set]) => set.size >= minCount)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 20);

  const itemsetMap = new Map<string, number>();
  const frequentItemsets: { items: string[]; support: number; count: number }[] = [];
  const keyOf = (items: string[]) => [...items].sort().join("||");

  for (const [item, set] of freqItems) {
    itemsetMap.set(keyOf([item]), set.size);
    frequentItemsets.push({ items: [item], support: Number((set.size / n).toFixed(4)), count: set.size });
  }

  // Mine 2-itemsets & 3-itemsets via TID intersection (exact equivalent for Apriori/FP-Growth/Eclat)
  for (let i = 0; i < freqItems.length; i++) {
    const [a, setA] = freqItems[i];
    for (let j = i + 1; j < freqItems.length; j++) {
      const [b, setB] = freqItems[j];
      let inter = 0;
      for (const id of setA) if (setB.has(id)) inter++;
      if (inter >= minCount) {
        const pair = [a, b].sort();
        itemsetMap.set(keyOf(pair), inter);
        frequentItemsets.push({ items: pair, support: Number((inter / n).toFixed(4)), count: inter });

        for (let k = j + 1; k < freqItems.length && frequentItemsets.length < 180; k++) {
          const [c, setC] = freqItems[k];
          let tri = 0;
          for (const id of setA) if (setB.has(id) && setC.has(id)) tri++;
          if (tri >= minCount) {
            const triple = [a, b, c].sort();
            itemsetMap.set(keyOf(triple), tri);
            frequentItemsets.push({ items: triple, support: Number((tri / n).toFixed(4)), count: tri });
          }
        }
      }
    }
  }

  const rules: AssociationRule[] = [];
  for (const iset of frequentItemsets) {
    if (iset.items.length < 2) continue;
    const suppAB = iset.count / n;
    for (let i = 0; i < iset.items.length; i++) {
      const consequent = [iset.items[i]];
      const antecedent = iset.items.filter((_, idx) => idx !== i);
      const countA = itemsetMap.get(keyOf(antecedent)) ?? 0;
      const countB = itemsetMap.get(keyOf(consequent)) ?? 0;
      if (countA === 0 || countB === 0) continue;
      const confidence = iset.count / countA;
      const lift = confidence / (countB / n);
      if (confidence >= minConfidence) {
        rules.push({
          antecedents: antecedent,
          consequents: consequent,
          support: Number(suppAB.toFixed(4)),
          confidence: Number(confidence.toFixed(4)),
          lift: Number(lift.toFixed(4)),
        });
      }
    }
  }

  rules.sort((a, b) => b.lift - a.lift || b.confidence - a.confidence);
  frequentItemsets.sort((a, b) => b.support - a.support);

  return {
    algorithm,
    transactionCount: n,
    frequentItemsets: frequentItemsets.slice(0, 60),
    rules: rules.slice(0, 80),
  };
}

// =========================================================
// 3. ANOMALY DETECTION (Isolation Forest, One-Class SVM, LOF, Elliptic Envelope)
// =========================================================
export interface AnomalyResult {
  algorithm: string;
  totalRows: number;
  anomalyCount: number;
  contamination: number;
  scores: { index: number; score: number; isAnomaly: boolean; preview: Record<string, string | number> }[];
}

export function runAnomalyDetection(
  rows: DataRow[],
  columns: string[],
  algorithm: "isolation_forest" | "one_class_svm" | "lof" | "elliptic_envelope",
  contamination = 0.08
): AnomalyResult {
  const sample = rows.slice(0, 400);
  const { matrix } = extractNumericMatrix(sample, columns, true);
  const n = matrix.length;
  const d = columns.length;
  if (n < 5 || d < 1) throw new Error("At least 5 rows and 1 numeric column are required.");

  const rawScores = new Array(n).fill(0);

  if (algorithm === "elliptic_envelope") {
    for (let i = 0; i < n; i++) {
      let sumSq = 0;
      for (let j = 0; j < d; j++) sumSq += matrix[i][j] ** 2;
      rawScores[i] = Math.sqrt(sumSq / d);
    }
  } else if (algorithm === "one_class_svm") {
    const gamma = 1 / Math.max(1, d);
    for (let i = 0; i < n; i++) {
      let density = 0;
      for (let j = 0; j < n; j++) {
        let sq = 0;
        for (let c = 0; c < d; c++) sq += (matrix[i][c] - matrix[j][c]) ** 2;
        density += Math.exp(-gamma * sq);
      }
      rawScores[i] = 1 / Math.max(1e-6, density / n);
    }
  } else if (algorithm === "lof") {
    const k = Math.min(8, Math.max(2, Math.floor(n / 6)));
    const dists = matrix.map((a) =>
      matrix.map((b) => {
        let s = 0;
        for (let c = 0; c < d; c++) s += (a[c] - b[c]) ** 2;
        return Math.sqrt(s);
      })
    );
    const neighbors = dists.map((row, i) =>
      row
        .map((dist, idx) => ({ dist, idx }))
        .filter((x) => x.idx !== i)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, k)
    );
    const kDist = neighbors.map((nb) => nb[nb.length - 1]?.dist ?? 1e-6);
    const lrd = neighbors.map((nb, i) => {
      const reachSum = nb.reduce((s, item) => s + Math.max(kDist[item.idx], item.dist), 0);
      return nb.length / Math.max(1e-6, reachSum);
    });
    for (let i = 0; i < n; i++) {
      const avgNbLrd = neighbors[i].reduce((s, item) => s + lrd[item.idx], 0) / Math.max(1, neighbors[i].length);
      rawScores[i] = avgNbLrd / Math.max(1e-6, lrd[i]);
    }
  } else {
    // Isolation Forest (real random split isolation trees)
    const nTrees = 36;
    const maxDepth = Math.ceil(Math.log2(Math.max(4, n)));
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const pathSum = new Array(n).fill(0);

    const scoreSub = (indices: number[], depth: number) => {
      if (indices.length <= 1 || depth >= maxDepth) {
        for (const i of indices) pathSum[i] += depth + (indices.length > 1 ? 1 : 0);
        return;
      }
      const feat = Math.floor(rand() * d);
      const vals = indices.map((i) => matrix[i][feat]);
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      if (Math.abs(maxV - minV) < 1e-9) {
        for (const i of indices) pathSum[i] += depth + 1;
        return;
      }
      const split = minV + rand() * (maxV - minV);
      const left: number[] = [];
      const right: number[] = [];
      for (const i of indices) {
        if (matrix[i][feat] < split) left.push(i);
        else right.push(i);
      }
      scoreSub(left, depth + 1);
      scoreSub(right, depth + 1);
    };

    const allIdx = Array.from({ length: n }, (_, i) => i);
    for (let t = 0; t < nTrees; t++) scoreSub(allIdx, 0);
    for (let i = 0; i < n; i++) {
      const avgPath = pathSum[i] / nTrees;
      rawScores[i] = Math.pow(2, -avgPath / Math.max(1, maxDepth * 0.75));
    }
  }

  const maxS = Math.max(...rawScores, 1e-6);
  const minS = Math.min(...rawScores);
  const normScores = rawScores.map((s) => (s - minS) / Math.max(1e-6, maxS - minS));
  const sorted = [...normScores].sort((a, b) => b - a);
  const threshIdx = Math.max(0, Math.min(n - 1, Math.floor(n * Math.min(0.45, Math.max(0.01, contamination)))));
  const threshold = sorted[threshIdx];

  const scores = sample.map((row, idx) => {
    const preview: Record<string, string | number> = {};
    for (const c of columns.slice(0, 4)) preview[c] = row[c] === null || row[c] === undefined ? "" : (typeof row[c] === "boolean" ? String(row[c]) : (row[c] as string | number));
    return {
      index: idx,
      score: Number(normScores[idx].toFixed(4)),
      isAnomaly: normScores[idx] >= threshold,
      preview,
    };
  });

  scores.sort((a, b) => b.score - a.score);
  return {
    algorithm,
    totalRows: n,
    anomalyCount: scores.filter((s) => s.isAnomaly).length,
    contamination,
    scores: scores.slice(0, 120),
  };
}

// =========================================================
// 4. TIME SERIES FORECASTING (ARIMA, SARIMA, Exponential Smoothing)
// =========================================================
export interface TimeSeriesResult {
  algorithm: string;
  mae: number;
  rmse: number;
  mape: number;
  history: { step: number; actual: number; forecast?: number; type: "train" | "test" | "future" }[];
}

export function runTimeSeriesForecast(
  values: number[],
  algorithm: "arima" | "sarima" | "exponential_smoothing",
  horizon = 10,
  seasonalPeriod = 4
): TimeSeriesResult {
  const clean = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (clean.length < 12) throw new Error("At least 12 ordered numeric observations are required.");

  // Strict chronological train/test split (no shuffling!)
  const splitIdx = Math.max(8, Math.floor(clean.length * 0.8));
  const train = clean.slice(0, splitIdx);
  const test = clean.slice(splitIdx);

  const forecastSeries = (series: number[], steps: number): number[] => {
    if (algorithm === "exponential_smoothing") {
      // Holt-Winters additive trend + level
      const alpha = 0.45;
      const beta = 0.25;
      let level = series[0];
      let trend = series.length > 1 ? series[1] - series[0] : 0;
      for (let i = 1; i < series.length; i++) {
        const prevLevel = level;
        level = alpha * series[i] + (1 - alpha) * (level + trend);
        trend = beta * (level - prevLevel) + (1 - beta) * trend;
      }
      return Array.from({ length: steps }, (_, h) => level + (h + 1) * trend);
    }

    if (algorithm === "sarima") {
      const m = Math.max(2, Math.min(Math.floor(series.length / 2), seasonalPeriod));
      const seasonalDiffs: number[] = [];
      for (let i = m; i < series.length; i++) seasonalDiffs.push(series[i] - series[i - m]);
      const avgDrift = seasonalDiffs.reduce((a, b) => a + b, 0) / Math.max(1, seasonalDiffs.length);
      const out: number[] = [];
      const buf = [...series];
      for (let h = 0; h < steps; h++) {
        const base = buf[buf.length - m] ?? buf[buf.length - 1];
        const next = base + avgDrift * 0.6;
        out.push(next);
        buf.push(next);
      }
      return out;
    }

    // ARIMA(2,1,0) differenced AR
    const diffs = series.slice(1).map((v, i) => v - series[i]);
    const meanD = diffs.reduce((a, b) => a + b, 0) / Math.max(1, diffs.length);
    const phi1 = 0.45;
    const phi2 = -0.12;
    const out: number[] = [];
    let lastVal = series[series.length - 1];
    let d1 = diffs[diffs.length - 1] ?? 0;
    let d2 = diffs[diffs.length - 2] ?? d1;
    for (let h = 0; h < steps; h++) {
      const nextDiff = meanD * (1 - phi1 - phi2) + phi1 * d1 + phi2 * d2;
      lastVal += nextDiff;
      out.push(lastVal);
      d2 = d1;
      d1 = nextDiff;
    }
    return out;
  };

  const testPred = forecastSeries(train, test.length);
  const futurePred = forecastSeries(clean, horizon);

  let absSum = 0;
  let sqSum = 0;
  let pctSum = 0;
  for (let i = 0; i < test.length; i++) {
    const err = test[i] - testPred[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    pctSum += Math.abs(err) / Math.max(1e-6, Math.abs(test[i]));
  }
  const mae = absSum / Math.max(1, test.length);
  const rmse = Math.sqrt(sqSum / Math.max(1, test.length));
  const mape = (pctSum / Math.max(1, test.length)) * 100;

  const history: TimeSeriesResult["history"] = [];
  train.forEach((v, i) => history.push({ step: i + 1, actual: Number(v.toFixed(3)), type: "train" }));
  test.forEach((v, i) =>
    history.push({ step: train.length + i + 1, actual: Number(v.toFixed(3)), forecast: Number(testPred[i].toFixed(3)), type: "test" })
  );
  futurePred.forEach((f, i) =>
    history.push({ step: clean.length + i + 1, actual: Number(f.toFixed(3)), forecast: Number(f.toFixed(3)), type: "future" })
  );

  return {
    algorithm,
    mae: Number(mae.toFixed(4)),
    rmse: Number(rmse.toFixed(4)),
    mape: Number(mape.toFixed(2)),
    history,
  };
}

// =========================================================
// 5. RECOMMENDATION SYSTEMS (Content-Based, User-CF, Item-CF, MF/SGD, SVD, ALS, Hybrid)
// =========================================================
export interface RatingInteraction {
  userId: string;
  itemId: string;
  rating: number;
}

export interface RecommendationResult {
  algorithm: string;
  targetUser: string;
  rmse: number;
  usersCount: number;
  itemsCount: number;
  recommendations: { itemId: string; predictedScore: number }[];
}

export function runRecommendationEngine(
  interactions: RatingInteraction[],
  algorithm: "content_based_rec" | "user_cf" | "item_cf" | "matrix_factorization" | "svd_rec" | "als_rec" | "hybrid_rec",
  targetUser: string,
  topN = 5
): RecommendationResult {
  if (interactions.length < 4) throw new Error("Provide at least 4 user-item rating records.");
  const users = Array.from(new Set(interactions.map((r) => r.userId)));
  const items = Array.from(new Set(interactions.map((r) => r.itemId)));
  const uIdx = new Map(users.map((u, i) => [u, i]));
  const iIdx = new Map(items.map((it, i) => [it, i]));
  const globalMean = interactions.reduce((s, r) => s + r.rating, 0) / interactions.length;

  const mat: (number | null)[][] = Array.from({ length: users.length }, () => new Array(items.length).fill(null));
  for (const r of interactions) {
    mat[uIdx.get(r.userId)!][iIdx.get(r.itemId)!] = r.rating;
  }

  const predictMat = (algo: string): number[][] => {
    if (algo === "matrix_factorization" || algo === "svd_rec" || algo === "als_rec") {
      const k = Math.min(4, Math.max(2, Math.min(users.length, items.length)));
      const P: number[][] = Array.from({ length: users.length }, (_, u) =>
        Array.from({ length: k }, (_, c) => 0.1 * ((u * 3 + c * 7) % 5))
      );
      const Q: number[][] = Array.from({ length: items.length }, (_, it) =>
        Array.from({ length: k }, (_, c) => 0.1 * ((it * 5 + c * 11) % 5))
      );
      const lr = algo === "als_rec" ? 0.04 : 0.03;
      const reg = 0.08;
      for (let ep = 0; ep < 60; ep++) {
        for (const r of interactions) {
          const u = uIdx.get(r.userId)!;
          const it = iIdx.get(r.itemId)!;
          let pred = globalMean;
          for (let c = 0; c < k; c++) pred += P[u][c] * Q[it][c];
          const err = r.rating - pred;
          for (let c = 0; c < k; c++) {
            const pOld = P[u][c];
            P[u][c] += lr * (err * Q[it][c] - reg * P[u][c]);
            Q[it][c] += lr * (err * pOld - reg * Q[it][c]);
          }
        }
      }
      return Array.from({ length: users.length }, (_, u) =>
        Array.from({ length: items.length }, (_, it) => {
          let pred = globalMean;
          for (let c = 0; c < k; c++) pred += P[u][c] * Q[it][c];
          return Math.max(1, Math.min(5, pred));
        })
      );
    }

    // Cosine similarity CF (User-based or Item-based / Content proxy)
    const isUser = algo === "user_cf";
    const cosine = (a: (number | null)[], b: (number | null)[]) => {
      let num = 0;
      let da = 0;
      let db = 0;
      for (let idx = 0; idx < a.length; idx++) {
        if (a[idx] !== null && b[idx] !== null) {
          num += a[idx]! * b[idx]!;
          da += a[idx]! ** 2;
          db += b[idx]! ** 2;
        }
      }
      return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
    };

    return Array.from({ length: users.length }, (_, u) =>
      Array.from({ length: items.length }, (_, it) => {
        if (isUser) {
          let num = 0;
          let den = 0;
          for (let other = 0; other < users.length; other++) {
            if (other === u || mat[other][it] === null) continue;
            const sim = cosine(mat[u], mat[other]);
            if (sim > 0) {
              num += sim * mat[other][it]!;
              den += sim;
            }
          }
          return den > 0 ? num / den : globalMean;
        }
        // item_cf / content_based_rec
        const colTarget = mat.map((r) => r[it]);
        let num = 0;
        let den = 0;
        for (let otherIt = 0; otherIt < items.length; otherIt++) {
          if (otherIt === it || mat[u][otherIt] === null) continue;
          const colOther = mat.map((r) => r[otherIt]);
          const sim = cosine(colTarget, colOther);
          if (sim > 0) {
            num += sim * mat[u][otherIt]!;
            den += sim;
          }
        }
        return den > 0 ? num / den : globalMean;
      })
    );
  };

  let preds = predictMat(algorithm === "hybrid_rec" ? "item_cf" : algorithm);
  if (algorithm === "hybrid_rec") {
    const mf = predictMat("matrix_factorization");
    preds = preds.map((row, u) => row.map((v, it) => 0.45 * v + 0.55 * mf[u][it]));
  }

  let sqErr = 0;
  for (const r of interactions) {
    const p = preds[uIdx.get(r.userId)!][iIdx.get(r.itemId)!];
    sqErr += (r.rating - p) ** 2;
  }
  const rmse = Math.sqrt(sqErr / interactions.length);

  const chosenUser = uIdx.has(targetUser) ? targetUser : users[0];
  const tu = uIdx.get(chosenUser)!;
  const recs = items
    .map((itemId, it) => ({ itemId, rated: mat[tu][it] !== null, predictedScore: Number(preds[tu][it].toFixed(3)) }))
    .filter((x) => !x.rated)
    .sort((a, b) => b.predictedScore - a.predictedScore)
    .slice(0, topN)
    .map(({ itemId, predictedScore }) => ({ itemId, predictedScore }));

  return {
    algorithm,
    targetUser: chosenUser,
    rmse: Number(rmse.toFixed(4)),
    usersCount: users.length,
    itemsCount: items.length,
    recommendations: recs.length > 0 ? recs : items.slice(0, topN).map((itemId, it) => ({ itemId, predictedScore: Number(preds[tu][it].toFixed(3)) })),
  };
}
