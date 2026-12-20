import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { getNnModelsBaseDir } from "./db.ts";
import { evaluateClassification, evaluateRegression } from "../src/ml/evaluator.ts";
import type {
  DataRow,
  EvaluationMetrics,
  EvaluationVisualData,
  NNActivation,
  NNEpochMetric,
  NNFeatureImportanceItem,
  NNLayerSpec,
  NNLossFunction,
  NNOptimizer,
  NNPredictionResult,
  NNTaskType,
  NNTrainingConfig,
  NNTrainingResult,
} from "../src/types.ts";

// --- Safe Path Resolution ---
export function sanitizeModelId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!clean || clean !== raw) {
    throw new Error("Invalid model identifier format.");
  }
  return clean;
}

export function safeResolveNnDir(subPath: string, isTemp = false): string {
  const clean = sanitizeModelId(subPath);
  const base = isTemp ? path.join(getNnModelsBaseDir(), "_tmp") : getNnModelsBaseDir();
  if (!fs.existsSync(base)) {
    fs.mkdirSync(base, { recursive: true });
  }
  const target = path.resolve(base, clean);
  const baseAbs = path.resolve(base);
  if (!target.startsWith(baseAbs + path.sep)) {
    throw new Error("Blocked unsafe path traversal.");
  }
  return target;
}

