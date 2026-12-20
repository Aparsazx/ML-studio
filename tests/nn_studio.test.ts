import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { initDatabase } from "../server/db.ts";
import { nnRouter } from "../server/nnRoutes.ts";
import {
  calculateArchitectureParameters,
  deleteNodeArtifactFromDisk,
  fitAndTransformNN,
  predictWithNodeArtifact,
  promoteNodeTempArtifact,
  readArtifactFromDisk,
  runNodeTrainingJob,
} from "../server/nnEngine.ts";
import { BENCHMARK_DATASETS } from "../src/data/benchmarks.ts";
import type { NNLayerSpec, NNTrainingConfig, NNTrainingResult } from "../src/types.ts";

function buildDefaultLayers(taskType: "classification" | "regression", outUnits: number): NNLayerSpec[] {
  return [
    { id: "l1", type: "input", units: 4, activation: "linear", dropoutRate: 0, batchNormEnabled: false },
    { id: "l2", type: "dense", units: 24, activation: "relu", dropoutRate: 0, batchNormEnabled: true },
    { id: "l3", type: "hidden", units: 12, activation: "tanh", dropoutRate: 0.1, batchNormEnabled: false },
    {
      id: "l4",
      type: "output",
      units: outUnits,
      activation: taskType === "regression" ? "linear" : "softmax",
      dropoutRate: 0,
      batchNormEnabled: false,
    },
  ];
}

