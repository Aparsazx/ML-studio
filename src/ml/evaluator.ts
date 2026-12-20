import type { EvaluationMetrics, EvaluationVisualData, Language, ProblemType } from "../types.ts";

export function evaluateRegression(yTrue: number[], yPred: number[]): {
  metrics: EvaluationMetrics;
  visuals: Pick<EvaluationVisualData, "actualVsPredicted" | "residuals">;
} {
  const n = yTrue.length;
  if (n === 0) {
    return { metrics: { mae: 0, mse: 0, rmse: 0, r2: 0 }, visuals: { actualVsPredicted: [], residuals: [] } };
  }

  let absErr = 0;
  let sqErr = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    absErr += Math.abs(err);
    sqErr += err * err;
    sumY += yTrue[i];
  }
  const meanY = sumY / n;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    ssTot += (yTrue[i] - meanY) ** 2;
  }

  const mae = absErr / n;
  const mse = sqErr / n;
  const rmse = Math.sqrt(mse);
  const r2 = ssTot > 1e-12 ? 1 - sqErr / ssTot : 0;

  const actualVsPredicted = yTrue.slice(0, 250).map((actual, i) => ({
    actual: Number(actual.toFixed(4)),
    predicted: Number(yPred[i].toFixed(4)),
  }));
  const residuals = yTrue.slice(0, 250).map((actual, i) => ({
    predicted: Number(yPred[i].toFixed(4)),
    residual: Number((actual - yPred[i]).toFixed(4)),
  }));

  return {
    metrics: {
      mae: Number(mae.toFixed(4)),
      mse: Number(mse.toFixed(4)),
      rmse: Number(rmse.toFixed(4)),
      r2: Number(r2.toFixed(4)),
    },
    visuals: { actualVsPredicted, residuals },
  };
}

