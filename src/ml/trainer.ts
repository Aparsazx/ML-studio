import type {
  DataRow,
  EvaluationMetrics,
  EvaluationVisualData,
  SerializedModelPayload,
  SerializedPreprocessing,
  TrainingConfig,
  TrainingResult,
} from "../types.ts";
import { evaluateClassification, evaluateClustering, evaluateRegression } from "./evaluator.ts";

// Seeded PRNG (Mulberry32) for reproducible splits, bagging, and K-Means++
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleIndices(n: number, rng: () => number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface PreparedDesignMatrix {
  XTrain: number[][];
  XTest: number[][];
  expandedFeatureNames: string[];
  fitStats: {
    medians: number[];
    means: number[];
    stds: number[];
    categoricalMaps: Map<string, string[]>;
  };
  serializedPreprocessing: SerializedPreprocessing;
}

// Fits imputation, one-hot encoding, and standard scaling EXCLUSIVELY on trainRows to prevent data leakage
function prepareSplitDesignMatrix(
  trainRows: DataRow[],
  testRows: DataRow[],
  featureColumns: string[],
  scaleFeatures: boolean
): PreparedDesignMatrix {
  const isNumericCol = new Map<string, boolean>();
  const categoricalMaps = new Map<string, string[]>();

  for (const col of featureColumns) {
    const nonNull = trainRows.map((r) => r[col]).filter((v) => v !== null && v !== undefined && v !== "");
    const numCount = nonNull.filter((v) => typeof v === "number" && Number.isFinite(v)).length;
    const isNum = nonNull.length > 0 && numCount / nonNull.length >= 0.85;
    isNumericCol.set(col, isNum);
    if (!isNum) {
      const cats = Array.from(new Set(nonNull.map(String))).sort().slice(0, 12);
      categoricalMaps.set(col, cats);
    }
  }

  const expandedFeatureNames: string[] = [];
  for (const col of featureColumns) {
    if (isNumericCol.get(col)) {
      expandedFeatureNames.push(col);
    } else {
      const cats = categoricalMaps.get(col) ?? [];
      if (cats.length === 0) expandedFeatureNames.push(col);
      else for (const c of cats) expandedFeatureNames.push(`${col}=${c}`);
    }
  }

  const encodeRowRaw = (row: DataRow): (number | null)[] => {
    const out: (number | null)[] = [];
    for (const col of featureColumns) {
      const val = row[col];
      if (isNumericCol.get(col)) {
        out.push(typeof val === "number" && Number.isFinite(val) ? val : null);
      } else {
        const cats = categoricalMaps.get(col) ?? [];
        if (cats.length === 0) out.push(0);
        else {
          const s = val !== null && val !== undefined ? String(val) : "";
          for (const c of cats) out.push(s === c ? 1 : 0);
        }
      }
    }
    return out;
  };

  const rawTrain = trainRows.map(encodeRowRaw);
  const rawTest = testRows.map(encodeRowRaw);
  const dim = expandedFeatureNames.length;

  // Fit medians on train
  const medians = new Array(dim).fill(0);
  for (let d = 0; d < dim; d++) {
    const vals = rawTrain.map((r) => r[d]).filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
    medians[d] = vals.length > 0 ? vals[Math.floor(vals.length / 2)] : 0;
  }

  const impute = (mat: (number | null)[][]): number[][] =>
    mat.map((row) => row.map((v, d) => (v !== null && Number.isFinite(v) ? v : medians[d])));

  const XTrainImp = impute(rawTrain);
  const XTestImp = impute(rawTest);

  // Fit mean & std on train
  const means = new Array(dim).fill(0);
  const stds = new Array(dim).fill(1);
  if (scaleFeatures && XTrainImp.length > 0) {
    for (let d = 0; d < dim; d++) {
      let sum = 0;
      for (const r of XTrainImp) sum += r[d];
      means[d] = sum / XTrainImp.length;
      let varSum = 0;
      for (const r of XTrainImp) varSum += (r[d] - means[d]) ** 2;
      const sd = Math.sqrt(varSum / XTrainImp.length);
      stds[d] = sd > 1e-9 ? sd : 1;
    }
  }

  const applyScale = (mat: number[][]): number[][] => {
    if (!scaleFeatures) return mat;
    return mat.map((r) => r.map((v, d) => (v - means[d]) / stds[d]));
  };

  const isNumericColObj: Record<string, boolean> = {};
  for (const [k, v] of isNumericCol.entries()) isNumericColObj[k] = v;
  const categoricalMapsObj: Record<string, string[]> = {};
  for (const [k, v] of categoricalMaps.entries()) categoricalMapsObj[k] = v;

  return {
    XTrain: applyScale(XTrainImp),
    XTest: applyScale(XTestImp),
    expandedFeatureNames,
    fitStats: { medians, means, stds, categoricalMaps },
    serializedPreprocessing: {
      featureColumns: [...featureColumns],
      isNumericCol: isNumericColObj,
      categoricalMaps: categoricalMapsObj,
      expandedFeatureNames,
      medians,
      means,
      stds,
      scaleFeatures,
    },
  };
}

// Solve linear system (A x = b) via Gaussian elimination with partial pivoting
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = Math.abs(M[col][col]) < 1e-10 ? 1e-10 : M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

// --- REGRESSION MODELS ---
function fitRidgeOrOLS(X: number[][], y: number[], alpha: number, fitIntercept: boolean) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const yMean = fitIntercept ? y.reduce((a, b) => a + b, 0) / n : 0;
  const xMeans = new Array(d).fill(0);
  if (fitIntercept) {
    for (const r of X) for (let j = 0; j < d; j++) xMeans[j] += r[j];
    for (let j = 0; j < d; j++) xMeans[j] /= n;
  }

  const XtX: number[][] = Array.from({ length: d }, () => new Array(d).fill(0));
  const Xty: number[] = new Array(d).fill(0);

  for (let i = 0; i < n; i++) {
    const yc = y[i] - yMean;
    for (let j = 0; j < d; j++) {
      const xj = X[i][j] - xMeans[j];
      Xty[j] += xj * yc;
      for (let k = j; k < d; k++) {
        XtX[j][k] += xj * (X[i][k] - xMeans[k]);
      }
    }
  }
  for (let j = 0; j < d; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
    XtX[j][j] += Math.max(alpha, 1e-6);
  }

  const weights = d > 0 ? solveLinearSystem(XtX, Xty) : [];
  let intercept = yMean;
  if (fitIntercept) {
    for (let j = 0; j < d; j++) intercept -= weights[j] * xMeans[j];
  }

  return {
    weights,
    intercept,
    predict: (Xtest: number[][]) => Xtest.map((r) => intercept + r.reduce((acc, v, j) => acc + v * weights[j], 0)),
  };
}