function runTrainingAsync(rows: Record<string, string | number | boolean | null>[], config: NNTrainingConfig): Promise<NNTrainingResult> {
  return new Promise((resolve, reject) => {
    const jobId = `testjob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    runNodeTrainingJob(jobId, rows, config, (outcome) => {
      if (outcome.status === "completed" && outcome.result) resolve(outcome.result);
      else reject(new Error(outcome.error || `Unexpected status: ${outcome.status}`));
    });
  });
}

describe("Neural Network Studio Engine & API", () => {
  const createdModelIds: string[] = [];
  let server: Server | null = null;

  after(() => {
    for (const id of createdModelIds) {
      deleteNodeArtifactFromDisk(id);
    }
    server?.close();
  });

  it("calculates trainable parameter counts accurately for dense + batchnorm + output layers", () => {
    const layers = buildDefaultLayers("classification", 3);
    // Input 4 -> Dense 24 (4*24+24=120) + BN (2*24=48) -> Hidden 12 (24*12+12=300) -> Output 3 (12*3+3=39) = 507
    const { totalParameters, hasOutputLayer } = calculateArchitectureParameters(layers, 4, 3);
    assert.equal(hasOutputLayer, true);
    assert.equal(totalParameters, 507);
  });

  it("preprocesses mixed numeric + categorical features, imputes missing values, and splits train/val/test", () => {
    const housing = BENCHMARK_DATASETS[1].load();
    const config: NNTrainingConfig = {
      datasetId: "housing",
      taskType: "regression",
      featureColumns: ["area_sqft", "bedrooms", "neighborhood_tier"],
      targetColumn: "price_usd",
      layers: buildDefaultLayers("regression", 1),
      epochs: 5,
      batchSize: 16,
      learningRate: 0.01,
      optimizer: "adam",
      lossFunction: "mse",
      validationSplit: 0.15,
      earlyStopping: false,
      earlyStoppingPatience: 5,
      randomSeed: 42,
      preprocessing: { missingStrategy: "median", scalingStrategy: "standard", testSplit: 0.2 },
    };

    const prep = fitAndTransformNN(housing.rows, config);
    assert.ok(prep.XTrain.length > 0 && prep.XVal.length >= 2 && prep.XTest.length >= 2);
    assert.ok(prep.prepState.expandedFeatureNames.length >= 3);
    assert.equal(prep.prepState.isNumericCol.area_sqft, true);
    assert.equal(prep.prepState.isNumericCol.neighborhood_tier, false);
  });

  it("trains real classification NN, saves weights to disk, and produces classification predictions with confidence", async () => {
    const iris = BENCHMARK_DATASETS[0].load();
    const config: NNTrainingConfig = {
      datasetId: "iris",
      datasetName: "Iris",
      taskType: "classification",
      featureColumns: ["sepal_length", "sepal_width", "petal_length", "petal_width"],
      targetColumn: "species",
      layers: buildDefaultLayers("classification", 3),
      epochs: 35,
      batchSize: 16,
      learningRate: 0.015,
      optimizer: "adam",
      lossFunction: "categorical_crossentropy",
      validationSplit: 0.15,
      earlyStopping: false,
      earlyStoppingPatience: 10,
      randomSeed: 42,
      preprocessing: { missingStrategy: "median", scalingStrategy: "standard", testSplit: 0.2 },
    };

    const result = await runTrainingAsync(iris.rows, config);
    assert.ok(result.history.length === 35);
    assert.ok((result.metrics.accuracy ?? 0) >= 0.75, `Expected accuracy >= 0.75, got ${result.metrics.accuracy}`);
    assert.ok(result.featureImportance.length === 4);
    assert.ok(result.visuals.confusionMatrix?.labels.length === 3);

    const modelId = `nnmdl_test_clf_${Date.now().toString(36)}`;
    createdModelIds.push(modelId);
    promoteNodeTempArtifact(result.tempArtifactId, modelId);
    const artifact = readArtifactFromDisk(modelId);
    assert.ok(artifact !== null);

    const preds = predictWithNodeArtifact(modelId, modelId, "Iris NN", "species", [iris.rows[0]]);
    assert.equal(preds.length, 1);
    assert.equal(typeof preds[0].prediction, "string");
    assert.ok(preds[0].confidence !== null && preds[0].confidence > 0 && preds[0].confidence <= 1);
    const probSum = (preds[0].probabilities || []).reduce((s, p) => s + p.probability, 0);
    assert.ok(Math.abs(probSum - 1) < 0.02);
  });

  it("trains real regression NN and strictly enforces confidence === null on predictions", async () => {
    const housing = BENCHMARK_DATASETS[1].load();
    const config: NNTrainingConfig = {
      datasetId: "housing",
      datasetName: "Housing",
      taskType: "regression",
      featureColumns: ["area_sqft", "bedrooms", "bathrooms", "age_years", "distance_city_km"],
      targetColumn: "price_usd",
      layers: [
        { id: "i", type: "input", units: 5, activation: "linear", dropoutRate: 0, batchNormEnabled: false },
        { id: "d1", type: "dense", units: 32, activation: "relu", dropoutRate: 0, batchNormEnabled: false },
        { id: "o", type: "output", units: 1, activation: "linear", dropoutRate: 0, batchNormEnabled: false },
      ],
      epochs: 40,
      batchSize: 16,
      learningRate: 0.05,
      optimizer: "adam",
      lossFunction: "mse",
      validationSplit: 0.15,
      earlyStopping: false,
      earlyStoppingPatience: 10,
      randomSeed: 7,
      preprocessing: { missingStrategy: "median", scalingStrategy: "standard", testSplit: 0.2 },
    };

    const result = await runTrainingAsync(housing.rows, config);
    assert.ok(result.metrics.rmse !== undefined && result.metrics.mae !== undefined);
    assert.ok(result.history[result.history.length - 1].trainLoss < result.history[0].trainLoss);

    const modelId = `nnmdl_test_reg_${Date.now().toString(36)}`;
    createdModelIds.push(modelId);
    promoteNodeTempArtifact(result.tempArtifactId, modelId);

    const preds = predictWithNodeArtifact(modelId, modelId, "Housing NN", "price_usd", [
      { area_sqft: 2100, bedrooms: 3, bathrooms: 2, age_years: 6, distance_city_km: 4 },
    ]);
    assert.equal(preds.length, 1);
    assert.equal(typeof preds[0].prediction, "number");
    assert.equal(preds[0].confidence, null);
  });

  it("exposes working Express /api/nn endpoints for health, training stream, saving, predicting, and AI Model Chat", async () => {
    initDatabase();
    const app = express();
    app.use(express.json({ limit: "10mb" }));
    app.use("/api/nn", nnRouter);

    const activeServer = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    server = activeServer;
    const addr = activeServer.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}/api/nn`;

    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { activeBackend: string; device: string };
    assert.ok(health.activeBackend === "node-cpu-engine" || health.activeBackend === "pytorch-fastapi");

    // 2. Reject invalid training request
    const badTrain = await fetch(`${baseUrl}/train`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: "proj_default", config: { featureColumns: [], targetColumn: "" } }),
    });
    assert.equal(badTrain.status, 400);

    // 3. Start training & read SSE stream
    const iris = BENCHMARK_DATASETS[0].load();
    const trainRes = await fetch(`${baseUrl}/train`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: "proj_default",
        rows: iris.rows,
        config: {
          datasetId: "ds_test_iris",
          datasetName: "Iris",
          taskType: "classification",
          featureColumns: ["sepal_length", "sepal_width", "petal_length", "petal_width"],
          targetColumn: "species",
          layers: buildDefaultLayers("classification", 3),
          epochs: 15,
          batchSize: 16,
          learningRate: 0.02,
          optimizer: "adam",
          lossFunction: "categorical_crossentropy",
          validationSplit: 0.15,
          earlyStopping: false,
          earlyStoppingPatience: 5,
          randomSeed: 42,
          preprocessing: { missingStrategy: "median", scalingStrategy: "standard", testSplit: 0.2 },
        },
      }),
    });
    const trainJson = (await trainRes.json()) as { jobId?: string; error?: string };
    assert.equal(trainRes.status, 202, `Expected 202, got ${trainRes.status}: ${trainJson.error}`);
    const jobId = trainJson.jobId!;

    const streamRes = await fetch(`${baseUrl}/train/${jobId}/stream`);
    const streamText = await streamRes.text();
    const lines = streamText
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => JSON.parse(l.slice(5).trim()) as { type: string; result?: NNTrainingResult });
    const completedEv = lines.find((e) => e.type === "completed");
    assert.ok(completedEv?.result, "SSE stream must emit completed result");

    // 4. Save model to SQLite + disk
    const saveRes = await fetch(`${baseUrl}/models`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: "proj_default",
        name: "API Test Iris NN",
        config: {
          datasetId: "ds_test_iris",
          datasetName: "Iris",
          taskType: "classification",
          featureColumns: ["sepal_length", "sepal_width", "petal_length", "petal_width"],
          targetColumn: "species",
          layers: buildDefaultLayers("classification", 3),
          epochs: 15,
          batchSize: 16,
          learningRate: 0.02,
          optimizer: "adam",
          lossFunction: "categorical_crossentropy",
          validationSplit: 0.15,
          earlyStopping: false,
          earlyStoppingPatience: 5,
          randomSeed: 42,
          preprocessing: { missingStrategy: "median", scalingStrategy: "standard", testSplit: 0.2 },
        },
        trainingResult: completedEv.result,
      }),
    });
    assert.equal(saveRes.status, 201);
    const savedModel = (await saveRes.json()) as { id: string; model_file_ref?: string };
    assert.equal(savedModel.model_file_ref, undefined, "Internal file ref must never leak to frontend");
    createdModelIds.push(savedModel.id);

    // 5. Predict via HTTP
    const predRes = await fetch(`${baseUrl}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: savedModel.id,
        input: { sepal_length: 5.1, sepal_width: 3.5, petal_length: 1.4, petal_width: 0.2 },
      }),
    });
    assert.equal(predRes.status, 200);
    const predJson = (await predRes.json()) as { predictions: { prediction: string; confidence: number }[] };
    assert.equal(typeof predJson.predictions[0].prediction, "string");
    assert.ok(predJson.predictions[0].confidence > 0);

    // 6. Chat Mode A (Prediction from text) & Mode B (Grounded explanation)
    const chatPredRes = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: "proj_default",
        modelId: savedModel.id,
        mode: "prediction",
        message: "sepal_length=6.3, sepal_width=3.3, petal_length=6.0, petal_width=2.5",
        language: "en",
      }),
    });
    assert.equal(chatPredRes.status, 200);
    const chatPredData = (await chatPredRes.json()) as {
      assistantMessage: { meta: { predictionResult?: { prediction: string } } };
    };
    assert.ok(chatPredData.assistantMessage.meta.predictionResult?.prediction);

    const chatAssistRes = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: "proj_default",
        modelId: savedModel.id,
        mode: "assistant",
        message: "Which features are most important?",
        language: "en",
      }),
    });
    assert.equal(chatAssistRes.status, 200);

    // 7. Cleanup test model row from SQLite
    const delRes = await fetch(`${baseUrl}/models/${savedModel.id}`, { method: "DELETE" });
    assert.equal(delRes.status, 200);
  });
});