// --- Seeded RNG ---
function createRng(seed: number): () => number {
  let s = (seed | 0) || 42;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// --- Value Helpers ---
function isMissing(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "number") return !Number.isFinite(val);
  if (typeof val === "string") return val.trim() === "";
  return false;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

// --- Preprocessing ---
export interface NNPrepState {
  featureColumns: string[];
  isNumericCol: Record<string, boolean>;
  categoricalMaps: Record<string, string[]>;
  expandedFeatureNames: string[];
  medians: number[];
  means: number[];
  stds: number[];
  mins: number[];
  maxs: number[];
  scalingStrategy: "standard" | "minmax" | "none";
}

export interface PreparedNNDataset {
  XTrain: number[][];
  XVal: number[][];
  XTest: number[][];
  yTrain: number[];
  yVal: number[];
  yTest: number[];
  classLabels: string[];
  prepState: NNPrepState;
}

export function fitAndTransformNN(
  rows: DataRow[],
  config: NNTrainingConfig
): PreparedNNDataset {
  const { featureColumns, targetColumn, taskType, preprocessing, validationSplit, randomSeed } = config;
  const rng = createRng(randomSeed);

  const validRows: DataRow[] = [];
  for (const r of rows) {
    const tVal = r[targetColumn];
    if (isMissing(tVal)) continue;
    if (taskType === "regression" && toFiniteNumber(tVal) === null) continue;
    if (preprocessing.missingStrategy === "drop") {
      if (featureColumns.some((c) => isMissing(r[c]))) continue;
    }
    validRows.push(r);
  }

  if (validRows.length < 12) {
    throw new Error(
      `At least 12 valid rows are required after filtering missing target values (found ${validRows.length}).`
    );
  }

  const indices = validRows.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const shuffled = indices.map((i) => validRows[i]);

  const nTotal = shuffled.length;
  const nTest = Math.max(2, Math.min(nTotal - 4, Math.round(nTotal * preprocessing.testSplit)));
  const nRem = nTotal - nTest;
  const nVal = Math.max(2, Math.min(nRem - 4, Math.round(nRem * validationSplit)));
  const nTrain = nRem - nVal;

  const trainRows = shuffled.slice(0, nTrain);
  const valRows = shuffled.slice(nTrain, nTrain + nVal);
  const testRows = shuffled.slice(nTrain + nVal);

  const isNumericCol: Record<string, boolean> = {};
  const categoricalMaps: Record<string, string[]> = {};
  const expandedFeatureNames: string[] = [];

  for (const col of featureColumns) {
    const nonNull = trainRows.map((r) => r[col]).filter((v) => !isMissing(v));
    const numCount = nonNull.filter((v) => toFiniteNumber(v) !== null).length;
    const isNum = nonNull.length > 0 && numCount / nonNull.length >= 0.85;
    isNumericCol[col] = isNum;
    if (isNum) {
      expandedFeatureNames.push(col);
    } else {
      const cats = Array.from(new Set(nonNull.map((v) => String(v)))).sort().slice(0, 24);
      categoricalMaps[col] = cats;
      if (cats.length > 0) {
        for (const c of cats) expandedFeatureNames.push(`${col}=${c}`);
      } else {
        expandedFeatureNames.push(col);
      }
    }
  }

  const encodeRaw = (split: DataRow[]): number[][] => {
    return split.map((row) => {
      const vec: number[] = [];
      for (const col of featureColumns) {
        const val = row[col];
        if (isNumericCol[col]) {
          const parsed = toFiniteNumber(val);
          vec.push(parsed !== null ? parsed : Number.NaN);
        } else {
          const cats = categoricalMaps[col] || [];
          if (cats.length === 0) {
            vec.push(0);
          } else {
            const s = isMissing(val) ? "" : String(val);
            for (const c of cats) vec.push(s === c ? 1 : 0);
          }
        }
      }
      return vec;
    });
  };

  const XTrainRaw = encodeRaw(trainRows);
  const XValRaw = encodeRaw(valRows);
  const XTestRaw = encodeRaw(testRows);

  const dim = expandedFeatureNames.length;
  const medians = new Array<number>(dim).fill(0);
  const means = new Array<number>(dim).fill(0);
  const stds = new Array<number>(dim).fill(1);
  const mins = new Array<number>(dim).fill(0);
  const maxs = new Array<number>(dim).fill(1);

  for (let d = 0; d < dim; d++) {
    const vals = XTrainRaw.map((r) => r[d]).filter((v) => Number.isFinite(v));
    if (vals.length === 0) {
      medians[d] = 0;
    } else if (preprocessing.missingStrategy === "mean") {
      medians[d] = vals.reduce((a, b) => a + b, 0) / vals.length;
    } else if (preprocessing.missingStrategy === "mode") {
      const counts = new Map<number, number>();
      let best = vals[0];
      let bestC = 0;
      for (const v of vals) {
        const c = (counts.get(v) ?? 0) + 1;
        counts.set(v, c);
        if (c > bestC) {
          bestC = c;
          best = v;
        }
      }
      medians[d] = best;
    } else {
      const sorted = [...vals].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      medians[d] = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    }
  }

  const impute = (mat: number[][]): number[][] =>
    mat.map((row) => row.map((v, d) => (Number.isFinite(v) ? v : medians[d])));

  const XTrainImp = impute(XTrainRaw);
  const XValImp = impute(XValRaw);
  const XTestImp = impute(XTestRaw);

  for (let d = 0; d < dim; d++) {
    const col = XTrainImp.map((r) => r[d]);
    const m = col.reduce((a, b) => a + b, 0) / col.length;
    const variance = col.reduce((a, b) => a + (b - m) ** 2, 0) / col.length;
    const sd = Math.sqrt(variance);
    const mn = Math.min(...col);
    const mx = Math.max(...col);
    means[d] = m;
    stds[d] = sd > 1e-8 ? sd : 1;
    mins[d] = mn;
    maxs[d] = Math.abs(mx - mn) > 1e-8 ? mx : mn + 1;
  }

  const scale = (mat: number[][]): number[][] => {
    if (preprocessing.scalingStrategy === "standard") {
      return mat.map((r) => r.map((v, d) => (v - means[d]) / stds[d]));
    }
    if (preprocessing.scalingStrategy === "minmax") {
      return mat.map((r) => r.map((v, d) => (v - mins[d]) / (maxs[d] - mins[d])));
    }
    return mat;
  };

  let classLabels: string[] = [];
  let yTrain: number[];
  let yVal: number[];
  let yTest: number[];

  if (taskType === "classification") {
    classLabels = Array.from(new Set(shuffled.map((r) => String(r[targetColumn])))).sort();
    if (classLabels.length < 2) {
      throw new Error("Classification requires at least 2 distinct target classes.");
    }
    if (classLabels.length > 50) {
      throw new Error(
        `Target column has ${classLabels.length} distinct classes; switch Task Type to Regression.`
      );
    }
    const labelMap = new Map(classLabels.map((lbl, idx) => [lbl, idx]));
    yTrain = trainRows.map((r) => labelMap.get(String(r[targetColumn])) ?? 0);
    yVal = valRows.map((r) => labelMap.get(String(r[targetColumn])) ?? 0);
    yTest = testRows.map((r) => labelMap.get(String(r[targetColumn])) ?? 0);
  } else {
    yTrain = trainRows.map((r) => toFiniteNumber(r[targetColumn]) ?? 0);
    yVal = valRows.map((r) => toFiniteNumber(r[targetColumn]) ?? 0);
    yTest = testRows.map((r) => toFiniteNumber(r[targetColumn]) ?? 0);
  }

  return {
    XTrain: scale(XTrainImp),
    XVal: scale(XValImp),
    XTest: scale(XTestImp),
    yTrain,
    yVal,
    yTest,
    classLabels,
    prepState: {
      featureColumns: [...featureColumns],
      isNumericCol,
      categoricalMaps,
      expandedFeatureNames,
      medians,
      means,
      stds,
      mins,
      maxs,
      scalingStrategy: preprocessing.scalingStrategy,
    },
  };
}

export function transformNNRows(
  rows: DataRow[],
  prepState: NNPrepState
): {
  X: number[][];
  notesPerRow: string[][];
  processedRows: Record<string, string | number | boolean | null>[];
} {
  const { featureColumns, isNumericCol, categoricalMaps, medians, means, stds, mins, maxs, scalingStrategy } =
    prepState;

  const X: number[][] = [];
  const notesPerRow: string[][] = [];
  const processedRows: Record<string, string | number | boolean | null>[] = [];

  for (const row of rows) {
    const vec: number[] = [];
    const notes: string[] = [];
    const cleaned: Record<string, string | number | boolean | null> = {};
    let pos = 0;

    for (const col of featureColumns) {
      const raw = row[col];
      if (isNumericCol[col]) {
        const parsed = toFiniteNumber(raw);
        if (parsed === null) {
          notes.push(`Missing or invalid numeric value for '${col}'; imputed with training median/mean (${medians[pos].toFixed(3)}).`);
          vec.push(medians[pos]);
          cleaned[col] = Number(medians[pos].toFixed(4));
        } else {
          vec.push(parsed);
          cleaned[col] = parsed;
        }
        pos++;
      } else {
        const cats = categoricalMaps[col] || [];
        if (cats.length === 0) {
          vec.push(0);
          cleaned[col] = raw !== undefined ? String(raw) : null;
          pos++;
        } else {
          const s = isMissing(raw) ? "" : String(raw);
          if (!cats.includes(s)) {
            notes.push(`Category '${s || "(empty)"}' for '${col}' was unseen during training (encoded as zero vector).`);
          }
          cleaned[col] = s || null;
          for (const c of cats) {
            vec.push(s === c ? 1 : 0);
            pos++;
          }
        }
      }
    }

    const scaled = vec.map((v, d) => {
      if (scalingStrategy === "standard") return (v - means[d]) / (stds[d] > 1e-8 ? stds[d] : 1);
      if (scalingStrategy === "minmax") return (v - mins[d]) / (Math.abs(maxs[d] - mins[d]) > 1e-8 ? maxs[d] - mins[d] : 1);
      return v;
    });

    X.push(scaled);
    notesPerRow.push(notes);
    processedRows.push(cleaned);
  }

  return { X, notesPerRow, processedRows };
}

// --- Neural Network Layers & Serialization ---
export interface SerializedLinearLayer {
  kind: "linear";
  inDim: number;
  outDim: number;
  activation: NNActivation;
  weights: number[]; // flat row-major [outDim * inDim]
  biases: number[]; // [outDim]
}

export interface SerializedBatchNormLayer {
  kind: "batch_norm";
  dim: number;
  gamma: number[];
  beta: number[];
  runningMean: number[];
  runningVar: number[];
}

export interface SerializedDropoutLayer {
  kind: "dropout";
  rate: number;
}

export type SerializedLayer =
  | SerializedLinearLayer
  | SerializedBatchNormLayer
  | SerializedDropoutLayer;

export interface SavedNNArtifact {
  format: "ml_studio_nn_v1";
  taskType: NNTaskType;
  lossFunction: NNLossFunction;
  architecture: NNLayerSpec[];
  resolvedInputDim: number;
  resolvedOutputDim: number;
  totalParameters: number;
  classLabels: string[];
  preprocessing: NNPrepState;
  featureImportance: NNFeatureImportanceItem[];
  metrics: EvaluationMetrics;
  layers: SerializedLayer[];
}

export function calculateArchitectureParameters(
  layers: NNLayerSpec[],
  inputDim: number,
  outputDim: number
): { totalParameters: number; hasOutputLayer: boolean } {
  let curr = Math.max(1, inputDim);
  let total = 0;
  let hasOutput = false;

  for (const spec of layers) {
    if (spec.type === "input") continue;
    if (spec.type === "output") {
      hasOutput = true;
      total += curr * outputDim + outputDim;
      curr = outputDim;
    } else if (spec.type === "dense" || spec.type === "hidden") {
      const units = Math.max(1, spec.units);
      total += curr * units + units;
      curr = units;
      if (spec.batchNormEnabled) {
        total += 2 * curr;
      }
    } else if (spec.type === "batch_norm") {
      total += 2 * curr;
    }
  }
  if (!hasOutput || curr !== outputDim) {
    total += curr * outputDim + outputDim;
  }
  return { totalParameters: total, hasOutputLayer: hasOutput };
}

function buildSerializedLayers(
  specs: NNLayerSpec[],
  inputDim: number,
  outputDim: number,
  taskType: NNTaskType,
  rng: () => number
): SerializedLayer[] {
  const built: SerializedLayer[] = [];
  let curr = inputDim;

  const initLinear = (inD: number, outD: number, act: NNActivation): SerializedLinearLayer => {
    const scale =
      act === "relu" || act === "gelu"
        ? Math.sqrt(2 / Math.max(1, inD))
        : Math.sqrt(1 / Math.max(1, inD));
    const weights = new Array<number>(outD * inD);
    for (let i = 0; i < weights.length; i++) {
      weights[i] = randNormal(rng) * scale;
    }
    const biases = new Array<number>(outD).fill(0);
    return { kind: "linear", inDim: inD, outDim: outD, activation: act, weights, biases };
  };

  const initBN = (dim: number): SerializedBatchNormLayer => ({
    kind: "batch_norm",
    dim,
    gamma: new Array<number>(dim).fill(1),
    beta: new Array<number>(dim).fill(0),
    runningMean: new Array<number>(dim).fill(0),
    runningVar: new Array<number>(dim).fill(1),
  });

  for (const spec of specs) {
    if (spec.type === "input") continue;
    if (spec.type === "output") {
      // Keep classification output logits linear inside forward pass (sigmoid/softmax applied at loss/eval/predict)
      const outAct: NNActivation = taskType === "regression" ? spec.activation : "linear";
      built.push(initLinear(curr, outputDim, outAct));
      curr = outputDim;
    } else if (spec.type === "dense" || spec.type === "hidden") {
      const units = Math.max(1, Math.min(512, Math.round(spec.units || 32)));
      built.push(initLinear(curr, units, spec.activation));
      curr = units;
      if (spec.batchNormEnabled) {
        built.push(initBN(curr));
      }
      if (spec.dropoutRate > 0) {
        built.push({ kind: "dropout", rate: Math.min(0.85, Math.max(0, spec.dropoutRate)) });
      }
    } else if (spec.type === "batch_norm") {
      built.push(initBN(curr));
    } else if (spec.type === "dropout") {
      if (spec.dropoutRate > 0) {
        built.push({ kind: "dropout", rate: Math.min(0.85, Math.max(0, spec.dropoutRate)) });
      }
    }
  }

  const hasOutput = specs.some((s) => s.type === "output");
  if (!hasOutput || curr !== outputDim) {
    built.push(initLinear(curr, outputDim, "linear"));
  }

  return built;
}

function countParamsFromBuilt(layers: SerializedLayer[]): number {
  let total = 0;
  for (const l of layers) {
    if (l.kind === "linear") total += l.weights.length + l.biases.length;
    else if (l.kind === "batch_norm") total += l.gamma.length + l.beta.length;
  }
  return total;
}

// --- Activation Math ---
const SQRT_2_OVER_PI = Math.sqrt(2 / Math.PI);

function applyActivation(z: number, act: NNActivation): number {
  if (act === "relu") return z > 0 ? z : 0;
  if (act === "sigmoid") {
    const c = Math.max(-30, Math.min(30, z));
    return 1 / (1 + Math.exp(-c));
  }
  if (act === "tanh") return Math.tanh(z);
  if (act === "gelu") {
    const x3 = z * z * z;
    return 0.5 * z * (1 + Math.tanh(SQRT_2_OVER_PI * (z + 0.044715 * x3)));
  }
  return z;
}

function activationDerivative(z: number, a: number, act: NNActivation): number {
  if (act === "relu") return z > 0 ? 1 : 0;
  if (act === "sigmoid") return a * (1 - a);
  if (act === "tanh") return 1 - a * a;
  if (act === "gelu") {
    const inner = SQRT_2_OVER_PI * (z + 0.044715 * z * z * z);
    const t = Math.tanh(inner);
    const sech2 = 1 - t * t;
    const dInner = SQRT_2_OVER_PI * (1 + 3 * 0.044715 * z * z);
    return 0.5 * (1 + t) + 0.5 * z * sech2 * dInner;
  }
  return 1;
}

function softmaxVec(logits: number[]): number[] {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-40, Math.min(40, v - maxL))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

function sigmoidScalar(z: number): number {
  const c = Math.max(-35, Math.min(35, z));
  return 1 / (1 + Math.exp(-c));
}

// --- Forward & Backward Execution ---
interface LayerCache {
  kind: SerializedLayer["kind"];
  x: number[][];
  z?: number[][];
  a?: number[][];
  // Batch norm cache
  xHat?: number[][];
  invStd?: number[];
  // Dropout cache
  mask?: number[][];
}

function forwardPass(
  layers: SerializedLayer[],
  inputs: number[][],
  isTraining: boolean,
  rng: () => number
): { outputs: number[][]; caches: LayerCache[] } {
  let current = inputs;
  const caches: LayerCache[] = [];

  for (const layer of layers) {
    if (layer.kind === "linear") {
      const { inDim, outDim, weights, biases, activation } = layer;
      const batchLen = current.length;
      const zMat = new Array<number[]>(batchLen);
      const aMat = new Array<number[]>(batchLen);

      for (let b = 0; b < batchLen; b++) {
        const row = current[b];
        const zRow = new Array<number>(outDim);
        const aRow = new Array<number>(outDim);
        for (let o = 0; o < outDim; o++) {
          let sum = biases[o];
          const offset = o * inDim;
          for (let i = 0; i < inDim; i++) {
            sum += weights[offset + i] * row[i];
          }
          zRow[o] = sum;
        }
        if (activation === "softmax") {
          const sm = softmaxVec(zRow);
          for (let o = 0; o < outDim; o++) aRow[o] = sm[o];
        } else {
          for (let o = 0; o < outDim; o++) aRow[o] = applyActivation(zRow[o], activation);
        }
        zMat[b] = zRow;
        aMat[b] = aRow;
      }

      caches.push({ kind: "linear", x: current, z: zMat, a: aMat });
      current = aMat;
    } else if (layer.kind === "batch_norm") {
      const { dim, gamma, beta, runningMean, runningVar } = layer;
      const batchLen = current.length;
      const eps = 1e-5;
      const momentum = 0.1;
      const outMat = Array.from({ length: batchLen }, () => new Array<number>(dim));
      const xHatMat = Array.from({ length: batchLen }, () => new Array<number>(dim));
      const invStd = new Array<number>(dim);

      if (isTraining && batchLen > 1) {
        for (let d = 0; d < dim; d++) {
          let mean = 0;
          for (let b = 0; b < batchLen; b++) mean += current[b][d];
          mean /= batchLen;

          let varSum = 0;
          for (let b = 0; b < batchLen; b++) {
            const diff = current[b][d] - mean;
            varSum += diff * diff;
          }
          const variance = varSum / batchLen;
          const inv = 1 / Math.sqrt(variance + eps);
          invStd[d] = inv;

          runningMean[d] = (1 - momentum) * runningMean[d] + momentum * mean;
          runningVar[d] = (1 - momentum) * runningVar[d] + momentum * variance;

          for (let b = 0; b < batchLen; b++) {
            const xh = (current[b][d] - mean) * inv;
            xHatMat[b][d] = xh;
            outMat[b][d] = gamma[d] * xh + beta[d];
          }
        }
      } else {
        for (let d = 0; d < dim; d++) {
          const inv = 1 / Math.sqrt(runningVar[d] + eps);
          invStd[d] = inv;
          for (let b = 0; b < batchLen; b++) {
            const xh = (current[b][d] - runningMean[d]) * inv;
            xHatMat[b][d] = xh;
            outMat[b][d] = gamma[d] * xh + beta[d];
          }
        }
      }

      caches.push({ kind: "batch_norm", x: current, xHat: xHatMat, invStd });
      current = outMat;
    } else if (layer.kind === "dropout") {
      const keepProb = 1 - layer.rate;
      if (isTraining && layer.rate > 0 && keepProb > 0) {
        const scale = 1 / keepProb;
        const mask = current.map((row) => row.map(() => (rng() < keepProb ? scale : 0)));
        const outMat = current.map((row, b) => row.map((v, d) => v * mask[b][d]));
        caches.push({ kind: "dropout", x: current, mask });
        current = outMat;
      } else {
        caches.push({ kind: "dropout", x: current });
      }
    }
  }

  return { outputs: current, caches };
}

interface LayerGrads {
  dW?: number[];
  dB?: number[];
  dGamma?: number[];
  dBeta?: number[];
}

function backwardPass(
  layers: SerializedLayer[],
  caches: LayerCache[],
  dOutInitial: number[][]
): { grads: LayerGrads[]; dInput: number[][] } {
  const grads: LayerGrads[] = new Array(layers.length);
  let dCurr = dOutInitial;

  for (let idx = layers.length - 1; idx >= 0; idx--) {
    const layer = layers[idx];
    const cache = caches[idx];

    if (layer.kind === "linear") {
      const { inDim, outDim, weights, activation } = layer;
      const batchLen = dCurr.length;
      const xMat = cache.x;
      const zMat = cache.z!;
      const aMat = cache.a!;

      const dW = new Array<number>(outDim * inDim).fill(0);
      const dB = new Array<number>(outDim).fill(0);
      const dPrev = Array.from({ length: batchLen }, () => new Array<number>(inDim).fill(0));

      for (let b = 0; b < batchLen; b++) {
        const xRow = xMat[b];
        const zRow = zMat[b];
        const aRow = aMat[b];
        const dOutRow = dCurr[b];

        // Compute dZ
        const dZ = new Array<number>(outDim);
        if (activation === "softmax") {
          let dot = 0;
          for (let o = 0; o < outDim; o++) dot += dOutRow[o] * aRow[o];
          for (let o = 0; o < outDim; o++) dZ[o] = aRow[o] * (dOutRow[o] - dot);
        } else {
          for (let o = 0; o < outDim; o++) {
            dZ[o] = dOutRow[o] * activationDerivative(zRow[o], aRow[o], activation);
          }
        }

        for (let o = 0; o < outDim; o++) {
          const dz = dZ[o];
          dB[o] += dz;
          const offset = o * inDim;
          for (let i = 0; i < inDim; i++) {
            dW[offset + i] += dz * xRow[i];
            dPrev[b][i] += dz * weights[offset + i];
          }
        }
      }

      grads[idx] = { dW, dB };
      dCurr = dPrev;
    } else if (layer.kind === "batch_norm") {
      const { dim, gamma } = layer;
      const batchLen = dCurr.length;
      const xHat = cache.xHat!;
      const invStd = cache.invStd!;

      const dGamma = new Array<number>(dim).fill(0);
      const dBeta = new Array<number>(dim).fill(0);
      const dPrev = Array.from({ length: batchLen }, () => new Array<number>(dim).fill(0));

      if (batchLen > 1) {
        for (let d = 0; d < dim; d++) {
          let sumDy = 0;
          let sumDyXhat = 0;
          for (let b = 0; b < batchLen; b++) {
            const dy = dCurr[b][d];
            dBeta[d] += dy;
            dGamma[d] += dy * xHat[b][d];
            sumDy += dy;
            sumDyXhat += dy * xHat[b][d];
          }
          const scale = (gamma[d] * invStd[d]) / batchLen;
          for (let b = 0; b < batchLen; b++) {
            dPrev[b][d] = scale * (batchLen * dCurr[b][d] - sumDy - xHat[b][d] * sumDyXhat);
          }
        }
      } else {
        for (let d = 0; d < dim; d++) {
          dBeta[d] = dCurr[0][d];
          dGamma[d] = dCurr[0][d] * xHat[0][d];
          dPrev[0][d] = dCurr[0][d] * gamma[d] * invStd[d];
        }
      }

      grads[idx] = { dGamma, dBeta };
      dCurr = dPrev;
    } else if (layer.kind === "dropout") {
      grads[idx] = {};
      if (cache.mask) {
        const mask = cache.mask;
        dCurr = dCurr.map((row, b) => row.map((v, d) => v * mask[b][d]));
      }
    }
  }

  return { grads, dInput: dCurr };
}

// --- Optimizer State ---
interface OptimizerState {
  step: number;
  m: number[][];
  v: number[][];
}

function createOptimizerState(layers: SerializedLayer[]): OptimizerState {
  const m: number[][] = [];
  const v: number[][] = [];
  for (const l of layers) {
    if (l.kind === "linear") {
      m.push(new Array(l.weights.length).fill(0), new Array(l.biases.length).fill(0));
      v.push(new Array(l.weights.length).fill(0), new Array(l.biases.length).fill(0));
    } else if (l.kind === "batch_norm") {
      m.push(new Array(l.gamma.length).fill(0), new Array(l.beta.length).fill(0));
      v.push(new Array(l.gamma.length).fill(0), new Array(l.beta.length).fill(0));
    }
  }
  return { step: 0, m, v };
}

function applyOptimizerStep(
  layers: SerializedLayer[],
  grads: LayerGrads[],
  optState: OptimizerState,
  optName: NNOptimizer,
  lr: number
): void {
  optState.step += 1;
  const t = optState.step;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  // Compute global grad norm for safe clipping
  let sqNorm = 0;
  for (const g of grads) {
    if (g.dW) for (const val of g.dW) sqNorm += val * val;
    if (g.dB) for (const val of g.dB) sqNorm += val * val;
    if (g.dGamma) for (const val of g.dGamma) sqNorm += val * val;
    if (g.dBeta) for (const val of g.dBeta) sqNorm += val * val;
  }
  const gradNorm = Math.sqrt(sqNorm);
  const clipScale = gradNorm > 5.0 ? 5.0 / gradNorm : 1.0;

  let slot = 0;
  const updateArr = (params: number[], rawGrads: number[], weightDecay: number) => {
    const mArr = optState.m[slot];
    const vArr = optState.v[slot];
    slot += 1;

    for (let i = 0; i < params.length; i++) {
      const g = rawGrads[i] * clipScale;
      if (optName === "sgd") {
        mArr[i] = beta1 * mArr[i] + g;
        params[i] -= lr * mArr[i];
      } else if (optName === "rmsprop") {
        vArr[i] = 0.99 * vArr[i] + 0.01 * g * g;
        params[i] -= (lr * g) / (Math.sqrt(vArr[i]) + eps);
      } else {
        // adam or adamw
        if (weightDecay > 0) {
          params[i] -= lr * weightDecay * params[i];
        }
        mArr[i] = beta1 * mArr[i] + (1 - beta1) * g;
        vArr[i] = beta2 * vArr[i] + (1 - beta2) * g * g;
        const mHat = mArr[i] / (1 - Math.pow(beta1, t));
        const vHat = vArr[i] / (1 - Math.pow(beta2, t));
        params[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
      }
    }
  };

  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    const g = grads[i];
    if (l.kind === "linear" && g.dW && g.dB) {
      updateArr(l.weights, g.dW, optName === "adamw" ? 1e-4 : 0);
      updateArr(l.biases, g.dB, 0);
    } else if (l.kind === "batch_norm" && g.dGamma && g.dBeta) {
      updateArr(l.gamma, g.dGamma, 0);
      updateArr(l.beta, g.dBeta, 0);
    }
  }
}

function computeLossAndGrad(
  outputs: number[][],
  targets: number[],
  taskType: NNTaskType,
  outputDim: number,
  lossFn: NNLossFunction
): { loss: number; dOut: number[][]; correct: number } {
  const n = outputs.length;
  let totalLoss = 0;
  let correct = 0;
  const dOut = Array.from({ length: n }, () => new Array<number>(outputDim).fill(0));

  for (let i = 0; i < n; i++) {
    const out = outputs[i];
    const y = targets[i];

    if (taskType === "regression") {
      const pred = out[0];
      const err = pred - y;
      if (lossFn === "mae") {
        totalLoss += Math.abs(err);
        dOut[i][0] = (err > 0 ? 1 : err < 0 ? -1 : 0) / n;
      } else {
        totalLoss += err * err;
        dOut[i][0] = (2 * err) / n;
      }
    } else if (outputDim === 1) {
      const p = sigmoidScalar(out[0]);
      const pClamp = Math.max(1e-7, Math.min(1 - 1e-7, p));
      totalLoss += -(y * Math.log(pClamp) + (1 - y) * Math.log(1 - pClamp));
      dOut[i][0] = (p - y) / n;
      if ((p >= 0.5 ? 1 : 0) === y) correct += 1;
    } else {
      const probs = softmaxVec(out);
      const yIdx = Math.max(0, Math.min(outputDim - 1, Math.round(y)));
      const pTrue = Math.max(1e-7, probs[yIdx]);
      totalLoss += -Math.log(pTrue);
      let bestC = 0;
      for (let c = 0; c < outputDim; c++) {
        dOut[i][c] = (probs[c] - (c === yIdx ? 1 : 0)) / n;
        if (probs[c] > probs[bestC]) bestC = c;
      }
      if (bestC === yIdx) correct += 1;
    }
  }

  return { loss: totalLoss / Math.max(1, n), dOut, correct };
}

function computeGradientImportance(
  layers: SerializedLayer[],
  XSample: number[][],
  prepState: NNPrepState,
  taskType: NNTaskType,
  outputDim: number,
  rng: () => number
): NNFeatureImportanceItem[] {
  const sample = XSample.slice(0, Math.min(128, XSample.length));
  if (sample.length === 0) return [];

  const { outputs, caches } = forwardPass(layers, sample, false, rng);
  const dOut = outputs.map((row) => {
    const grad = new Array<number>(outputDim).fill(0);
    if (taskType === "regression" || outputDim === 1) {
      grad[0] = 1;
    } else {
      let bestC = 0;
      for (let c = 1; c < outputDim; c++) {
        if (row[c] > row[bestC]) bestC = c;
      }
      grad[bestC] = 1;
    }
    return grad;
  });

  const { dInput } = backwardPass(layers, caches, dOut);
  const dim = prepState.expandedFeatureNames.length;
  const meanAbsGrad = new Array<number>(dim).fill(0);
  for (const row of dInput) {
    for (let d = 0; d < dim; d++) {
      meanAbsGrad[d] += Math.abs(row[d]);
    }
  }
  for (let d = 0; d < dim; d++) meanAbsGrad[d] /= sample.length;

  const agg = new Map<string, number>();
  for (const col of prepState.featureColumns) agg.set(col, 0);

  prepState.expandedFeatureNames.forEach((expName, idx) => {
    const base = expName.includes("=") && !prepState.featureColumns.includes(expName)
      ? expName.split("=")[0]
      : expName;
    agg.set(base, (agg.get(base) ?? 0) + meanAbsGrad[idx]);
  });

  const total = Array.from(agg.values()).reduce((a, b) => a + b, 0) || 1;
  return Array.from(agg.entries())
    .map(([feature, val]) => ({
      feature,
      importance: Number((val / total).toFixed(4)),
      method: "gradient_input" as const,
    }))
    .sort((a, b) => b.importance - a.importance);
}

// --- Async Job Management ---
export interface NodeNNJob {
  id: string;
  emitter: EventEmitter;
  paused: boolean;
  cancelled: boolean;
  done: boolean;
  events: Record<string, unknown>[];
}

const NODE_JOBS = new Map<string, NodeNNJob>();

export function getNodeNNJob(jobId: string): NodeNNJob | undefined {
  return NODE_JOBS.get(jobId);
}

export function pauseNodeNNJob(jobId: string): boolean {
  const job = NODE_JOBS.get(jobId);
  if (!job) return false;
  job.paused = true;
  return true;
}

export function resumeNodeNNJob(jobId: string): boolean {
  const job = NODE_JOBS.get(jobId);
  if (!job) return false;
  job.paused = false;
  return true;
}

export function cancelNodeNNJob(jobId: string): boolean {
  const job = NODE_JOBS.get(jobId);
  if (!job) return false;
  job.cancelled = true;
  job.paused = false;
  return true;
}

function cloneLayers(layers: SerializedLayer[]): SerializedLayer[] {
  return JSON.parse(JSON.stringify(layers)) as SerializedLayer[];
}

export function runNodeTrainingJob(
  jobId: string,
  rows: DataRow[],
  config: NNTrainingConfig,
  onFinished?: (outcome: { status: string; result?: NNTrainingResult; error?: string }) => void
): NodeNNJob {
  const emitter = new EventEmitter();
  const job: NodeNNJob = {
    id: jobId,
    emitter,
    paused: false,
    cancelled: false,
    done: false,
    events: [],
  };
  NODE_JOBS.set(jobId, job);

  const emit = (payload: Record<string, unknown>) => {
    job.events.push(payload);
    emitter.emit("event", payload);
  };

  setImmediate(async () => {
    const startTime = Date.now();
    try {
      emit({ type: "status", status: "preparing" });
      const rng = createRng(config.randomSeed);
      const prep = fitAndTransformNN(rows, config);
      const inputDim = prep.prepState.expandedFeatureNames.length;
      const outputDim =
        config.taskType === "regression"
          ? 1
          : config.lossFunction === "binary_crossentropy" && prep.classLabels.length === 2
          ? 1
          : prep.classLabels.length;

      let layers = buildSerializedLayers(config.layers, inputDim, outputDim, config.taskType, rng);
      const totalParameters = countParamsFromBuilt(layers);
      const optState = createOptimizerState(layers);

      emit({
        type: "status",
        status: "training",
        device: "cpu",
        totalParameters,
      });

      const batchSize = Math.min(prep.XTrain.length, Math.max(1, config.batchSize));
      const history: NNEpochMetric[] = [];
      let bestValLoss = Number.POSITIVE_INFINITY;
      let bestLayers = cloneLayers(layers);
      let noImprove = 0;

      for (let epoch = 1; epoch <= config.epochs; epoch++) {
        while (job.paused && !job.cancelled) {
          emit({ type: "status", status: "paused" });
          await new Promise((r) => setTimeout(r, 150));
          if (!job.paused && !job.cancelled) {
            emit({ type: "status", status: "training", device: "cpu", totalParameters });
          }
        }

        if (job.cancelled) {
          emit({ type: "status", status: "cancelled" });
          job.done = true;
          emit({ type: "_eof" });
          onFinished?.({ status: "cancelled" });
          return;
        }

        // Shuffle training indices for this epoch
        const trainIdx = prep.XTrain.map((_, i) => i);
        for (let i = trainIdx.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [trainIdx[i], trainIdx[j]] = [trainIdx[j], trainIdx[i]];
        }

        let epochLossSum = 0;
        let epochCorrect = 0;

        for (let start = 0; start < trainIdx.length; start += batchSize) {
          const slice = trainIdx.slice(start, start + batchSize);
          const bx = slice.map((i) => prep.XTrain[i]);
          const by = slice.map((i) => prep.yTrain[i]);

          const { outputs, caches } = forwardPass(layers, bx, true, rng);
          const { loss, dOut, correct } = computeLossAndGrad(
            outputs,
            by,
            config.taskType,
            outputDim,
            config.lossFunction
          );
          epochLossSum += loss * slice.length;
          epochCorrect += correct;

          const { grads } = backwardPass(layers, caches, dOut);
          applyOptimizerStep(layers, grads, optState, config.optimizer, config.learningRate);
        }

        const trainLoss = epochLossSum / Math.max(1, prep.XTrain.length);
        const trainAcc =
          config.taskType === "classification" ? epochCorrect / Math.max(1, prep.XTrain.length) : undefined;

        const valPass = forwardPass(layers, prep.XVal, false, rng);
        const valEval = computeLossAndGrad(
          valPass.outputs,
          prep.yVal,
          config.taskType,
          outputDim,
          config.lossFunction
        );
        const valLoss = valEval.loss;
        const valAcc =
          config.taskType === "classification" ? valEval.correct / Math.max(1, prep.yVal.length) : undefined;

        const metric: NNEpochMetric = {
          epoch,
          trainLoss: Number(trainLoss.toFixed(6)),
          valLoss: Number(valLoss.toFixed(6)),
          learningRate: config.learningRate,
          elapsedMs: Date.now() - startTime,
          ...(trainAcc !== undefined && valAcc !== undefined
            ? {
                trainAcc: Number(trainAcc.toFixed(4)),
                valAcc: Number(valAcc.toFixed(4)),
              }
            : {}),
        };
        history.push(metric);
        emit({ type: "epoch", metric });

        if (valLoss < bestValLoss - 1e-6) {
          bestValLoss = valLoss;
          bestLayers = cloneLayers(layers);
          noImprove = 0;
        } else {
          noImprove += 1;
          if (config.earlyStopping && noImprove >= config.earlyStoppingPatience) {
            break;
          }
        }

        // Yield to event loop so SSE flushes & pause/cancel signals arrive promptly
        await new Promise((r) => setImmediate(r));
      }

      layers = bestLayers;

      // Test evaluation
      const testPass = forwardPass(layers, prep.XTest, false, rng);
      let metrics: EvaluationMetrics;
      let visuals: EvaluationVisualData;

      if (config.taskType === "regression") {
        const yPred = testPass.outputs.map((r) => r[0]);
        const ev = evaluateRegression(prep.yTest, yPred);
        metrics = ev.metrics;
        visuals = ev.visuals;
      } else {
        const probs = testPass.outputs.map((row) => {
          if (outputDim === 1) {
            const p1 = sigmoidScalar(row[0]);
            return [1 - p1, p1];
          }
          return softmaxVec(row);
        });
        const yPred = probs.map((pRow) => {
          let best = 0;
          for (let c = 1; c < pRow.length; c++) if (pRow[c] > pRow[best]) best = c;
          return best;
        });
        const ev = evaluateClassification(prep.yTest, yPred, probs, prep.classLabels);
        metrics = ev.metrics;
        visuals = ev.visuals;
      }

      const featureImportance = computeGradientImportance(
        layers,
        prep.XTrain,
        prep.prepState,
        config.taskType,
        outputDim,
        rng
      );
      visuals = { ...visuals, featureImportance };

      const tempArtifactId = `tmp_${jobId}`;
      const tempDir = safeResolveNnDir(tempArtifactId, true);
      fs.mkdirSync(tempDir, { recursive: true });

      const artifact: SavedNNArtifact = {
        format: "ml_studio_nn_v1",
        taskType: config.taskType,
        lossFunction: config.lossFunction,
        architecture: config.layers,
        resolvedInputDim: inputDim,
        resolvedOutputDim: outputDim,
        totalParameters,
        classLabels: prep.classLabels,
        preprocessing: prep.prepState,
        featureImportance,
        metrics,
        layers,
      };
      fs.writeFileSync(path.join(tempDir, "weights.json"), JSON.stringify(artifact), "utf8");

      const result: NNTrainingResult = {
        jobId,
        taskType: config.taskType,
        backendEngine: "node-cpu-engine",
        device: "cpu",
        metrics,
        visuals,
        history,
        featureImportance,
        resolvedInputDim: inputDim,
        resolvedOutputDim: outputDim,
        totalParameters,
        durationMs: Date.now() - startTime,
        tempArtifactId,
        classLabels: prep.classLabels,
        preprocessingSummary: prep.prepState,
      };

      emit({ type: "completed", result });
      job.done = true;
      emit({ type: "_eof" });
      onFinished?.({ status: "completed", result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Neural network training failed";
      emit({ type: "failed", error: msg });
      job.done = true;
      emit({ type: "_eof" });
      onFinished?.({ status: "failed", error: msg });
    }
  });

  return job;
}

export function promoteNodeTempArtifact(tempArtifactId: string, targetModelId: string): void {
  const srcDir = safeResolveNnDir(tempArtifactId, true);
  const srcFile = path.join(srcDir, "weights.json");
  if (!fs.existsSync(srcFile)) {
    throw new Error("Temporary trained weights not found on disk.");
  }
  const dstDir = safeResolveNnDir(targetModelId, false);
  fs.mkdirSync(dstDir, { recursive: true });
  fs.copyFileSync(srcFile, path.join(dstDir, "weights.json"));
}

export function writeImportedArtifactToDisk(targetModelId: string, artifact: SavedNNArtifact): void {
  if (artifact.format !== "ml_studio_nn_v1" || !Array.isArray(artifact.layers) || !artifact.preprocessing) {
    throw new Error("Invalid NN artifact schema.");
  }
  const dstDir = safeResolveNnDir(targetModelId, false);
  fs.mkdirSync(dstDir, { recursive: true });
  fs.writeFileSync(path.join(dstDir, "weights.json"), JSON.stringify(artifact), "utf8");
}

export function readArtifactFromDisk(modelRef: string): SavedNNArtifact | null {
  try {
    const isTemp = modelRef.startsWith("tmp_");
    const dir = safeResolveNnDir(modelRef, isTemp);
    const file = path.join(dir, "weights.json");
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as SavedNNArtifact;
  } catch {
    return null;
  }
}

export function deleteNodeArtifactFromDisk(modelRef: string): void {
  try {
    const dir = safeResolveNnDir(modelRef, false);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup issues
  }
}

export function predictWithNodeArtifact(
  modelRef: string,
  modelId: string,
  modelName: string,
  targetColumn: string,
  rows: DataRow[]
): NNPredictionResult[] {
  const t0 = performance.now();
  const artifact = readArtifactFromDisk(modelRef);
  if (!artifact) {
    throw new Error("Trained neural network weights file was not found on disk.");
  }

  const { X, notesPerRow, processedRows } = transformNNRows(rows, artifact.preprocessing);
  const rng = createRng(42);
  const { outputs } = forwardPass(artifact.layers, X, false, rng);
  const latencyMs = Math.max(1, Math.round(performance.now() - t0));

  return outputs.map((out, i) => {
    const notes = notesPerRow[i];
    if (artifact.taskType === "regression") {
      return {
        modelId,
        modelName,
        taskType: "regression",
        targetColumn,
        prediction: Number(out[0].toFixed(6)),
        confidence: null, // Strictly null for regression
        validInput: notes.length === 0,
        validationNotes: notes,
        processedFeatures: processedRows[i],
        featureImportance: artifact.featureImportance,
        metrics: artifact.metrics,
        backendEngine: "node-cpu-engine",
        device: "cpu",
        latencyMs,
      };
    }

    const probs =
      artifact.resolvedOutputDim === 1
        ? (() => {
            const p1 = sigmoidScalar(out[0]);
            return [1 - p1, p1];
          })()
        : softmaxVec(out);

    let bestIdx = 0;
    for (let c = 1; c < probs.length; c++) {
      if (probs[c] > probs[bestIdx]) bestIdx = c;
    }

    const probItems = artifact.classLabels
      .map((label, c) => ({ label, probability: Number((probs[c] ?? 0).toFixed(4)) }))
      .sort((a, b) => b.probability - a.probability);

    return {
      modelId,
      modelName,
      taskType: "classification",
      targetColumn,
      prediction: artifact.classLabels[bestIdx] ?? String(bestIdx),
      confidence: Number((probs[bestIdx] ?? 0).toFixed(4)),
      probabilities: probItems,
      validInput: notes.length === 0,
      validationNotes: notes,
      processedFeatures: processedRows[i],
      featureImportance: artifact.featureImportance,
      metrics: artifact.metrics,
      backendEngine: "node-cpu-engine",
      device: "cpu",
      latencyMs,
    };
  });
}