function fitLasso(X: number[][], y: number[], alpha: number, maxIter: number) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const xMeans = new Array(d).fill(0);
  for (const r of X) for (let j = 0; j < d; j++) xMeans[j] += r[j];
  for (let j = 0; j < d; j++) xMeans[j] /= n;

  const Xc = X.map((r) => r.map((v, j) => v - xMeans[j]));
  const yc = y.map((v) => v - yMean);
  const w = new Array(d).fill(0);
  const colSq = new Array(d).fill(0);
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < n; i++) colSq[j] += Xc[i][j] ** 2;
  }

  const softThreshold = (rho: number, lam: number) => {
    if (rho < -lam) return rho + lam;
    if (rho > lam) return rho - lam;
    return 0;
  };

  for (let iter = 0; iter < maxIter; iter++) {
    for (let j = 0; j < d; j++) {
      if (colSq[j] < 1e-12) continue;
      let rho = 0;
      for (let i = 0; i < n; i++) {
        let predWithoutJ = 0;
        for (let k = 0; k < d; k++) if (k !== j) predWithoutJ += Xc[i][k] * w[k];
        rho += Xc[i][j] * (yc[i] - predWithoutJ);
      }
      w[j] = softThreshold(rho, alpha * n) / colSq[j];
    }
  }

  let intercept = yMean;
  for (let j = 0; j < d; j++) intercept -= w[j] * xMeans[j];

  return {
    weights: w,
    intercept,
    predict: (Xtest: number[][]) => Xtest.map((r) => intercept + r.reduce((acc, v, j) => acc + v * w[j], 0)),
  };
}

// --- DECISION TREE (CART for Regression & Classification) ---
interface TreeNode {
  leafValue?: number;
  classProbs?: number[];
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildCartTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  isClassification: boolean,
  nClasses: number,
  maxFeatures: number,
  rng: () => number,
  featureImportance: number[]
): TreeNode {
  const n = indices.length;
  if (isClassification) {
    const counts = new Array(nClasses).fill(0);
    for (const idx of indices) counts[y[idx]]++;
    const probs = counts.map((c) => c / n);
    const pure = counts.filter((c) => c > 0).length <= 1;
    if (depth >= maxDepth || n < minSamplesSplit || pure) {
      return { classProbs: probs, leafValue: probs.indexOf(Math.max(...probs)) };
    }
  } else {
    const mean = indices.reduce((s, i) => s + y[i], 0) / n;
    if (depth >= maxDepth || n < minSamplesSplit) {
      return { leafValue: mean };
    }
  }

  const d = X[0]?.length ?? 0;
  const featPool = shuffleIndices(d, rng).slice(0, Math.min(d, maxFeatures));

  const impurity = (subset: number[]) => {
    const m = subset.length;
    if (m === 0) return 0;
    if (isClassification) {
      const cnt = new Array(nClasses).fill(0);
      for (const i of subset) cnt[y[i]]++;
      let sumSq = 0;
      for (const c of cnt) sumSq += (c / m) ** 2;
      return 1 - sumSq;
    } else {
      let mean = 0;
      for (const i of subset) mean += y[i];
      mean /= m;
      let mse = 0;
      for (const i of subset) mse += (y[i] - mean) ** 2;
      return mse / m;
    }
  };

  const parentImpurity = impurity(indices);
  let bestGain = 1e-9;
  let bestFeat = -1;
  let bestThresh = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of featPool) {
    const vals = Array.from(new Set(indices.map((i) => X[i][f]))).sort((a, b) => a - b);
    if (vals.length <= 1) continue;
    // Sample up to 16 candidate thresholds for fast, responsive splits
    const step = Math.max(1, Math.floor(vals.length / 16));
    for (let vi = 0; vi < vals.length - 1; vi += step) {
      const thresh = (vals[vi] + vals[vi + 1]) / 2;
      const left: number[] = [];
      const right: number[] = [];
      for (const idx of indices) {
        if (X[idx][f] <= thresh) left.push(idx);
        else right.push(idx);
      }
      if (left.length === 0 || right.length === 0) continue;
      const weightedImp = (left.length / n) * impurity(left) + (right.length / n) * impurity(right);
      const gain = parentImpurity - weightedImp;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeat = f;
        bestThresh = thresh;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeat === -1) {
    if (isClassification) {
      const counts = new Array(nClasses).fill(0);
      for (const idx of indices) counts[y[idx]]++;
      const probs = counts.map((c) => c / n);
      return { classProbs: probs, leafValue: probs.indexOf(Math.max(...probs)) };
    }
    return { leafValue: indices.reduce((s, i) => s + y[i], 0) / n };
  }

  featureImportance[bestFeat] += bestGain * n;

  return {
    featureIdx: bestFeat,
    threshold: bestThresh,
    left: buildCartTree(X, y, bestLeft, depth + 1, maxDepth, minSamplesSplit, isClassification, nClasses, maxFeatures, rng, featureImportance),
    right: buildCartTree(X, y, bestRight, depth + 1, maxDepth, minSamplesSplit, isClassification, nClasses, maxFeatures, rng, featureImportance),
  };
}

function predictCartNode(node: TreeNode, row: number[]): TreeNode {
  if (node.featureIdx === undefined || node.threshold === undefined || !node.left || !node.right) {
    return node;
  }
  return row[node.featureIdx] <= node.threshold
    ? predictCartNode(node.left, row)
    : predictCartNode(node.right, row);
}

