import type {
  DataRow,
  PredictionOutput,
  SerializedModelPayload,
  SerializedPreprocessing,
  TrainedArtifact,
} from "../types.ts";

interface CartNode {
  leafValue?: number;
  classProbs?: number[];
  featureIdx?: number;
  threshold?: number;
  left?: CartNode;
  right?: CartNode;
}

export function hasExecutableArtifact(artifact?: TrainedArtifact | null): boolean {
  return Boolean(artifact?.modelState?.preprocessing && artifact?.modelState?.modelPayload);
}

function rbfKernel(a: number[], b: number[], gamma: number): number {
  let sq = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sq += d * d;
  }
  return Math.exp(-gamma * sq);
}

function predictCartNode(node: CartNode, row: number[]): CartNode {
  if (node.featureIdx === undefined || node.threshold === undefined || !node.left || !node.right) {
    return node;
  }
  return row[node.featureIdx] <= node.threshold
    ? predictCartNode(node.left, row)
    : predictCartNode(node.right, row);
}

function parseNumericValue(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function encodeAndScaleRows(rows: DataRow[], prep: SerializedPreprocessing): number[][] {
  return rows.map((row) => {
    const raw: (number | null)[] = [];
    for (const col of prep.featureColumns) {
      const val = row[col];
      if (prep.isNumericCol[col]) {
        raw.push(parseNumericValue(val));
      } else {
        const cats = prep.categoricalMaps[col] ?? [];
        if (cats.length === 0) {
          raw.push(0);
        } else {
          const s = val !== null && val !== undefined ? String(val) : "";
          for (const c of cats) raw.push(s === c ? 1 : 0);
        }
      }
    }

    const imputed = raw.map((v, d) => (v !== null && Number.isFinite(v) ? v : (prep.medians[d] ?? 0)));
    if (!prep.scaleFeatures) return imputed;
    return imputed.map((v, d) => {
      const mean = prep.means[d] ?? 0;
      const std = prep.stds[d] ?? 1;
      return (v - mean) / (std > 1e-9 ? std : 1);
    });
  });
}

function softmaxScores(scores: number[], scale = 1): number[] {
  const maxS = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(Math.min(20, (s - maxS) * scale)));
  const sum = exps.reduce((a, v) => a + v, 0) || 1;
  return exps.map((e) => e / sum);
}