export function evaluateClassification(
  yTrueIdx: number[],
  yPredIdx: number[],
  probs: number[][],
  labels: string[]
): {
  metrics: EvaluationMetrics;
  visuals: Pick<EvaluationVisualData, "confusionMatrix" | "rocCurve" | "prCurve">;
} {
  const n = yTrueIdx.length;
  const k = labels.length;
  const matrix: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));

  let correct = 0;
  for (let i = 0; i < n; i++) {
    const t = yTrueIdx[i];
    const p = yPredIdx[i];
    if (t >= 0 && t < k && p >= 0 && p < k) {
      matrix[t][p]++;
      if (t === p) correct++;
    }
  }

  let precisionSum = 0;
  let recallSum = 0;
  let f1Sum = 0;
  let activeClasses = 0;

  for (let c = 0; c < k; c++) {
    const tp = matrix[c][c];
    let fp = 0;
    let fn = 0;
    for (let r = 0; r < k; r++) {
      if (r !== c) {
        fp += matrix[r][c];
        fn += matrix[c][r];
      }
    }
    const support = tp + fn;
    if (support === 0 && tp + fp === 0) continue;
    activeClasses++;
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    precisionSum += prec;
    recallSum += rec;
    f1Sum += f1;
  }

  const accuracy = n > 0 ? correct / n : 0;
  const precision = activeClasses > 0 ? precisionSum / activeClasses : 0;
  const recall = activeClasses > 0 ? recallSum / activeClasses : 0;
  const f1 = activeClasses > 0 ? f1Sum / activeClasses : 0;

  // Compute ROC and PR curves (for binary class 1, or macro-averaged OvR AUC)
  let rocAuc: number | undefined = undefined;
  let rocCurve: { fpr: number; tpr: number }[] | undefined = undefined;
  let prCurve: { recall: number; precision: number }[] | undefined = undefined;

  if (k === 2 && probs.length === n) {
    const pairs = yTrueIdx.map((t, i) => ({ score: probs[i][1] ?? 0.5, label: t === 1 ? 1 : 0 }));
    const posTotal = pairs.filter((p) => p.label === 1).length;
    const negTotal = pairs.length - posTotal;

    if (posTotal > 0 && negTotal > 0) {
      const sorted = [...pairs].sort((a, b) => b.score - a.score);
      const rocPts: { fpr: number; tpr: number }[] = [{ fpr: 0, tpr: 0 }];
      const prPts: { recall: number; precision: number }[] = [];
      let tp = 0;
      let fp = 0;
      let area = 0;
      let prevFpr = 0;
      let prevTpr = 0;

      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i].label === 1) tp++;
        else fp++;
        const tpr = tp / posTotal;
        const fpr = fp / negTotal;
        const prec = tp / (tp + fp);
        area += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
        prevFpr = fpr;
        prevTpr = tpr;
        if (i % Math.max(1, Math.floor(sorted.length / 40)) === 0 || i === sorted.length - 1) {
          rocPts.push({ fpr: Number(fpr.toFixed(4)), tpr: Number(tpr.toFixed(4)) });
          prPts.push({ recall: Number(tpr.toFixed(4)), precision: Number(prec.toFixed(4)) });
        }
      }
      rocAuc = Number(area.toFixed(4));
      rocCurve = rocPts;
      prCurve = prPts;
    }
  } else if (k > 2 && probs.length === n) {
    // Macro OvR ROC-AUC
    let aucSum = 0;
    let validClasses = 0;
    for (let c = 0; c < k; c++) {
      const pairs = yTrueIdx.map((t, i) => ({ score: probs[i][c] ?? 0, label: t === c ? 1 : 0 }));
      const posTotal = pairs.filter((p) => p.label === 1).length;
      const negTotal = pairs.length - posTotal;
      if (posTotal === 0 || negTotal === 0) continue;
      const sorted = [...pairs].sort((a, b) => b.score - a.score);
      let tp = 0;
      let fp = 0;
      let area = 0;
      let prevFpr = 0;
      let prevTpr = 0;
      for (const item of sorted) {
        if (item.label === 1) tp++;
        else fp++;
        const tpr = tp / posTotal;
        const fpr = fp / negTotal;
        area += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
        prevFpr = fpr;
        prevTpr = tpr;
      }
      aucSum += area;
      validClasses++;
    }
    if (validClasses > 0) rocAuc = Number((aucSum / validClasses).toFixed(4));
  }

  return {
    metrics: {
      accuracy: Number(accuracy.toFixed(4)),
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      rocAuc,
    },
    visuals: {
      confusionMatrix: { labels, matrix },
      rocCurve,
      prCurve,
    },
  };
}