// --- SVR / SVM (Linear & RBF Primal/Kernel SGD) ---
function rbfKernel(a: number[], b: number[], gamma: number): number {
  let sq = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sq += d * d;
  }
  return Math.exp(-gamma * sq);
}

function fitSVR(X: number[][], y: number[], C: number, epsilon: number, kernel: string) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const gamma = d > 0 ? 1 / d : 1;

  if (kernel === "linear") {
    const w = new Array(d).fill(0);
    let b = y.reduce((a, v) => a + v, 0) / Math.max(1, n);
    const lr = 0.01;
    const epochs = 150;
    for (let ep = 0; ep < epochs; ep++) {
      const eta = lr / (1 + 0.01 * ep);
      for (let i = 0; i < n; i++) {
        const pred = b + X[i].reduce((s, v, j) => s + v * w[j], 0);
        const err = pred - y[i];
        for (let j = 0; j < d; j++) {
          let grad = w[j] / Math.max(1, n);
          if (err > epsilon) grad += C * X[i][j];
          else if (err < -epsilon) grad -= C * X[i][j];
          w[j] -= eta * grad;
        }
        if (err > epsilon) b -= eta * C;
        else if (err < -epsilon) b += eta * C;
      }
    }
    return {
      payload: { type: "linear" as const, weights: w, intercept: b },
      predict: (Xtest: number[][]) => Xtest.map((r) => b + r.reduce((s, v, j) => s + v * w[j], 0)),
    };
  }

  // RBF Kernel Ridge / SVR-style dual approximation with support subset
  const anchors = X.slice(0, Math.min(n, 160));
  const m = anchors.length;
  const K: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let i = 0; i < m; i++) {
    for (let j = i; j < m; j++) {
      const k = rbfKernel(anchors[i], anchors[j], gamma);
      K[i][j] = k;
      K[j][i] = k;
    }
    K[i][i] += 1 / Math.max(0.05, C);
  }
  const alpha = solveLinearSystem(K, y.slice(0, m));
  return {
    payload: { type: "svr_rbf" as const, gamma, alpha, anchors },
    predict: (Xtest: number[][]) =>
      Xtest.map((r) => {
        let sum = 0;
        for (let i = 0; i < m; i++) sum += alpha[i] * rbfKernel(r, anchors[i], gamma);
        return sum;
      }),
  };
}

// --- CLASSIFICATION MODELS ---
function fitLogisticRegression(X: number[][], y: number[], nClasses: number, C: number, maxIter: number) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const W: number[][] = Array.from({ length: nClasses }, () => new Array(d).fill(0));
  const b = new Array(nClasses).fill(0);
  const lr = 0.15;
  const reg = 1 / (Math.max(0.01, C) * Math.max(1, n));

  for (let iter = 0; iter < maxIter; iter++) {
    const gradW: number[][] = Array.from({ length: nClasses }, () => new Array(d).fill(0));
    const gradB = new Array(nClasses).fill(0);

    for (let i = 0; i < n; i++) {
      const logits = new Array(nClasses).fill(0);
      for (let c = 0; c < nClasses; c++) {
        let z = b[c];
        for (let j = 0; j < d; j++) z += W[c][j] * X[i][j];
        logits[c] = z;
      }
      const maxL = Math.max(...logits);
      const exps = logits.map((l) => Math.exp(Math.min(20, l - maxL)));
      const sumExp = exps.reduce((a, v) => a + v, 0);
      for (let c = 0; c < nClasses; c++) {
        const prob = exps[c] / sumExp;
        const diff = prob - (y[i] === c ? 1 : 0);
        gradB[c] += diff;
        for (let j = 0; j < d; j++) gradW[c][j] += diff * X[i][j];
      }
    }

    for (let c = 0; c < nClasses; c++) {
      b[c] -= (lr * gradB[c]) / n;
      for (let j = 0; j < d; j++) {
        W[c][j] -= lr * (gradW[c][j] / n + reg * W[c][j]);
      }
    }
  }

  const predictProba = (Xtest: number[][]): number[][] =>
    Xtest.map((r) => {
      const logits = new Array(nClasses).fill(0);
      for (let c = 0; c < nClasses; c++) {
        let z = b[c];
        for (let j = 0; j < d; j++) z += W[c][j] * r[j];
        logits[c] = z;
      }
      const maxL = Math.max(...logits);
      const exps = logits.map((l) => Math.exp(Math.min(20, l - maxL)));
      const sumExp = exps.reduce((a, v) => a + v, 0);
      return exps.map((e) => e / sumExp);
    });

  return { W, b, predictProba };
}

function fitKNN(Xtrain: number[][], yTrain: number[], nClasses: number, k: number, metric: string) {
  const predictProba = (Xtest: number[][]): number[][] =>
    Xtest.map((r) => {
      const dists = Xtrain.map((tr, i) => {
        let dist = 0;
        for (let j = 0; j < r.length; j++) {
          const diff = r[j] - tr[j];
          dist += metric === "manhattan" ? Math.abs(diff) : diff * diff;
        }
        return { dist: metric === "manhattan" ? dist : Math.sqrt(dist), label: yTrain[i] };
      });
      dists.sort((a, b) => a.dist - b.dist);
      const topK = dists.slice(0, Math.min(k, dists.length));
      const counts = new Array(nClasses).fill(0);
      for (const item of topK) counts[item.label]++;
      return counts.map((c) => c / Math.max(1, topK.length));
    });
  return { predictProba };
}