function predictSingleVector(
  x: number[],
  problemType: TrainedArtifact["problemType"],
  payload: SerializedModelPayload,
  classLabels: string[],
  rowIndex: number
): PredictionOutput {
  if (problemType === "regression") {
    let val = 0;
    if (payload.type === "linear") {
      val = payload.intercept + x.reduce((acc, v, j) => acc + v * (payload.weights[j] ?? 0), 0);
    } else if (payload.type === "svr_rbf") {
      for (let i = 0; i < payload.anchors.length; i++) {
        val += (payload.alpha[i] ?? 0) * rbfKernel(x, payload.anchors[i], payload.gamma);
      }
    } else if (payload.type === "tree") {
      val = predictCartNode(payload.tree as unknown as CartNode, x).leafValue ?? 0;
    } else if (payload.type === "forest") {
      const n = Math.max(1, payload.trees.length);
      let sum = 0;
      for (const t of payload.trees) {
        sum += predictCartNode(t as unknown as CartNode, x).leafValue ?? 0;
      }
      val = sum / n;
    }
    return {
      rowIndex,
      problemType,
      prediction: Number(val.toFixed(6)),
    };
  }

  if (problemType === "classification") {
    const nClasses = Math.max(1, classLabels.length);
    let probs = new Array(nClasses).fill(1 / nClasses);

    if (payload.type === "logistic") {
      const logits = payload.W.map((wc, c) => (payload.b[c] ?? 0) + wc.reduce((s, wj, j) => s + wj * (x[j] ?? 0), 0));
      probs = softmaxScores(logits, 1);
    } else if (payload.type === "tree") {
      probs = predictCartNode(payload.tree as unknown as CartNode, x).classProbs ?? probs;
    } else if (payload.type === "forest") {
      const accum = new Array(nClasses).fill(0);
      const n = Math.max(1, payload.trees.length);
      for (const t of payload.trees) {
        const p = predictCartNode(t as unknown as CartNode, x).classProbs ?? probs;
        for (let c = 0; c < nClasses; c++) accum[c] += p[c] ?? 0;
      }
      probs = accum.map((v) => v / n);
    } else if (payload.type === "knn") {
      const dists = payload.XTrain.map((tr, i) => {
        let dist = 0;
        for (let j = 0; j < x.length; j++) {
          const diff = (x[j] ?? 0) - (tr[j] ?? 0);
          dist += payload.metric === "manhattan" ? Math.abs(diff) : diff * diff;
        }
        return {
          dist: payload.metric === "manhattan" ? dist : Math.sqrt(dist),
          label: payload.yTrain[i] ?? 0,
        };
      });
      dists.sort((a, b) => a.dist - b.dist);
      const topK = dists.slice(0, Math.min(payload.k, dists.length));
      const counts = new Array(nClasses).fill(0);
      for (const item of topK) {
        if (item.label >= 0 && item.label < nClasses) counts[item.label]++;
      }
      probs = counts.map((c) => c / Math.max(1, topK.length));
    } else if (payload.type === "svm_linear") {
      const scores = payload.W.map((wc, c) => (payload.b[c] ?? 0) + wc.reduce((s, wj, j) => s + wj * (x[j] ?? 0), 0));
      probs = softmaxScores(scores, 1);
    } else if (payload.type === "svm_rbf") {
      const scores = payload.alphas.map((alpha) => {
        let s = 0;
        for (let i = 0; i < payload.anchors.length; i++) {
          s += (alpha[i] ?? 0) * rbfKernel(x, payload.anchors[i], payload.gamma);
        }
        return s;
      });
      probs = softmaxScores(scores, 2);
    } else if (payload.type === "naive_bayes") {
      const logProbs = new Array(nClasses).fill(-Infinity);
      for (let c = 0; c < nClasses; c++) {
        if ((payload.counts[c] ?? 0) === 0) continue;
        let lp = Math.log((payload.priors[c] ?? 1e-6) + 1e-12);
        for (let j = 0; j < x.length; j++) {
          const v = Math.max(payload.vars[c]?.[j] ?? 1, 1e-9);
          const mean = payload.means[c]?.[j] ?? 0;
          lp -= 0.5 * Math.log(2 * Math.PI * v) + ((x[j] - mean) ** 2) / (2 * v);
        }
        logProbs[c] = lp;
      }
      const maxLp = Math.max(...logProbs);
      const exps = logProbs.map((lp) => Math.exp(Math.max(-30, lp - maxLp)));
      const sum = exps.reduce((a, v) => a + v, 0) || 1;
      probs = exps.map((e) => e / sum);
    }

    const bestIdx = probs.indexOf(Math.max(...probs));
    const probabilities = classLabels
      .map((label, idx) => ({ label, probability: Number((probs[idx] ?? 0).toFixed(4)) }))
      .sort((a, b) => b.probability - a.probability);

    return {
      rowIndex,
      problemType,
      prediction: classLabels[bestIdx] ?? String(bestIdx),
      confidence: Number((probs[bestIdx] ?? 0).toFixed(4)),
      probabilities,
    };
  }

  // Clustering inference
  if (payload.type === "kmeans" || payload.type === "agglomerative") {
    let bestC = 0;
    let bestDist = Infinity;
    for (let c = 0; c < payload.centroids.length; c++) {
      const cent = payload.centroids[c];
      let sq = 0;
      for (let j = 0; j < x.length; j++) sq += ((x[j] ?? 0) - (cent[j] ?? 0)) ** 2;
      const dist = Math.sqrt(sq);
      if (dist < bestDist) {
        bestDist = dist;
        bestC = payload.type === "agglomerative" ? (payload.clusterIds[c] ?? c) : c;
      }
    }
    return {
      rowIndex,
      problemType,
      prediction: `Cluster ${bestC}`,
      clusterId: bestC,
      distance: Number(bestDist.toFixed(4)),
    };
  }

  if (payload.type === "dbscan") {
    let bestDist = Infinity;
    let bestCluster = -1;
    for (let i = 0; i < payload.corePoints.length; i++) {
      const pt = payload.corePoints[i];
      let sq = 0;
      for (let j = 0; j < x.length; j++) sq += ((x[j] ?? 0) - (pt[j] ?? 0)) ** 2;
      const dist = Math.sqrt(sq);
      if (dist < bestDist) {
        bestDist = dist;
        bestCluster = dist <= payload.eps ? payload.coreLabels[i] : -1;
      }
    }
    return {
      rowIndex,
      problemType,
      prediction: bestCluster === -1 ? "Noise (-1)" : `Cluster ${bestCluster}`,
      clusterId: bestCluster,
      distance: Number((Number.isFinite(bestDist) ? bestDist : 0).toFixed(4)),
    };
  }

  return {
    rowIndex,
    problemType,
    prediction: "Cluster 0",
    clusterId: 0,
  };
}

export function predictWithArtifact(rows: DataRow[], artifact: TrainedArtifact): PredictionOutput[] {
  const prep = artifact.modelState?.preprocessing;
  const payload = artifact.modelState?.modelPayload;
  if (!prep || !payload) {
    throw new Error("Model artifact does not contain trained weights. Please retrain the model first.");
  }

  const X = encodeAndScaleRows(rows, prep);
  const classLabels = Array.isArray(artifact.modelState.classLabels)
    ? artifact.modelState.classLabels.map(String)
    : [];

  return X.map((vec, idx) => predictSingleVector(vec, artifact.problemType, payload, classLabels, idx));
}
