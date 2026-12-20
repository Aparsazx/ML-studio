import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCsvOrTxt } from "../src/ml/importer.ts";
import { profileDataset } from "../src/ml/profiler.ts";
import { applyImputeMissing, applyRemoveDuplicates, applyScaleNumeric } from "../src/ml/cleaner.ts";
import { trainModel } from "../src/ml/trainer.ts";
import { hasExecutableArtifact, predictWithArtifact } from "../src/ml/predictor.ts";
import { generatePythonPipeline } from "../src/ml/codeGenerator.ts";
import { BENCHMARK_DATASETS } from "../src/data/benchmarks.ts";

describe("ML Studio AI Core Pipeline", () => {
  it("parses CSV, profiles numeric vs categorical stats properly, and detects missing values", () => {
    const csv = "area,tier,price\n1000,prime,300000\n1500,suburban,320000\n,prime,350000\n1000,prime,300000";
    const parsed = parseCsvOrTxt(csv, "sample.csv");
    assert.equal(parsed.rows.length, 4);
    assert.equal(parsed.columns.length, 3);

    const profile = profileDataset(parsed.columns, parsed.rows);
    assert.equal(profile.duplicateRows, 1);
    assert.equal(profile.totalMissing, 1);

    const areaCol = profile.columns.find((c) => c.name === "area");
    const tierCol = profile.columns.find((c) => c.name === "tier");
    assert.equal(areaCol?.inferredType, "numeric");
    assert.ok(areaCol?.mean !== undefined);
    assert.equal(tierCol?.inferredType, "categorical");
    assert.equal(tierCol?.mean, undefined); // Numeric stats never computed for categoricals
    assert.equal(tierCol?.mode, "prime");
  });

  it("cleans missing values, removes duplicates, and scales numeric columns", () => {
    const csv = "x,y\n10,100\n20,200\n,300\n10,100";
    const parsed = parseCsvOrTxt(csv, "clean.csv");
    const noDup = applyRemoveDuplicates(parsed.columns, parsed.rows);
    assert.equal(noDup.rowsAfter, 3);

    const imputed = applyImputeMissing(noDup.columns, noDup.rows, ["x"], "mean");
    assert.equal(imputed.rows[2].x, 15);

    const scaled = applyScaleNumeric(imputed.columns, imputed.rows, ["x"], "minmax");
    assert.equal(scaled.rows[0].x, 0);
    assert.equal(scaled.rows[1].x, 1);
  });

  it("trains real regression, classification, and clustering models with valid metrics", async () => {
    const iris = BENCHMARK_DATASETS[0].load();
    const clfResult = await trainModel(iris.rows, {
      datasetId: "iris",
      problemType: "classification",
      algorithm: "random_forest_classifier",
      targetColumn: "species",
      featureColumns: ["sepal_length", "sepal_width", "petal_length", "petal_width"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "train_test_split",
      cvFolds: 5,
      scaleFeatures: true,
      hyperparameters: { n_estimators: 15, max_depth: 6, min_samples_split: 2 },
    });
    assert.ok((clfResult.metrics.accuracy ?? 0) > 0.75);
    assert.equal(clfResult.metrics.r2, undefined);

    const housing = BENCHMARK_DATASETS[1].load();
    const regResult = await trainModel(housing.rows, {
      datasetId: "housing",
      problemType: "regression",
      algorithm: "ridge",
      targetColumn: "price_usd",
      featureColumns: ["area_sqft", "bedrooms", "bathrooms", "age_years", "distance_city_km", "neighborhood_tier"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "k_fold_cv",
      cvFolds: 3,
      scaleFeatures: true,
      hyperparameters: { alpha: 1.0 },
    });
    assert.ok((regResult.metrics.r2 ?? 0) > 0.7);
    assert.equal(regResult.metrics.cvScores?.length, 3);

    const segs = BENCHMARK_DATASETS[3].load();
    const cluResult = await trainModel(segs.rows, {
      datasetId: "segs",
      problemType: "clustering",
      algorithm: "kmeans",
      targetColumn: null,
      featureColumns: ["annual_income_k", "spending_score"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "train_test_split",
      cvFolds: 5,
      scaleFeatures: true,
      hyperparameters: { n_clusters: 5, max_iter: 100 },
    });
    assert.equal(cluResult.metrics.nClusters, 5);
    assert.ok((cluResult.metrics.silhouetteScore ?? 0) > 0.3);
  });

  it("generates valid Scikit-Learn Python pipeline code", () => {
    const code = generatePythonPipeline(null, {
      datasetId: "ds1",
      problemType: "classification",
      algorithm: "logistic_regression",
      targetColumn: "churned",
      featureColumns: ["tenure_months", "monthly_charge"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "k_fold_cv",
      cvFolds: 5,
      scaleFeatures: true,
      hyperparameters: { C: 1.0, max_iter: 300 },
    });
    assert.ok(code.includes("LogisticRegression"));
    assert.ok(code.includes("cross_val_score"));
    assert.ok(code.includes("StandardScaler"));
  });

  it("serializes trained artifacts and produces live inference predictions for regression, classification, and clustering", async () => {
    const iris = BENCHMARK_DATASETS[0].load();
    const clfResult = await trainModel(iris.rows, {
      datasetId: "iris",
      problemType: "classification",
      algorithm: "random_forest_classifier",
      targetColumn: "species",
      featureColumns: ["sepal_length", "sepal_width", "petal_length", "petal_width"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "train_test_split",
      cvFolds: 5,
      scaleFeatures: true,
      hyperparameters: { n_estimators: 12, max_depth: 6, min_samples_split: 2 },
    });
    assert.equal(hasExecutableArtifact(clfResult.artifact), true);
    const clfPreds = predictWithArtifact([iris.rows[0], iris.rows[60]], clfResult.artifact);
    assert.equal(clfPreds.length, 2);
    assert.ok(typeof clfPreds[0].prediction === "string");
    assert.ok((clfPreds[0].confidence ?? 0) > 0.3);

    const housing = BENCHMARK_DATASETS[1].load();
    const regResult = await trainModel(housing.rows, {
      datasetId: "housing",
      problemType: "regression",
      algorithm: "ridge",
      targetColumn: "price_usd",
      featureColumns: ["area_sqft", "bedrooms", "bathrooms", "age_years", "distance_city_km", "neighborhood_tier"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "train_test_split",
      cvFolds: 5,
      scaleFeatures: true,
      hyperparameters: { alpha: 1.0 },
    });
    assert.equal(hasExecutableArtifact(regResult.artifact), true);
    const regPreds = predictWithArtifact(
      [{ area_sqft: 2100, bedrooms: 3, bathrooms: 2, age_years: 8, distance_city_km: 5, neighborhood_tier: "prime" }],
      regResult.artifact
    );
    assert.equal(typeof regPreds[0].prediction, "number");
    assert.ok(Number(regPreds[0].prediction) > 0);

    const segs = BENCHMARK_DATASETS[3].load();
    const cluResult = await trainModel(segs.rows, {
      datasetId: "segs",
      problemType: "clustering",
      algorithm: "kmeans",
      targetColumn: null,
      featureColumns: ["annual_income_k", "spending_score"],
      testSize: 0.2,
      randomState: 42,
      validationStrategy: "train_test_split",
      cvFolds: 5,
      scaleFeatures: true,
      hyperparameters: { n_clusters: 4, max_iter: 100 },
    });
    const cluPreds = predictWithArtifact([{ annual_income_k: 75, spending_score: 82 }], cluResult.artifact);
    assert.ok((cluPreds[0].clusterId ?? -1) >= 0);
    assert.ok((cluPreds[0].clusterId ?? 99) < 4);
  });
});