function fitSVMClassifier(Xtrain: number[][], yTrain: number[], nClasses: number, C: number, kernel: string) {
  const d = Xtrain[0]?.length ?? 0;
  const gamma = d > 0 ? 1 / d : 1;

  if (kernel === "rbf") {
    // Kernelized OvR ridge-margin approximation for smooth non-linear decision boundaries
    const anchors = Xtrain.slice(0, Math.min(Xtrain.length, 150));
    const m = anchors.length;
    const K: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let i = 0; i < m; i++) {
      for (let j = i; j < m; j++) {
        const v = rbfKernel(anchors[i], anchors[j], gamma);
        K[i][j] = v;
        K[j][i] = v;
      }
      K[i][i] += 1 / Math.max(0.05, C);
    }
    const alphas = Array.from({ length: nClasses }, (_, c) =>
      solveLinearSystem(
        K,
        yTrain.slice(0, m).map((y) => (y === c ? 1 : -1))
      )
    );
    const predictProba = (Xtest: number[][]): number[][] =>
      Xtest.map((r) => {
        const scores = alphas.map((alpha) => {
          let s = 0;
          for (let i = 0; i < m; i++) s += alpha[i] * rbfKernel(r, anchors[i], gamma);
          return s;
        });
        const maxS = Math.max(...scores);
        const exps = scores.map((s) => Math.exp(Math.min(20, (s - maxS) * 2)));
        const sum = exps.reduce((a, v) => a + v, 0);
        return exps.map((e) => e / sum);
      });
    return {
      payload: { type: "svm_rbf" as const, gamma, alphas, anchors },
      predictProba,
    };
  }

  // Linear OvR hinge-loss SGD
  const W: number[][] = Array.from({ length: nClasses }, () => new Array(d).fill(0));
  const b = new Array(nClasses).fill(0);
  const epochs = 120;
  for (let c = 0; c < nClasses; c++) {
    for (let ep = 0; ep < epochs; ep++) {
      const eta = 0.05 / (1 + 0.02 * ep);
      for (let i = 0; i < Xtrain.length; i++) {
        const yBin = yTrain[i] === c ? 1 : -1;
        let margin = b[c];
        for (let j = 0; j < d; j++) margin += W[c][j] * Xtrain[i][j];
        if (yBin * margin < 1) {
          for (let j = 0; j < d; j++) {
            W[c][j] -= eta * (W[c][j] / Xtrain.length - C * yBin * Xtrain[i][j]);
          }
          b[c] += eta * C * yBin;
        } else {
          for (let j = 0; j < d; j++) W[c][j] -= eta * (W[c][j] / Xtrain.length);
        }
      }
    }
  }
  const predictProba = (Xtest: number[][]): number[][] =>
    Xtest.map((r) => {
      const scores = W.map((wc, c) => b[c] + wc.reduce((s, wj, j) => s + wj * r[j], 0));
      const maxS = Math.max(...scores);
      const exps = scores.map((s) => Math.exp(Math.min(20, s - maxS)));
      const sum = exps.reduce((a, v) => a + v, 0);
      return exps.map((e) => e / sum);
    });
  return {
    payload: { type: "svm_linear" as const, W, b },
    predictProba,
  };
}

function fitNaiveBayes(Xtrain: number[][], yTrain: number[], nClasses: number, varSmoothing: number) {
  const n = Xtrain.length;
  const d = Xtrain[0]?.length ?? 0;
  const priors = new Array(nClasses).fill(0);
  const means: number[][] = Array.from({ length: nClasses }, () => new Array(d).fill(0));
  const vars: number[][] = Array.from({ length: nClasses }, () => new Array(d).fill(1));
  const counts = new Array(nClasses).fill(0);

  for (let i = 0; i < n; i++) {
    const c = yTrain[i];
    counts[c]++;
    for (let j = 0; j < d; j++) means[c][j] += Xtrain[i][j];
  }
  for (let c = 0; c < nClasses; c++) {
    priors[c] = counts[c] / Math.max(1, n);
    if (counts[c] > 0) for (let j = 0; j < d; j++) means[c][j] /= counts[c];
  }

  for (let c = 0; c < nClasses; c++) {
    if (counts[c] === 0) continue;
    const sumSq = new Array(d).fill(0);
    for (let i = 0; i < n; i++) {
      if (yTrain[i] === c) {
        for (let j = 0; j < d; j++) sumSq[j] += (Xtrain[i][j] - means[c][j]) ** 2;
      }
    }
    for (let j = 0; j < d; j++) vars[c][j] = sumSq[j] / counts[c] + varSmoothing;
  }

  const predictProba = (Xtest: number[][]): number[][] =>
    Xtest.map((r) => {
      const logProbs = new Array(nClasses).fill(-Infinity);
      for (let c = 0; c < nClasses; c++) {
        if (counts[c] === 0) continue;
        let lp = Math.log(priors[c] + 1e-12);
        for (let j = 0; j < d; j++) {
          const v = Math.max(vars[c][j], 1e-9);
          lp -= 0.5 * Math.log(2 * Math.PI * v) + ((r[j] - means[c][j]) ** 2) / (2 * v);
        }
        logProbs[c] = lp;
      }
      const maxLp = Math.max(...logProbs);
      const exps = logProbs.map((lp) => Math.exp(Math.max(-30, lp - maxLp)));
      const sum = exps.reduce((a, v) => a + v, 0);
      return exps.map((e) => e / sum);
    });

  return {
    payload: { type: "naive_bayes" as const, priors, means, vars, counts },
    predictProba,
  };
}

// --- CLUSTERING MODELS ---
function runKMeans(X: number[][], k: number, maxIter: number, rng: () => number): { labels: number[]; centroids: number[][] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  if (n === 0 || k <= 0) return { labels: [], centroids: [] };
  const actualK = Math.min(k, n);

  // K-Means++ initialization
  const centroids: number[][] = [[...X[Math.floor(rng() * n)]]];
  while (centroids.length < actualK) {
    const distSq = X.map((pt) => {
      let minD = Infinity;
      for (const c of centroids) {
        let sum = 0;
        for (let j = 0; j < d; j++) sum += (pt[j] - c[j]) ** 2;
        if (sum < minD) minD = sum;
      }
      return minD;
    });
    const total = distSq.reduce((a, v) => a + v, 0);
    let r = rng() * total;
    let chosen = 0;
    for (let i = 0; i < n; i++) {
      r -= distSq[i];
      if (r <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push([...X[chosen]]);
  }

  let labels = new Array(n).fill(0);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < actualK; c++) {
        let dist = 0;
        for (let j = 0; j < d; j++) dist += (X[i][j] - centroids[c][j]) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          bestC = c;
        }
      }
      if (labels[i] !== bestC) {
        labels[i] = bestC;
        changed = true;
      }
    }
    if (!changed && iter > 0) break;

    const sums = Array.from({ length: actualK }, () => new Array(d).fill(0));
    const counts = new Array(actualK).fill(0);
    for (let i = 0; i < n; i++) {
      const c = labels[i];
      counts[c]++;
      for (let j = 0; j < d; j++) sums[c][j] += X[i][j];
    }
    for (let c = 0; c < actualK; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }
  }
  return { labels, centroids };
}