function euclid(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function evaluateClustering(X: number[][], labels: number[]): EvaluationMetrics {
  const validIndices = labels.map((l, i) => (l >= 0 ? i : -1)).filter((i) => i >= 0);
  const noiseCount = labels.filter((l) => l === -1).length;
  const uniqueClusters = Array.from(new Set(validIndices.map((i) => labels[i])));
  const k = uniqueClusters.length;

  if (k < 2 || validIndices.length <= k) {
    return {
      silhouetteScore: 0,
      daviesBouldin: 0,
      calinskiHarabasz: 0,
      nClusters: k,
      noiseCount,
    };
  }

  // Subsample for O(N^2) Silhouette if dataset > 400 rows to stay instant
  const sampleIdx = validIndices.length > 400 ? validIndices.filter((_, idx) => idx % Math.ceil(validIndices.length / 400) === 0) : validIndices;
  let silSum = 0;

  for (const i of sampleIdx) {
    const ci = labels[i];
    const clusterSums = new Map<number, { sum: number; count: number }>();
    for (const j of sampleIdx) {
      if (i === j) continue;
      const cj = labels[j];
      const d = euclid(X[i], X[j]);
      const entry = clusterSums.get(cj) ?? { sum: 0, count: 0 };
      entry.sum += d;
      entry.count++;
      clusterSums.set(cj, entry);
    }

    const same = clusterSums.get(ci);
    const a = same && same.count > 0 ? same.sum / same.count : 0;
    let b = Infinity;
    for (const [cj, entry] of clusterSums.entries()) {
      if (cj === ci || entry.count === 0) continue;
      const meanDist = entry.sum / entry.count;
      if (meanDist < b) b = meanDist;
    }
    if (!Number.isFinite(b)) b = 0;
    const denom = Math.max(a, b);
    silSum += denom > 0 ? (b - a) / denom : 0;
  }
  const silhouetteScore = silSum / sampleIdx.length;

  // Centroids & scatter for Davies-Bouldin & Calinski-Harabasz
  const dim = X[0]?.length ?? 0;
  const centroids = new Map<number, number[]>();
  const clusterPoints = new Map<number, number[][]>();
  const globalMean = new Array(dim).fill(0);

  for (const i of validIndices) {
    const c = labels[i];
    const pts = clusterPoints.get(c) ?? [];
    pts.push(X[i]);
    clusterPoints.set(c, pts);
    for (let d = 0; d < dim; d++) globalMean[d] += X[i][d];
  }
  for (let d = 0; d < dim; d++) globalMean[d] /= validIndices.length;

  const scatters = new Map<number, number>();
  for (const c of uniqueClusters) {
    const pts = clusterPoints.get(c)!;
    const cent = new Array(dim).fill(0);
    for (const p of pts) {
      for (let d = 0; d < dim; d++) cent[d] += p[d];
    }
    for (let d = 0; d < dim; d++) cent[d] /= pts.length;
    centroids.set(c, cent);

    let s = 0;
    for (const p of pts) s += euclid(p, cent);
    scatters.set(c, s / pts.length);
  }

  // Davies-Bouldin Index
  let dbSum = 0;
  for (const i of uniqueClusters) {
    let maxRatio = 0;
    for (const j of uniqueClusters) {
      if (i === j) continue;
      const dist = euclid(centroids.get(i)!, centroids.get(j)!);
      const ratio = dist > 1e-12 ? ((scatters.get(i)! + scatters.get(j)!) / dist) : 0;
      if (ratio > maxRatio) maxRatio = ratio;
    }
    dbSum += maxRatio;
  }
  const daviesBouldin = dbSum / k;

  // Calinski-Harabasz Score
  let bcss = 0;
  let wcss = 0;
  for (const c of uniqueClusters) {
    const pts = clusterPoints.get(c)!;
    const cent = centroids.get(c)!;
    bcss += pts.length * euclid(cent, globalMean) ** 2;
    for (const p of pts) {
      wcss += euclid(p, cent) ** 2;
    }
  }
  const calinskiHarabasz = wcss > 1e-12 ? (bcss / (k - 1)) / (wcss / (validIndices.length - k)) : 0;

  return {
    silhouetteScore: Number(silhouetteScore.toFixed(4)),
    daviesBouldin: Number(daviesBouldin.toFixed(4)),
    calinskiHarabasz: Number(calinskiHarabasz.toFixed(2)),
    nClusters: k,
    noiseCount,
  };
}

export function explainEvaluation(problemType: ProblemType, metrics: EvaluationMetrics, lang: Language): string[] {
  const insights: string[] = [];

  if (problemType === "regression") {
    const r2 = metrics.r2 ?? 0;
    if (lang === "fa") {
      if (r2 >= 0.85) insights.push(`امتیاز R² برابر ${r2.toFixed(3)} نشان‌دهنده برازش بسیار قوی مدل به واریانس داده‌ها است.`);
      else if (r2 >= 0.6) insights.push(`امتیاز R² برابر ${r2.toFixed(3)} دقت متوسط رو به بالا را نشان می‌دهد؛ مهندسی ویژگی می‌تواند عملکرد را بهبود دهد.`);
      else insights.push(`امتیاز R² برابر ${r2.toFixed(3)} نشان می‌دهد مدل هنوز بخش زیادی از تغییرات هدف را توضیح نمی‌دهد.`);
      if (metrics.rmse !== undefined && metrics.mae !== undefined) {
        insights.push(`خطای ریشه میانگین مربعات (${metrics.rmse.toFixed(3)}) نسبت به MAE (${metrics.mae.toFixed(3)}) حساسیت خطاهای بزرگ را نشان می‌دهد.`);
      }
    } else {
      if (r2 >= 0.85) insights.push(`Strong fit: R² of ${r2.toFixed(3)} explains ${(r2 * 100).toFixed(1)}% of target variance on unseen test data.`);
      else if (r2 >= 0.6) insights.push(`Moderate fit: R² of ${r2.toFixed(3)} captures major patterns, though additional feature engineering or non-linear tuning may help.`);
      else insights.push(`Weak fit: R² of ${r2.toFixed(3)} suggests the selected features or linear assumptions do not yet capture the target well.`);
      if (metrics.rmse !== undefined && metrics.mae !== undefined) {
        const ratio = metrics.mae > 0 ? metrics.rmse / metrics.mae : 1;
        if (ratio > 1.35) {
          insights.push(`RMSE (${metrics.rmse.toFixed(3)}) is noticeably higher than MAE (${metrics.mae.toFixed(3)}), indicating a few larger prediction errors or outliers.`);
        } else {
          insights.push(`Errors are fairly uniform across samples (MAE ${metrics.mae.toFixed(3)}, RMSE ${metrics.rmse.toFixed(3)}).`);
        }
      }
    }
  } else if (problemType === "classification") {
    const acc = metrics.accuracy ?? 0;
    const f1 = metrics.f1 ?? 0;
    if (lang === "fa") {
      insights.push(`دقت کلی (Accuracy) برابر ${(acc * 100).toFixed(1)}٪ و امتیاز متعادل F1 برابر ${(f1 * 100).toFixed(1)}٪ است.`);
      if (acc - f1 > 0.1) insights.push("اختلاف بین Accuracy و F1 می‌تواند نشانه نامتعادل بودن کلاس‌ها در دیتاست باشد.");
    } else {
      if (acc >= 0.88) insights.push(`High classification performance with ${(acc * 100).toFixed(1)}% accuracy and ${(f1 * 100).toFixed(1)}% macro F1 score.`);
      else if (acc >= 0.7) insights.push(`Solid baseline at ${(acc * 100).toFixed(1)}% accuracy. Inspect the confusion matrix to spot overlapping classes.`);
      else insights.push(`Low classification accuracy (${(acc * 100).toFixed(1)}%). Consider scaling features, handling imbalance, or trying an ensemble model.`);
      if (acc - f1 > 0.1) {
        insights.push("Noticeable gap between Accuracy and Macro F1 suggests class imbalance—review Recall per class.");
      }
    }
  } else {
    const sil = metrics.silhouetteScore ?? 0;
    if (lang === "fa") {
      insights.push(`${metrics.nClusters ?? 0} خوشه با امتیاز Silhouette برابر ${sil.toFixed(3)} شناسایی شد.`);
      if ((metrics.noiseCount ?? 0) > 0) insights.push(`${metrics.noiseCount} نمونه به‌عنوان نویز/پرت دسته‌بندی شدند.`);
    } else {
      if (sil >= 0.5) insights.push(`Well-separated clusters: Silhouette Score of ${sil.toFixed(3)} across ${metrics.nClusters ?? 0} clusters indicates cohesive grouping.`);
      else if (sil >= 0.25) insights.push(`Reasonable cluster structure (Silhouette ${sil.toFixed(3)}). Adjusting K or scaling features may sharpen boundaries.`);
      else insights.push(`Overlapping clusters (Silhouette ${sil.toFixed(3)}). Consider different feature subsets or adjusting cluster hyperparameters.`);
      if ((metrics.noiseCount ?? 0) > 0) {
        insights.push(`DBSCAN flagged ${metrics.noiseCount} sparse points as noise (-1).`);
      }
    }
  }

  return insights;
}