function runDBSCAN(X: number[][], eps: number, minSamples: number): number[] {
  const n = X.length;
  const labels = new Array(n).fill(-2); // -2 unvisited, -1 noise
  let clusterId = 0;

  const regionQuery = (idx: number): number[] => {
    const neighbors: number[] = [];
    const p = X[idx];
    for (let i = 0; i < n; i++) {
      let sq = 0;
      for (let j = 0; j < p.length; j++) sq += (p[j] - X[i][j]) ** 2;
      if (Math.sqrt(sq) <= eps) neighbors.push(i);
    }
    return neighbors;
  };

  for (let i = 0; i < n; i++) {
    if (labels[i] !== -2) continue;
    const neighbors = regionQuery(i);
    if (neighbors.length < minSamples) {
      labels[i] = -1;
      continue;
    }
    labels[i] = clusterId;
    const queue = [...neighbors];
    let head = 0;
    while (head < queue.length) {
      const q = queue[head++];
      if (labels[q] === -1) labels[q] = clusterId;
      if (labels[q] !== -2) continue;
      labels[q] = clusterId;
      const qNeighbors = regionQuery(q);
      if (qNeighbors.length >= minSamples) {
        for (const nb of qNeighbors) {
          if (labels[nb] === -2 || labels[nb] === -1) queue.push(nb);
        }
      }
    }
    clusterId++;
  }
  return labels;
}

function runAgglomerative(X: number[][], targetK: number, linkage: string): number[] {
  const n = X.length;
  if (n === 0) return [];
  const k = Math.min(targetK, n);
  let clusters: number[][] = Array.from({ length: n }, (_, i) => [i]);

  const distMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let sq = 0;
      for (let d = 0; d < X[i].length; d++) sq += (X[i][d] - X[j][d]) ** 2;
      const dist = Math.sqrt(sq);
      distMatrix[i][j] = dist;
      distMatrix[j][i] = dist;
    }
  }

  const clusterDistance = (a: number[], b: number[]): number => {
    if (linkage === "complete") {
      let maxD = 0;
      for (const i of a) for (const j of b) if (distMatrix[i][j] > maxD) maxD = distMatrix[i][j];
      return maxD;
    }
    if (linkage === "ward") {
      const dim = X[0].length;
      const meanA = new Array(dim).fill(0);
      const meanB = new Array(dim).fill(0);
      for (const i of a) for (let d = 0; d < dim; d++) meanA[d] += X[i][d];
      for (const j of b) for (let d = 0; d < dim; d++) meanB[d] += X[j][d];
      let sq = 0;
      for (let d = 0; d < dim; d++) {
        sq += (meanA[d] / a.length - meanB[d] / b.length) ** 2;
      }
      return Math.sqrt(((2 * a.length * b.length) / (a.length + b.length)) * sq);
    }
    // average
    let sum = 0;
    for (const i of a) for (const j of b) sum += distMatrix[i][j];
    return sum / (a.length * b.length);
  };

  while (clusters.length > k) {
    let bestI = 0;
    let bestJ = 1;
    let bestDist = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = clusterDistance(clusters[i], clusters[j]);
        if (d < bestDist) {
          bestDist = d;
          bestI = i;
          bestJ = j;
        }
      }
    }
    clusters[bestI] = [...clusters[bestI], ...clusters[bestJ]];
    clusters.splice(bestJ, 1);
  }

  const labels = new Array(n).fill(0);
  clusters.forEach((pts, cIdx) => {
    for (const idx of pts) labels[idx] = cIdx;
  });
  return labels;
}

// --- MAIN TRAINING WORKFLOW ---
export async function trainModel(
  rows: DataRow[],
  config: TrainingConfig,
  onProgress?: (progressPct: number, statusText: string) => void,
  signal?: AbortSignal
): Promise<TrainingResult> {
  const startTime = performance.now();
  const warnings: string[] = [];

  if (config.featureColumns.length === 0) {
    throw new Error("Please select at least one feature column.");
  }

  const checkAbort = () => {
    if (signal?.aborted) throw new Error("Training stopped by user.");
  };

  // CLUSTERING WORKFLOW
  if (config.problemType === "clustering") {
    onProgress?.(20, "Preparing and scaling feature matrix...");
    await yieldToUi();
    checkAbort();

    const prep = prepareSplitDesignMatrix(rows, rows, config.featureColumns, config.scaleFeatures);
    const rng = createRng(config.randomState);

    onProgress?.(55, `Running ${config.algorithm.toUpperCase()} clustering...`);
    await yieldToUi();
    checkAbort();

    let labels: number[] = [];
    let modelPayload: SerializedModelPayload | undefined = undefined;
    const hp = config.hyperparameters;
    if (config.algorithm === "kmeans") {
      const kmRes = runKMeans(prep.XTrain, Number(hp.n_clusters ?? 3), Number(hp.max_iter ?? 200), rng);
      labels = kmRes.labels;
      modelPayload = { type: "kmeans", centroids: kmRes.centroids };
    } else if (config.algorithm === "dbscan") {
      const eps = Number(hp.eps ?? 0.8);
      const minSamples = Number(hp.min_samples ?? 5);
      labels = runDBSCAN(prep.XTrain, eps, minSamples);
      const corePoints: number[][] = [];
      const coreLabels: number[] = [];
      for (let i = 0; i < prep.XTrain.length && corePoints.length < 1000; i++) {
        if (labels[i] >= 0) {
          corePoints.push(prep.XTrain[i]);
          coreLabels.push(labels[i]);
        }
      }
      modelPayload = { type: "dbscan", eps, minSamples, corePoints, coreLabels };
    } else {
      if (prep.XTrain.length > 350) {
        warnings.push("Agglomerative clustering sampled first 350 rows for responsive desktop execution.");
      }
      const subset = prep.XTrain.slice(0, 350);
      labels = runAgglomerative(subset, Number(hp.n_clusters ?? 3), String(hp.linkage ?? "ward"));
      const uniqueIds = Array.from(new Set(labels)).sort((a, b) => a - b);
      const dim = subset[0]?.length ?? 0;
      const centroids = uniqueIds.map((cid) => {
        const members = subset.filter((_, idx) => labels[idx] === cid);
        const avg = new Array(dim).fill(0);
        for (const m of members) for (let d = 0; d < dim; d++) avg[d] += m[d];
        return members.length > 0 ? avg.map((v) => v / members.length) : avg;
      });
      modelPayload = { type: "agglomerative", centroids, clusterIds: uniqueIds };
    }

    onProgress?.(85, "Computing cluster validity indices...");
    await yieldToUi();
    checkAbort();

    const evalX = prep.XTrain.slice(0, labels.length);
    const metrics = evaluateClustering(evalX, labels);

    const clusterPoints = evalX.slice(0, 300).map((r, i) => ({
      x: Number((r[0] ?? 0).toFixed(4)),
      y: Number((r[1] ?? r[0] ?? 0).toFixed(4)),
      cluster: labels[i],
      label: labels[i] === -1 ? "Noise (-1)" : `Cluster ${labels[i]}`,
    }));

    const durationMs = Math.round(performance.now() - startTime);
    onProgress?.(100, "Clustering complete");

    return {
      config,
      metrics,
      visuals: {
        clusterPoints,
        xAxisLabel: prep.expandedFeatureNames[0] ?? "Feature 1",
        yAxisLabel: prep.expandedFeatureNames[1] ?? prep.expandedFeatureNames[0] ?? "Feature 2",
      },
      artifact: {
        algorithm: config.algorithm,
        problemType: config.problemType,
        featureColumns: config.featureColumns,
        targetColumn: null,
        hyperparameters: config.hyperparameters,
        modelState: {
          nClusters: metrics.nClusters,
          expandedFeatures: prep.expandedFeatureNames,
          fitStats: { medians: prep.fitStats.medians, means: prep.fitStats.means, stds: prep.fitStats.stds },
          preprocessing: prep.serializedPreprocessing,
          modelPayload,
        },
      },
      durationMs,
      trainSamples: evalX.length,
      testSamples: 0,
      warnings,
    };
  }

  // SUPERVISED WORKFLOW
  if (!config.targetColumn) {
    throw new Error("Please select a target column for supervised training.");
  }

  const validRows = rows.filter((r) => {
    const t = r[config.targetColumn!];
    if (t === null || t === undefined || t === "") return false;
    if (config.problemType === "regression" && (typeof t !== "number" || !Number.isFinite(t))) return false;
    return true;
  });

  if (validRows.length < 10) {
    throw new Error("At least 10 valid rows with non-null target values are required to train.");
  }

  if (validRows.length < rows.length) {
    warnings.push(`Excluded ${rows.length - validRows.length} rows with missing or incompatible target values.`);
  }

  const rng = createRng(config.randomState);
  const shuffledIdx = shuffleIndices(validRows.length, rng);
  const shuffledRows = shuffledIdx.map((i) => validRows[i]);

  // Label mapping for classification
  let classLabels: string[] = [];
  if (config.problemType === "classification") {
    classLabels = Array.from(new Set(shuffledRows.map((r) => String(r[config.targetColumn!])))).sort();
    if (classLabels.length < 2) {
      throw new Error("Classification requires at least 2 distinct target classes.");
    }
    if (classLabels.length > 25) {
      throw new Error(`Target column has ${classLabels.length} unique classes. Consider Regression instead.`);
    }
  }

  const fitAndEvaluateSplit = async (trainSet: DataRow[], testSet: DataRow[]) => {
    const prep = prepareSplitDesignMatrix(trainSet, testSet, config.featureColumns, config.scaleFeatures);
    const dim = prep.expandedFeatureNames.length;
    const hp = config.hyperparameters;

    if (config.problemType === "regression") {
      const yTrain = trainSet.map((r) => Number(r[config.targetColumn!]));
      const yTest = testSet.map((r) => Number(r[config.targetColumn!]));
      let yPred: number[] = [];
      let importance = new Array(dim).fill(0);
      let fittedEquation: string | undefined = undefined;
      let modelPayload: SerializedModelPayload | undefined = undefined;

      const formatLinearFormula = (weights: number[], intercept: number) => {
        const terms = prep.expandedFeatureNames
          .map((name, i) => ({ name, w: weights[i] ?? 0 }))
          .filter((t) => Math.abs(t.w) > 1e-6)
          .slice(0, 6)
          .map((t, idx) => {
            const absW = Math.abs(t.w).toFixed(3);
            const sign = idx === 0 ? (t.w < 0 ? "-" : "") : t.w < 0 ? " - " : " + ";
            return `${sign}${absW}·(${t.name})`;
          });
        const bStr = intercept >= 0 ? ` + ${intercept.toFixed(3)}` : ` - ${Math.abs(intercept).toFixed(3)}`;
        return `${config.targetColumn} = ${terms.join("") || "0"}${bStr}${prep.expandedFeatureNames.length > 6 ? " + ..." : ""}`;
      };

      if (config.algorithm === "linear_regression") {
        const model = fitRidgeOrOLS(prep.XTrain, yTrain, 1e-6, Boolean(hp.fit_intercept ?? true));
        yPred = model.predict(prep.XTest);
        importance = model.weights.map(Math.abs);
        fittedEquation = formatLinearFormula(model.weights, model.intercept);
        modelPayload = { type: "linear", weights: model.weights, intercept: model.intercept };
      } else if (config.algorithm === "ridge") {
        const model = fitRidgeOrOLS(prep.XTrain, yTrain, Number(hp.alpha ?? 1.0), true);
        yPred = model.predict(prep.XTest);
        importance = model.weights.map(Math.abs);
        fittedEquation = formatLinearFormula(model.weights, model.intercept);
        modelPayload = { type: "linear", weights: model.weights, intercept: model.intercept };
      } else if (config.algorithm === "lasso") {
        const model = fitLasso(prep.XTrain, yTrain, Number(hp.alpha ?? 0.1), Number(hp.max_iter ?? 500));
        yPred = model.predict(prep.XTest);
        importance = model.weights.map(Math.abs);
        fittedEquation = formatLinearFormula(model.weights, model.intercept);
        modelPayload = { type: "linear", weights: model.weights, intercept: model.intercept };
      } else if (config.algorithm === "decision_tree_regressor") {
        const idx = Array.from({ length: prep.XTrain.length }, (_, i) => i);
        const tree = buildCartTree(
          prep.XTrain,
          yTrain,
          idx,
          0,
          Number(hp.max_depth ?? 6),
          Number(hp.min_samples_split ?? 4),
          false,
          1,
          dim,
          rng,
          importance
        );
        yPred = prep.XTest.map((r) => predictCartNode(tree, r).leafValue ?? 0);
        modelPayload = { type: "tree", tree: tree as unknown as Record<string, unknown> };
      } else if (config.algorithm === "random_forest_regressor") {
        const nTrees = Number(hp.n_estimators ?? 25);
        const maxDepth = Number(hp.max_depth ?? 8);
        const minSplit = Number(hp.min_samples_split ?? 3);
        const maxFeat = Math.max(1, Math.round(Math.sqrt(dim)));
        const preds = new Array(prep.XTest.length).fill(0);
        const trees: Record<string, unknown>[] = [];

        for (let t = 0; t < nTrees; t++) {
          checkAbort();
          const bootIdx = Array.from({ length: prep.XTrain.length }, () => Math.floor(rng() * prep.XTrain.length));
          const tree = buildCartTree(prep.XTrain, yTrain, bootIdx, 0, maxDepth, minSplit, false, 1, maxFeat, rng, importance);
          trees.push(tree as unknown as Record<string, unknown>);
          for (let i = 0; i < prep.XTest.length; i++) {
            preds[i] += predictCartNode(tree, prep.XTest[i]).leafValue ?? 0;
          }
          if (t % 5 === 0) await yieldToUi();
        }
        yPred = preds.map((p) => p / nTrees);
        modelPayload = { type: "forest", trees };
      } else if (config.algorithm === "svr") {
        const model = fitSVR(prep.XTrain, yTrain, Number(hp.C ?? 1.0), Number(hp.epsilon ?? 0.1), String(hp.kernel ?? "rbf"));
        yPred = model.predict(prep.XTest);
        modelPayload = model.payload;
      }

      const evalRes = evaluateRegression(yTest, yPred);
      const impSum = importance.reduce((a, v) => a + v, 0) || 1;
      const featureImportance = prep.expandedFeatureNames
        .map((feature, i) => ({ feature, importance: Number((importance[i] / impSum).toFixed(4)) }))
        .sort((a, b) => b.importance - a.importance)
        .slice(0, 12);

      return {
        metrics: evalRes.metrics,
        visuals: { ...evalRes.visuals, featureImportance, fittedEquation } as EvaluationVisualData,
        prep,
        modelPayload,
      };
    } else {
      const labelToIdx = new Map(classLabels.map((l, i) => [l, i]));
      const yTrain = trainSet.map((r) => labelToIdx.get(String(r[config.targetColumn!])) ?? 0);
      const yTest = testSet.map((r) => labelToIdx.get(String(r[config.targetColumn!])) ?? 0);
      const nClasses = classLabels.length;
      let probs: number[][] = [];
      let importance = new Array(dim).fill(0);
      let fittedEquation: string | undefined = undefined;
      let modelPayload: SerializedModelPayload | undefined = undefined;

      if (config.algorithm === "logistic_regression") {
        const model = fitLogisticRegression(prep.XTrain, yTrain, nClasses, Number(hp.C ?? 1.0), Number(hp.max_iter ?? 300));
        probs = model.predictProba(prep.XTest);
        modelPayload = { type: "logistic", W: model.W, b: model.b };
        for (let j = 0; j < dim; j++) {
          for (let c = 0; c < nClasses; c++) importance[j] += Math.abs(model.W[c][j]);
        }
        const targetClassIdx = nClasses === 2 ? 1 : 0;
        const wVec = model.W[targetClassIdx] ?? [];
        const bVal = model.b[targetClassIdx] ?? 0;
        const terms = prep.expandedFeatureNames
          .slice(0, 5)
          .map((name, i) => {
            const w = wVec[i] ?? 0;
            const sign = i === 0 ? (w < 0 ? "-" : "") : w < 0 ? " - " : " + ";
            return `${sign}${Math.abs(w).toFixed(3)}·(${name})`;
          })
          .join("");
        const bStr = bVal >= 0 ? ` + ${bVal.toFixed(3)}` : ` - ${Math.abs(bVal).toFixed(3)}`;
        fittedEquation = `P(${config.targetColumn} = ${classLabels[targetClassIdx]}) = σ(${terms}${bStr}${prep.expandedFeatureNames.length > 5 ? " + ..." : ""})`;
      } else if (config.algorithm === "decision_tree_classifier") {
        const idx = Array.from({ length: prep.XTrain.length }, (_, i) => i);
        const tree = buildCartTree(
          prep.XTrain,
          yTrain,
          idx,
          0,
          Number(hp.max_depth ?? 6),
          Number(hp.min_samples_split ?? 4),
          true,
          nClasses,
          dim,
          rng,
          importance
        );
        probs = prep.XTest.map((r) => predictCartNode(tree, r).classProbs ?? new Array(nClasses).fill(1 / nClasses));
        modelPayload = { type: "tree", tree: tree as unknown as Record<string, unknown> };
      } else if (config.algorithm === "random_forest_classifier") {
        const nTrees = Number(hp.n_estimators ?? 30);
        const maxDepth = Number(hp.max_depth ?? 8);
        const minSplit = Number(hp.min_samples_split ?? 3);
        const maxFeat = Math.max(1, Math.round(Math.sqrt(dim)));
        probs = Array.from({ length: prep.XTest.length }, () => new Array(nClasses).fill(0));
        const trees: Record<string, unknown>[] = [];

        for (let t = 0; t < nTrees; t++) {
          checkAbort();
          const bootIdx = Array.from({ length: prep.XTrain.length }, () => Math.floor(rng() * prep.XTrain.length));
          const tree = buildCartTree(prep.XTrain, yTrain, bootIdx, 0, maxDepth, minSplit, true, nClasses, maxFeat, rng, importance);
          trees.push(tree as unknown as Record<string, unknown>);
          for (let i = 0; i < prep.XTest.length; i++) {
            const p = predictCartNode(tree, prep.XTest[i]).classProbs ?? new Array(nClasses).fill(1 / nClasses);
            for (let c = 0; c < nClasses; c++) probs[i][c] += p[c];
          }
          if (t % 5 === 0) await yieldToUi();
        }
        probs = probs.map((row) => row.map((p) => p / nTrees));
        modelPayload = { type: "forest", trees };
      } else if (config.algorithm === "knn") {
        const k = Number(hp.n_neighbors ?? 5);
        const metric = String(hp.metric ?? "euclidean");
        const model = fitKNN(prep.XTrain, yTrain, nClasses, k, metric);
        probs = model.predictProba(prep.XTest);
        modelPayload = {
          type: "knn",
          k,
          metric,
          XTrain: prep.XTrain.slice(0, 1500),
          yTrain: yTrain.slice(0, 1500),
        };
      } else if (config.algorithm === "svm") {
        const model = fitSVMClassifier(prep.XTrain, yTrain, nClasses, Number(hp.C ?? 1.0), String(hp.kernel ?? "rbf"));
        probs = model.predictProba(prep.XTest);
        modelPayload = model.payload;
      } else if (config.algorithm === "naive_bayes") {
        const model = fitNaiveBayes(prep.XTrain, yTrain, nClasses, Number(hp.var_smoothing ?? 1e-6));
        probs = model.predictProba(prep.XTest);
        modelPayload = model.payload;
      }

      const yPred = probs.map((row) => row.indexOf(Math.max(...row)));
      const evalRes = evaluateClassification(yTest, yPred, probs, classLabels);
      const impSum = importance.reduce((a, v) => a + v, 0) || 1;
      const featureImportance = prep.expandedFeatureNames
        .map((feature, i) => ({ feature, importance: Number((importance[i] / impSum).toFixed(4)) }))
        .sort((a, b) => b.importance - a.importance)
        .slice(0, 12);

      return {
        metrics: evalRes.metrics,
        visuals: { ...evalRes.visuals, featureImportance, fittedEquation } as EvaluationVisualData,
        prep,
        modelPayload,
      };
    }
  };

  let finalMetrics: EvaluationMetrics = {};
  let finalVisuals: EvaluationVisualData = {};
  let trainSamples = 0;
  let testSamples = 0;
  let lastPrep: PreparedDesignMatrix | null = null;
  let lastModelPayload: SerializedModelPayload | undefined = undefined;

  if (config.validationStrategy === "k_fold_cv") {
    const k = Math.max(2, Math.min(10, config.cvFolds || 5));
    const foldSize = Math.floor(shuffledRows.length / k);
    const cvScores: number[] = [];

    for (let f = 0; f < k; f++) {
      checkAbort();
      onProgress?.(Math.round(((f + 0.3) / k) * 90), `Running Cross-Validation Fold ${f + 1}/${k}...`);
      await yieldToUi();

      const valStart = f * foldSize;
      const valEnd = f === k - 1 ? shuffledRows.length : (f + 1) * foldSize;
      const testSet = shuffledRows.slice(valStart, valEnd);
      const trainSet = [...shuffledRows.slice(0, valStart), ...shuffledRows.slice(valEnd)];
      const res = await fitAndEvaluateSplit(trainSet, testSet);

      const primaryScore = config.problemType === "regression" ? (res.metrics.r2 ?? 0) : (res.metrics.accuracy ?? 0);
      cvScores.push(Number(primaryScore.toFixed(4)));

      if (f === k - 1) {
        finalMetrics = res.metrics;
        finalVisuals = res.visuals;
        trainSamples = trainSet.length;
        testSamples = testSet.length;
        lastPrep = res.prep;
        lastModelPayload = res.modelPayload;
      }
    }

    const cvMean = cvScores.reduce((a, b) => a + b, 0) / cvScores.length;
    const cvStd = Math.sqrt(cvScores.reduce((a, b) => a + (b - cvMean) ** 2, 0) / cvScores.length);
    finalMetrics.cvScores = cvScores;
    finalMetrics.cvMean = Number(cvMean.toFixed(4));
    finalMetrics.cvStd = Number(cvStd.toFixed(4));
  } else {
    onProgress?.(30, "Splitting train/test sets (no-leakage fit)...");
    await yieldToUi();
    checkAbort();

    const splitIdx = Math.max(2, Math.min(shuffledRows.length - 2, Math.round(shuffledRows.length * (1 - config.testSize))));
    const trainSet = shuffledRows.slice(0, splitIdx);
    const testSet = shuffledRows.slice(splitIdx);
    trainSamples = trainSet.length;
    testSamples = testSet.length;

    onProgress?.(60, `Training ${config.algorithm.replace(/_/g, " ")}...`);
    await yieldToUi();
    checkAbort();

    const res = await fitAndEvaluateSplit(trainSet, testSet);
    finalMetrics = res.metrics;
    finalVisuals = res.visuals;
    lastPrep = res.prep;
    lastModelPayload = res.modelPayload;
  }

  onProgress?.(100, "Training complete");
  const durationMs = Math.round(performance.now() - startTime);

  return {
    config,
    metrics: finalMetrics,
    visuals: finalVisuals,
    artifact: {
      algorithm: config.algorithm,
      problemType: config.problemType,
      featureColumns: config.featureColumns,
      targetColumn: config.targetColumn,
      hyperparameters: config.hyperparameters,
      modelState: {
        classLabels,
        expandedFeatures: lastPrep?.expandedFeatureNames ?? config.featureColumns,
        fitStats: lastPrep ? { medians: lastPrep.fitStats.medians, means: lastPrep.fitStats.means, stds: lastPrep.fitStats.stds } : {},
        preprocessing: lastPrep?.serializedPreprocessing,
        modelPayload: lastModelPayload,
      },
    },
    durationMs,
    trainSamples,
    testSamples,
    warnings,
  };
}
