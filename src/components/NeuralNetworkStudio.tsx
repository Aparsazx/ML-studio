import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Database,
  Layers,
  MessageSquareCode,
  Pause,
  Play,
  Plus,
  Save,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import type {
  DataRow,
  DatasetProfile,
  DatasetRecord,
  Language,
  NNActivation,
  NNEpochMetric,
  NNLayerSpec,
  NNLayerType,
  NNLossFunction,
  NNMissingStrategy,
  NNModelRecord,
  NNOptimizer,
  NNPredictionResult,
  NNScalingStrategy,
  NNTaskType,
  NNTrainingConfig,
  NNTrainingResult,
  NNTrainingStatus,
  NavSection,
} from "../types.ts";
import { parseDatasetFile, type ParsedDatasetResult } from "../ml/importer.ts";
import { BENCHMARK_DATASETS } from "../data/benchmarks.ts";

interface NeuralNetworkStudioProps {
  projectId: string;
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  nnModels: NNModelRecord[];
  loadedModelConfig: NNModelRecord | null;
  language: Language;
  onSelectDataset: (id: string) => Promise<void>;
  onImportParsedDataset: (parsed: ParsedDatasetResult) => Promise<void>;
  onNNModelSaved: (saved: NNModelRecord) => Promise<void>;
  onOpenChatWithModel: (modelId: string) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

type StudioTab = "architecture" | "dataset" | "training" | "evaluation" | "education";

interface EducationalConcept {
  id: string;
  titleEn: string;
  titleFa: string;
  summaryFa: string;
  summaryEn: string;
  analogyFa: string;
  formula?: string;
}

const EDUCATIONAL_CONCEPTS: EducationalConcept[] = [
  {
    id: "neuron",
    titleEn: "Neuron (Perceptron)",
    titleFa: "نورون (واحد محاسباتی)",
    summaryFa:
      "کوچک‌ترین واحد پردازش در شبکه عصبی است. هر نورون ورودی‌ها را می‌گیرد، در وزن‌هایشان ضرب می‌کند، یک مقدار بایاس اضافه می‌کند و نتیجه را از تابع فعال‌سازی عبور می‌دهد.",
    summaryEn:
      "The fundamental computing unit: takes inputs, multiplies by learned weights, adds a bias, and applies an activation function.",
    analogyFa: "مثال: مانند یک تصمیم‌گیرنده که به هر نشانه (مثل متراژ خانه یا تعداد اتاق) امتیاز اهمیت می‌دهد و جمع امتیاز را می‌سنجد.",
    formula: "y = f(Σ wᵢ · xᵢ + b)",
  },
  {
    id: "layers",
    titleEn: "Layers (Input / Hidden / Output)",
    titleFa: "لایه‌ها (ورودی، پنهان، خروجی)",
    summaryFa:
      "لایه ورودی ویژگی‌های خام داده را دریافت می‌کند. لایه‌های پنهان (Dense / Hidden) الگوهای غیرخطی و ترکیبی را می‌آموزند. لایه خروجی پاسخ نهایی (کلاس یا عدد پیوسته) را تولید می‌کند.",
    summaryEn:
      "Input layers receive features, hidden layers extract hierarchical patterns, and the output layer produces final predictions.",
    analogyFa: "مثال: در تشخیص قیمت خانه، لایه اول نسبت اتاق به متراژ را می‌فهمد و لایه‌های بعدی اثر محله را ترکیب می‌کنند.",
  },
  {
    id: "weights_biases",
    titleEn: "Weights & Biases",
    titleFa: "وزن‌ها و بایاس (Weights & Biases)",
    summaryFa:
      "وزن‌ها نشان می‌دهند هر ویژگی چقدر روی خروجی اثر دارد. بایاس یک مقدار ثابت است که آستانه فعال‌شدن نورون را جابه‌جا می‌کند تا مدل انعطاف‌پذیرتر شود.",
    summaryEn:
      "Weights control feature influence strength; biases shift the activation threshold independently of inputs.",
    analogyFa: "مثال: وزن مثل ضریب درس در معدل و بایاس مثل نمره پایه شروع است.",
  },
  {
    id: "activations",
    titleEn: "Activation Functions",
    titleFa: "توابع فعال‌سازی (ReLU, Sigmoid, Tanh, GELU, Softmax)",
    summaryFa:
      "بدون تابع فعال‌سازی، کل شبکه فقط یک معادله خطی ساده است! ReLU مقادیر منفی را صفر می‌کند و سریع است؛ Sigmoid خروجی را بین ۰ و ۱ می‌برد؛ Softmax احتمال چند کلاس را می‌سازد.",
    summaryEn:
      "Non-linear transformations enabling neural networks to model complex patterns instead of simple straight lines.",
    analogyFa: "مثال: Softmax خروجی‌ها را به درصد احتمال تبدیل می‌کند که جمعشان دقیقاً ۱۰۰٪ باشد.",
    formula: "ReLU(x) = max(0, x)  |  σ(x) = 1 / (1 + e⁻ˣ)",
  },
  {
    id: "forward_loss",
    titleEn: "Forward Propagation & Loss Function",
    titleFa: "انتشار رو به جلو و تابع خطا (Loss Function)",
    summaryFa:
      "در انتشار رو به جلو داده از ورودی تا خروجی عبور می‌کند تا پیش‌بینی ساخته شود. سپس تابع خطا (مثل MSE برای رگرسیون یا Cross-Entropy برای دسته‌بندی) فاصله پیش‌بینی با پاسخ واقعی را اندازه می‌گیرد.",
    summaryEn:
      "Forward pass computes predictions; the loss function quantifies how far predictions are from true targets.",
    analogyFa: "مثال: مثل نمره خطای تیراندازی نسبت به مرکز هدف؛ هرچه کمتر باشد یعنی مدل دقیق‌تر است.",
  },
  {
    id: "backprop_gd",
    titleEn: "Backpropagation & Gradient Descent",
    titleFa: "پس‌انتشار خطا و گرادیان کاهشی (Adam / SGD)",
    summaryFa:
      "پس‌انتشار از خروجی به عقب برمی‌گردد و با مشتق‌گیری زنجیره‌ای سهم هر وزن در خطا را محاسبه می‌کند. سپس گرادیان کاهشی (مثل Adam) وزن‌ها را در جهت کاهش خطا به‌روزرسانی می‌کند.",
    summaryEn:
      "Backpropagation computes gradients via chain rule; optimizers update weights downhill to minimize loss.",
    analogyFa: "مثال: مثل پایین آمدن از کوه در مه با برداشتن قدم‌هایی در جهت بیشترین شیب رو به پایین.",
    formula: "w ← w − η · ∂Loss / ∂w",
  },
  {
    id: "epochs",
    titleEn: "Epochs & Batch Size",
    titleFa: "ایپاک (Epoch) و اندازه دسته (Batch Size)",
    summaryFa:
      "یک Epoch یعنی کل داده‌های آموزش یک‌بار کامل توسط مدل دیده شوند. Batch Size یعنی در هر مرحله چند نمونه هم‌زمان برای به‌روزرسانی وزن‌ها پردازش شوند.",
    summaryEn:
      "One epoch is a full pass over training rows; batch size sets how many rows are processed before each weight update.",
    analogyFa: "مثال: مرور کل کتاب درسی در یک دور یعنی یک Epoch، و خواندن فصل‌به‌فصل یعنی Batch.",
  },
  {
    id: "overfitting",
    titleEn: "Overfitting vs Underfitting",
    titleFa: "بیش‌برازش (Overfitting) و کم‌برازش (Underfitting)",
    summaryFa:
      "اگر خطای آموزش خیلی کم شود ولی خطای اعتبارسنجی (Validation) بالا برود، مدل داده‌ها را حفظ کرده (Overfitting). Dropout، BatchNorm و Early Stopping از این مشکل جلوگیری می‌کنند.",
    summaryEn:
      "Overfitting memorizes training noise and hurts validation accuracy; Dropout and Early Stopping prevent it.",
    analogyFa: "مثال: دانش‌آموزی که فقط نمونه سؤال‌ها را حفظ کرده و در امتحان جدید دچار مشکل می‌شود.",
  },
];

const ACTIVATIONS: NNActivation[] = ["relu", "sigmoid", "tanh", "softmax", "linear", "gelu"];

function createLayer(partial: Partial<NNLayerSpec> & { type: NNLayerType }): NNLayerSpec {
  return {
    id: `lyr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    units: partial.units ?? 32,
    activation: partial.activation ?? "relu",
    dropoutRate: partial.dropoutRate ?? (partial.type === "dropout" ? 0.2 : 0),
    batchNormEnabled: partial.batchNormEnabled ?? false,
    ...partial,
  };
}

function defaultArchitectureForTask(taskType: NNTaskType, classCount = 2): NNLayerSpec[] {
  const outUnits = taskType === "regression" ? 1 : classCount === 2 ? 1 : classCount;
  const outAct: NNActivation =
    taskType === "regression" ? "linear" : classCount === 2 ? "sigmoid" : "softmax";

  return [
    createLayer({ id: "lyr_input", type: "input", units: 4, activation: "linear" }),
    createLayer({ id: "lyr_dense1", type: "dense", units: 64, activation: "relu", batchNormEnabled: true }),
    createLayer({ id: "lyr_drop1", type: "dropout", units: 64, activation: "linear", dropoutRate: 0.15 }),
    createLayer({ id: "lyr_dense2", type: "hidden", units: 32, activation: "relu" }),
    createLayer({ id: "lyr_output", type: "output", units: outUnits, activation: outAct }),
  ];
}

function estimateTotalParams(layers: NNLayerSpec[], inputDim: number, outputDim: number): number {
  let curr = Math.max(1, inputDim);
  let total = 0;
  let hasOutput = false;
  for (const l of layers) {
    if (l.type === "input") continue;
    if (l.type === "output") {
      hasOutput = true;
      total += curr * outputDim + outputDim;
      curr = outputDim;
    } else if (l.type === "dense" || l.type === "hidden") {
      const u = Math.max(1, l.units);
      total += curr * u + u;
      curr = u;
      if (l.batchNormEnabled) total += 2 * curr;
    } else if (l.type === "batch_norm") {
      total += 2 * curr;
    }
  }
  if (!hasOutput || curr !== outputDim) total += curr * outputDim + outputDim;
  return total;
}

// Crisp SVG Line Chart for Loss / Accuracy Curves
const MetricLineChart: React.FC<{
  title: string;
  series: { label: string; color: string; values: number[] }[];
  yLabel?: string;
}> = ({ title, series, yLabel }) => {
  const width = 460;
  const height = 210;
  const pad = { top: 18, right: 16, bottom: 28, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allVals = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const maxLen = Math.max(...series.map((s) => s.values.length), 1);

  if (allVals.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] h-[250px] flex flex-col items-center justify-center text-xs text-slate-400">
        {title} — Waiting for epoch metrics...
      </div>
    );
  }

  let minY = Math.min(...allVals);
  let maxY = Math.max(...allVals);
  if (Math.abs(maxY - minY) < 1e-6) {
    minY -= 0.1;
    maxY += 0.1;
  }
  const margin = (maxY - minY) * 0.08;
  minY -= margin;
  maxY += margin;

  const toX = (idx: number) =>
    pad.left + (maxLen <= 1 ? plotW / 2 : (idx / (maxLen - 1)) * plotW);
  const toY = (val: number) =>
    pad.top + plotH - ((val - minY) / (maxY - minY)) * plotH;

  return (
    <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-semibold text-slate-800 dark:text-[#EDF1F5]">{title}</div>
        <div className="flex items-center gap-3">
          {series.map((s) => (
            <div key={s.label} className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#98A4B0]">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + t * plotH;
          const val = maxY - t * (maxY - minY);
          return (
            <g key={t}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="#334155" strokeOpacity={0.22} strokeDasharray="3 3" />
              <text x={pad.left - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                {val.toFixed(3)}
              </text>
            </g>
          );
        })}
        {series.map((s) => {
          if (s.values.length === 0) return null;
          const d = s.values
            .map((v, idx) => `${idx === 0 ? "M" : "L"}${toX(idx).toFixed(1)},${toY(v).toFixed(1)}`)
            .join(" ");
          return (
            <g key={s.label}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" />
              {s.values.length <= 40 &&
                s.values.map((v, idx) => (
                  <circle key={idx} cx={toX(idx)} cy={toY(v)} r={2.3} fill={s.color} />
                ))}
            </g>
          );
        })}
        <text x={pad.left + plotW / 2} y={height - 4} textAnchor="middle" className="fill-slate-400 text-[10px]">
          Epoch (1 → {maxLen}) {yLabel ? `· ${yLabel}` : ""}
        </text>
      </svg>
    </div>
  );
};

export const NeuralNetworkStudio: React.FC<NeuralNetworkStudioProps> = ({
  projectId,
  datasets,
  activeDataset,
  profile,
  nnModels,
  loadedModelConfig,
  language,
  onSelectDataset,
  onImportParsedDataset,
  onNNModelSaved,
  onOpenChatWithModel,
  onNavigate,
  onNotify,
}) => {
  const isFa = language === "fa";

  const [studioTab, setStudioTab] = useState<StudioTab>("architecture");
  const [beginnerMode, setBeginnerMode] = useState(true);
  const [backendHealth, setBackendHealth] = useState<{
    pythonAvailable: boolean;
    activeBackend: string;
    cudaAvailable: boolean;
    device: string;
    torchVersion: string | null;
  }>({
    pythonAvailable: false,
    activeBackend: "node-cpu-engine",
    cudaAvailable: false,
    device: "cpu",
    torchVersion: null,
  });

  // Dataset & Feature/Target Selection
  const [targetColumn, setTargetColumn] = useState<string>("");
  const [featureColumns, setFeatureColumns] = useState<string[]>([]);
  const [taskType, setTaskType] = useState<NNTaskType>("classification");
  const [missingStrategy, setMissingStrategy] = useState<NNMissingStrategy>("median");
  const [scalingStrategy, setScalingStrategy] = useState<NNScalingStrategy>("standard");
  const [testSplit, setTestSplit] = useState<number>(0.2);
  const [importBusy, setImportBusy] = useState(false);

  // Architecture & Training Hyperparameters
  const [layers, setLayers] = useState<NNLayerSpec[]>(() => defaultArchitectureForTask("classification", 3));
  const [epochs, setEpochs] = useState<number>(40);
  const [batchSize, setBatchSize] = useState<number>(32);
  const [learningRate, setLearningRate] = useState<number>(0.005);
  const [optimizer, setOptimizer] = useState<NNOptimizer>("adam");
  const [lossFunction, setLossFunction] = useState<NNLossFunction>("categorical_crossentropy");
  const [validationSplit, setValidationSplit] = useState<number>(0.15);
  const [earlyStopping, setEarlyStopping] = useState<boolean>(true);
  const [earlyStoppingPatience, setEarlyStoppingPatience] = useState<number>(10);
  const [randomSeed, setRandomSeed] = useState<number>(42);

  // Live Training State
  const [trainingStatus, setTrainingStatus] = useState<NNTrainingStatus>("waiting");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [epochHistory, setEpochHistory] = useState<NNEpochMetric[]>([]);
  const [trainingError, setTrainingError] = useState<string | null>(null);
  const [trainingResult, setTrainingResult] = useState<NNTrainingResult | null>(null);
  const [saveName, setSaveName] = useState<string>("");
  const [savingModel, setSavingModel] = useState<boolean>(false);
  const [savedModelId, setSavedModelId] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Quick Test Inference State
  const [testInputs, setTestInputs] = useState<Record<string, string>>({});
  const [testPrediction, setTestPrediction] = useState<NNPredictionResult | null>(null);
  const [predictBusy, setPredictBusy] = useState(false);

  // Probe NN Backend Engine Health
  useEffect(() => {
    fetch("/api/nn/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setBackendHealth(d);
      })
      .catch(() => {});
  }, []);

  // Load model config when navigated from Model Library
  useEffect(() => {
    if (!loadedModelConfig) return;
    setTaskType(loadedModelConfig.task_type);
    setLayers(loadedModelConfig.architecture);
    setFeatureColumns(loadedModelConfig.feature_columns);
    setTargetColumn(loadedModelConfig.target_column);
    if (loadedModelConfig.training_params) {
      const p = loadedModelConfig.training_params;
      if (p.epochs) setEpochs(p.epochs);
      if (p.batchSize) setBatchSize(p.batchSize);
      if (p.learningRate) setLearningRate(p.learningRate);
      if (p.optimizer) setOptimizer(p.optimizer);
      if (p.lossFunction) setLossFunction(p.lossFunction);
      if (p.validationSplit) setValidationSplit(p.validationSplit);
      if (p.preprocessing) {
        setMissingStrategy(p.preprocessing.missingStrategy);
        setScalingStrategy(p.preprocessing.scalingStrategy);
        setTestSplit(p.preprocessing.testSplit);
      }
    }
    setSavedModelId(loadedModelConfig.id);
    setStudioTab("architecture");
  }, [loadedModelConfig]);

  // Sync target & feature columns when activeDataset changes
  useEffect(() => {
    if (!activeDataset || !profile) return;
    const cols = activeDataset.columns;
    if (cols.length === 0) return;

    const lastCol = cols[cols.length - 1];
    const chosenTarget = targetColumn && cols.includes(targetColumn) ? targetColumn : lastCol;
    setTargetColumn(chosenTarget);
    setFeatureColumns(cols.filter((c) => c !== chosenTarget));

    const targetProf = profile.columns.find((c) => c.name === chosenTarget);
    if (targetProf) {
      const isReg = targetProf.inferredType === "numeric" && targetProf.uniqueCount > 15;
      const nextTask: NNTaskType = isReg ? "regression" : "classification";
      setTaskType(nextTask);
      const classCnt = isReg ? 1 : Math.max(2, targetProf.uniqueCount);
      setLossFunction(
        nextTask === "regression"
          ? "mse"
          : classCnt === 2
          ? "binary_crossentropy"
          : "categorical_crossentropy"
      );
      setLayers((prev) => {
        const next = [...prev];
        const outIdx = next.findIndex((l) => l.type === "output");
        if (outIdx >= 0) {
          next[outIdx] = {
            ...next[outIdx],
            units: nextTask === "regression" ? 1 : classCnt === 2 ? 1 : classCnt,
            activation: nextTask === "regression" ? "linear" : classCnt === 2 ? "sigmoid" : "softmax",
          };
        }
        return next;
      });
    }

    // Populate default quick test values from first row
    if (activeDataset.rows.length > 0) {
      const initTest: Record<string, string> = {};
      for (const c of cols) {
        if (c !== chosenTarget && activeDataset.rows[0][c] !== null && activeDataset.rows[0][c] !== undefined) {
          initTest[c] = String(activeDataset.rows[0][c]);
        }
      }
      setTestInputs(initTest);
    }
  }, [activeDataset?.id]);

  // Cleanup SSE on unmount
  useEffect(() => {
    return () => {
      eventSourceRef.current?.close();
    };
  }, []);

  const targetProfile = useMemo(
    () => profile?.columns.find((c) => c.name === targetColumn),
    [profile, targetColumn]
  );

  const detectedClassCount = useMemo(() => {
    if (taskType === "regression") return 1;
    if (!targetProfile) return 2;
    return Math.max(2, Math.min(50, targetProfile.uniqueCount));
  }, [taskType, targetProfile]);

  const resolvedOutputDim = useMemo(() => {
    if (taskType === "regression") return 1;
    return lossFunction === "binary_crossentropy" && detectedClassCount === 2 ? 1 : detectedClassCount;
  }, [taskType, lossFunction, detectedClassCount]);

  // Estimate encoded input dimension including one-hot columns
  const estimatedInputDim = useMemo(() => {
    if (!profile || featureColumns.length === 0) return Math.max(1, featureColumns.length);
    let dim = 0;
    for (const f of featureColumns) {
      const cp = profile.columns.find((c) => c.name === f);
      if (!cp || cp.inferredType === "numeric" || cp.inferredType === "boolean") dim += 1;
      else dim += Math.max(1, Math.min(24, cp.uniqueCount));
    }
    return Math.max(1, dim);
  }, [profile, featureColumns]);

  const totalParams = useMemo(
    () => estimateTotalParams(layers, estimatedInputDim, resolvedOutputDim),
    [layers, estimatedInputDim, resolvedOutputDim]
  );

  const handleTaskTypeChange = (nextTask: NNTaskType) => {
    setTaskType(nextTask);
    const classCnt = nextTask === "regression" ? 1 : Math.max(2, targetProfile?.uniqueCount ?? 2);
    const nextLoss: NNLossFunction =
      nextTask === "regression"
        ? "mse"
        : classCnt === 2
        ? "binary_crossentropy"
        : "categorical_crossentropy";
    setLossFunction(nextLoss);
    setLayers((prev) =>
      prev.map((l) =>
        l.type === "output"
          ? {
              ...l,
              units: nextTask === "regression" ? 1 : classCnt === 2 ? 1 : classCnt,
              activation: nextTask === "regression" ? "linear" : classCnt === 2 ? "sigmoid" : "softmax",
            }
          : l
      )
    );
  };

  const handleTargetChange = (col: string) => {
    setTargetColumn(col);
    setFeatureColumns((prev) => {
      const filtered = prev.filter((c) => c !== col);
      return filtered.length > 0 ? filtered : (activeDataset?.columns.filter((c) => c !== col) ?? []);
    });
    const prof = profile?.columns.find((c) => c.name === col);
    if (prof) {
      const isReg = prof.inferredType === "numeric" && prof.uniqueCount > 15;
      handleTaskTypeChange(isReg ? "regression" : "classification");
    }
  };

  const applyPreset = (preset: "tabular_classifier" | "deep_regressor" | "light_mlp") => {
    if (preset === "tabular_classifier") {
      handleTaskTypeChange("classification");
      setLayers([
        createLayer({ type: "input", units: estimatedInputDim, activation: "linear" }),
        createLayer({ type: "dense", units: 64, activation: "relu", batchNormEnabled: true }),
        createLayer({ type: "dropout", units: 64, activation: "linear", dropoutRate: 0.2 }),
        createLayer({ type: "hidden", units: 32, activation: "relu" }),
        createLayer({
          type: "output",
          units: resolvedOutputDim,
          activation: resolvedOutputDim === 1 ? "sigmoid" : "softmax",
        }),
      ]);
      setOptimizer("adam");
      setLearningRate(0.003);
      setEpochs(45);
    } else if (preset === "deep_regressor") {
      handleTaskTypeChange("regression");
      setLayers([
        createLayer({ type: "input", units: estimatedInputDim, activation: "linear" }),
        createLayer({ type: "dense", units: 64, activation: "gelu", batchNormEnabled: true }),
        createLayer({ type: "hidden", units: 32, activation: "relu" }),
        createLayer({ type: "hidden", units: 16, activation: "relu" }),
        createLayer({ type: "output", units: 1, activation: "linear" }),
      ]);
      setOptimizer("adamw");
      setLearningRate(0.005);
      setEpochs(60);
    } else {
      setLayers([
        createLayer({ type: "input", units: estimatedInputDim, activation: "linear" }),
        createLayer({ type: "dense", units: 24, activation: "tanh" }),
        createLayer({
          type: "output",
          units: resolvedOutputDim,
          activation: taskType === "regression" ? "linear" : resolvedOutputDim === 1 ? "sigmoid" : "softmax",
        }),
      ]);
      setOptimizer("adam");
      setLearningRate(0.005);
      setEpochs(35);
    }
  };

  const addLayer = (type: NNLayerType) => {
    const newLayer = createLayer({
      type,
      units: type === "dropout" || type === "batch_norm" ? 32 : 32,
      activation: type === "dropout" || type === "batch_norm" ? "linear" : "relu",
      dropoutRate: type === "dropout" ? 0.2 : 0,
      batchNormEnabled: type === "batch_norm",
    });
    setLayers((prev) => {
      const outIdx = prev.findIndex((l) => l.type === "output");
      if (outIdx === -1) return [...prev, newLayer];
      return [...prev.slice(0, outIdx), newLayer, ...prev.slice(outIdx)];
    });
  };

  const updateLayer = (id: string, patch: Partial<NNLayerSpec>) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const moveLayer = (idx: number, dir: -1 | 1) => {
    setLayers((prev) => {
      const target = idx + dir;
      if (target <= 0 || target >= prev.length - 1) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removeLayer = (id: string) => {
    setLayers((prev) => prev.filter((l) => l.id !== id));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    try {
      const parsed = await parseDatasetFile(file);
      await onImportParsedDataset(parsed);
      setStudioTab("dataset");
    } catch (err) {
      onNotify("Dataset Import Error", err instanceof Error ? err.message : "Failed to parse file", "error");
    } finally {
      setImportBusy(false);
      e.target.value = "";
    }
  };

  const handleLoadBenchmark = async (idx: number) => {
    setImportBusy(true);
    try {
      const ds = BENCHMARK_DATASETS[idx].load();
      await onImportParsedDataset(ds);
    } finally {
      setImportBusy(false);
    }
  };

  // Start Training via Express /api/nn/train + SSE /api/nn/train/:jobId/stream
  const handleStartTraining = async () => {
    if (!activeDataset) {
      onNotify("Dataset Required", "Please import or select a dataset first.", "warning");
      return;
    }
    if (featureColumns.length === 0 || !targetColumn) {
      onNotify("Features & Target Required", "Select at least 1 input feature and 1 target column.", "warning");
      return;
    }

    eventSourceRef.current?.close();
    setTrainingError(null);
    setTrainingResult(null);
    setSavedModelId(null);
    setTestPrediction(null);
    setEpochHistory([]);
    setTrainingStatus("preparing");
    setStudioTab("training");

    const config: NNTrainingConfig = {
      datasetId: activeDataset.id,
      datasetName: activeDataset.name,
      taskType,
      featureColumns,
      targetColumn,
      layers,
      epochs,
      batchSize,
      learningRate,
      optimizer,
      lossFunction,
      validationSplit,
      earlyStopping,
      earlyStoppingPatience,
      randomSeed,
      preprocessing: {
        missingStrategy,
        scalingStrategy,
        testSplit,
      },
    };

    try {
      const res = await fetch("/api/nn/train", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, config, rows: activeDataset.rows }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to start neural network training");
      }

      const jobId = String(data.jobId);
      setActiveJobId(jobId);

      const es = new EventSource(`/api/nn/train/${encodeURIComponent(jobId)}/stream`);
      eventSourceRef.current = es;

      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            status?: NNTrainingStatus;
            metric?: NNEpochMetric;
            result?: NNTrainingResult;
            error?: string;
          };
          if (msg.type === "status" && msg.status) {
            setTrainingStatus(msg.status);
          } else if (msg.type === "epoch" && msg.metric) {
            setTrainingStatus("training");
            setEpochHistory((prev) => [...prev, msg.metric!]);
          } else if (msg.type === "completed" && msg.result) {
            setTrainingStatus("completed");
            setTrainingResult(msg.result);
            setSaveName(`${activeDataset.name} NN (${msg.result.taskType})`);
            es.close();
            onNotify(
              isFa ? "آموزش شبکه عصبی کامل شد" : "Neural Network Trained",
              `${msg.result.history.length} epochs completed on ${msg.result.backendEngine} (${msg.result.device}).`,
              "success"
            );
          } else if (msg.type === "failed") {
            setTrainingStatus("failed");
            setTrainingError(msg.error || "Training failed");
            es.close();
            onNotify("Training Failed", msg.error || "Unknown error", "error");
          }
        } catch {
          // ignore malformed SSE chunk
        }
      };

      es.onerror = () => {
        es.close();
      };
    } catch (err) {
      setTrainingStatus("failed");
      const msg = err instanceof Error ? err.message : "Training start error";
      setTrainingError(msg);
      onNotify("Training Error", msg, "error");
    }
  };

  const handlePauseResume = async () => {
    if (!activeJobId) return;
    if (trainingStatus === "paused") {
      await fetch(`/api/nn/train/${encodeURIComponent(activeJobId)}/resume`, { method: "POST" });
      setTrainingStatus("training");
    } else {
      await fetch(`/api/nn/train/${encodeURIComponent(activeJobId)}/pause`, { method: "POST" });
      setTrainingStatus("paused");
    }
  };

  const handleStopTraining = async () => {
    if (!activeJobId) return;
    await fetch(`/api/nn/train/${encodeURIComponent(activeJobId)}/cancel`, { method: "POST" });
    setTrainingStatus("cancelled");
    eventSourceRef.current?.close();
  };

  const handleSaveTrainedModel = async () => {
    if (!trainingResult || !activeDataset) return;
    const finalName = saveName.trim() || `${activeDataset.name} Neural Net`;
    setSavingModel(true);
    try {
      const config: NNTrainingConfig = {
        datasetId: activeDataset.id,
        datasetName: activeDataset.name,
        taskType,
        featureColumns,
        targetColumn,
        layers,
        epochs,
        batchSize,
        learningRate,
        optimizer,
        lossFunction,
        validationSplit,
        earlyStopping,
        earlyStoppingPatience,
        randomSeed,
        preprocessing: {
          missingStrategy,
          scalingStrategy,
          testSplit,
        },
      };
      const res = await fetch("/api/nn/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: projectId,
          name: finalName,
          config,
          trainingResult,
          version: "1.0.0",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save model");
      const saved = data as NNModelRecord;
      setSavedModelId(saved.id);
      await onNNModelSaved(saved);
      onNotify("Neural Network Saved", `"${saved.name}" saved to disk & Model Library.`, "success");
    } catch (err) {
      onNotify("Save Error", err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSavingModel(false);
    }
  };

  const handleQuickPredict = async () => {
    const modelId = savedModelId || trainingResult?.tempArtifactId;
    if (!modelId) return;
    setPredictBusy(true);
    try {
      const inputRow: DataRow = {};
      for (const f of featureColumns) {
        const raw = testInputs[f] ?? "";
        const num = Number(raw);
        inputRow[f] = raw.trim() !== "" && Number.isFinite(num) && /^-?\d+(\.\d+)?$/.test(raw.trim()) ? num : raw;
      }
      const res = await fetch("/api/nn/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId, input: inputRow }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Inference failed");
      setTestPrediction((data.predictions as NNPredictionResult[])[0] ?? null);
    } catch (err) {
      onNotify("Prediction Error", err instanceof Error ? err.message : "Prediction failed", "error");
    } finally {
      setPredictBusy(false);
    }
  };

  // SVG Topology Visualization Geometry
  const topologyNodes = useMemo(() => {
    const cols: {
      id: string;
      title: string;
      sub: string;
      badge: string;
      shownCount: number;
      actualCount: number;
      color: string;
    }[] = [];

    for (const l of layers) {
      if (l.type === "input") {
        cols.push({
          id: l.id,
          title: "Input",
          sub: `${estimatedInputDim} dims`,
          badge: "X",
          shownCount: Math.min(7, estimatedInputDim),
          actualCount: estimatedInputDim,
          color: "#06B6D4",
        });
      } else if (l.type === "dense" || l.type === "hidden") {
        cols.push({
          id: l.id,
          title: l.type === "dense" ? "Dense" : "Hidden",
          sub: `${l.units} · ${l.activation.toUpperCase()}`,
          badge: l.batchNormEnabled ? "+BN" : "",
          shownCount: Math.min(7, Math.max(1, l.units)),
          actualCount: l.units,
          color: "#0E5A72",
        });
      } else if (l.type === "dropout") {
        cols.push({
          id: l.id,
          title: "Dropout",
          sub: `p=${l.dropoutRate}`,
          badge: "Reg",
          shownCount: 4,
          actualCount: 4,
          color: "#F59E0B",
        });
      } else if (l.type === "batch_norm") {
        cols.push({
          id: l.id,
          title: "BatchNorm",
          sub: "μ=0, σ=1",
          badge: "Norm",
          shownCount: 4,
          actualCount: 4,
          color: "#1F7A8C",
        });
      } else if (l.type === "output") {
        cols.push({
          id: l.id,
          title: "Output",
          sub: `${resolvedOutputDim} · ${l.activation.toUpperCase()}`,
          badge: taskType === "regression" ? "ŷ" : "P(y)",
          shownCount: Math.min(6, resolvedOutputDim),
          actualCount: resolvedOutputDim,
          color: "#22C55E",
        });
      }
    }
    return cols;
  }, [layers, estimatedInputDim, resolvedOutputDim, taskType]);

  const statusBadgeColor =
    trainingStatus === "completed"
      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
      : trainingStatus === "training" || trainingStatus === "preparing"
      ? "bg-[#0E5A72]/15 text-[#4BB2CC] border-[#14728F]/30"
      : trainingStatus === "paused"
      ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
      : trainingStatus === "failed" || trainingStatus === "cancelled"
      ? "bg-red-500/15 text-red-400 border-red-500/30"
      : "bg-slate-500/15 text-slate-400 border-slate-500/30";

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BrainCircuit className="w-6 h-6 text-[#0B4D63] dark:text-[#4BB2CC]" />
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
              {isFa ? "استودیو شبکه عصبی (Neural Network Studio)" : "Neural Network Studio"}
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            {isFa
              ? "طراحی بصری معماری شبکه عصبی، پیش‌پردازش خودکار، آموزش زنده با پس‌انتشار واقعی، ارزیابی دقیق و ذخیره دائمی مدل."
              : "Visually architect multi-layer neural networks, preprocess tabular datasets, stream real backpropagation epochs, evaluate metrics, and deploy trained weights."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Honest Execution Backend Badge */}
          <div
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs"
            title="Active neural network training & inference engine"
          >
            <Cpu className="w-3.5 h-3.5 text-[#06B6D4]" />
            <span className="font-medium text-slate-700 dark:text-[#EDF1F5]">
              {backendHealth.pythonAvailable
                ? `PyTorch FastAPI (${backendHealth.device.toUpperCase()})`
                : "Node CPU Backprop Engine"}
            </span>
          </div>

          {/* Beginner vs Advanced Mode Toggle */}
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#1B2026] p-1 border border-slate-200 dark:border-[#2E3640]">
            <button
              type="button"
              onClick={() => setBeginnerMode(true)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                beginnerMode
                  ? "bg-[#0E5A72] text-white"
                  : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {isFa ? "حالت مبتدی" : "Beginner Mode"}
            </button>
            <button
              type="button"
              onClick={() => setBeginnerMode(false)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                !beginnerMode
                  ? "bg-[#0E5A72] text-white"
                  : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {isFa ? "حالت پیشرفته" : "Advanced Mode"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("nn_chat")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14728F] hover:bg-[#1988AA] text-xs font-semibold text-white transition-colors"
          >
            <MessageSquareCode className="w-3.5 h-3.5" />
            {isFa ? "چت با مدل عصبی" : "AI Model Chat"}
          </button>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-[#2E3640] pb-3">
        {(
          [
            { id: "architecture", labelEn: "1. Visual Architecture", labelFa: "۱. طراحی شبکه", icon: Layers },
            { id: "dataset", labelEn: "2. Dataset & Preprocessing", labelFa: "۲. داده و پیش‌پردازش", icon: Database },
            { id: "training", labelEn: "3. Training Dashboard", labelFa: "۳. آموزش زنده", icon: Activity },
            { id: "evaluation", labelEn: "4. Evaluation & Inference", labelFa: "۴. ارزیابی و تست", icon: CheckCircle2 },
            { id: "education", labelEn: "5. Educational Mode", labelFa: "۵. آموزش مفاهیم", icon: BookOpen },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = studioTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStudioTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? "bg-[#0E5A72] text-white shadow-sm"
                  : "bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{isFa ? tab.labelFa : tab.labelEn}</span>
            </button>
          );
        })}

        <div className="ms-auto flex items-center gap-2 text-xs text-slate-500 dark:text-[#98A4B0]">
          <span>
            {activeDataset ? `${activeDataset.name} (${activeDataset.row_count} rows)` : "No dataset"}
          </span>
          <span>·</span>
          <span className="font-mono text-[#0B4D63] dark:text-[#4BB2CC]">{totalParams.toLocaleString()} params</span>
        </div>
      </div>

      {/* TAB 1: VISUAL ARCHITECTURE BUILDER */}
      {studioTab === "architecture" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Layer Stack Editor */}
          <div className="xl:col-span-5 space-y-4">
            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  {isFa ? "ساختار لایه‌های شبکه" : "Layer Stack Editor"}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset("tabular_classifier")}
                    className="px-2 py-1 rounded bg-slate-100 dark:bg-[#14171A] hover:bg-[#0E5A72]/20 text-[11px] text-slate-700 dark:text-[#98A4B0]"
                  >
                    Classifier Preset
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("deep_regressor")}
                    className="px-2 py-1 rounded bg-slate-100 dark:bg-[#14171A] hover:bg-[#0E5A72]/20 text-[11px] text-slate-700 dark:text-[#98A4B0]"
                  >
                    Regressor Preset
                  </button>
                </div>
              </div>

              {beginnerMode && (
                <div className="p-3 rounded-lg bg-[#0E5A72]/10 border border-[#14728F]/25 text-xs text-[#0B4D63] dark:text-[#57C1DB] leading-relaxed">
                  {isFa
                    ? "راهنما: در حالت مبتدی می‌توانید با یک کلیک لایه‌های Dense اضافه کنید؛ لایه ورودی و خروجی به‌طور خودکار با دیتاست شما تنظیم می‌شوند."
                    : "Tip: Add Dense/Hidden layers to increase capacity, or Dropout layers to reduce overfitting. Input and Output dimensions adapt automatically to your selected features & target."}
                </div>
              )}

              {/* Add Layer Toolbar */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => addLayer("dense")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
                >
                  <Plus className="w-3.5 h-3.5" /> Dense
                </button>
                <button
                  type="button"
                  onClick={() => addLayer("hidden")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0E5A72]/15 hover:bg-[#0E5A72]/25 text-xs font-medium text-[#4BB2CC]"
                >
                  <Plus className="w-3.5 h-3.5" /> Hidden
                </button>
                <button
                  type="button"
                  onClick={() => addLayer("dropout")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-xs font-medium text-amber-400"
                >
                  <Plus className="w-3.5 h-3.5" /> Dropout
                </button>
                <button
                  type="button"
                  onClick={() => addLayer("batch_norm")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-xs font-medium text-purple-400"
                >
                  <Plus className="w-3.5 h-3.5" /> BatchNorm
                </button>
              </div>

              {/* Layer Cards */}
              <div className="space-y-2.5 max-h-[470px] overflow-y-auto pr-1">
                {layers.map((layer, idx) => {
                  const isEdgeLayer = layer.type === "input" || layer.type === "output";
                  return (
                    <div
                      key={layer.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 uppercase">
                            {idx + 1}. {layer.type.replace("_", " ")}
                          </span>
                          {layer.type === "input" && (
                            <span className="text-xs font-mono text-[#06B6D4]">
                              {estimatedInputDim} encoded features
                            </span>
                          )}
                          {layer.type === "output" && (
                            <span className="text-xs font-mono text-[#22C55E]">
                              {resolvedOutputDim} {taskType === "regression" ? "unit" : "class logits"}
                            </span>
                          )}
                        </div>

                        {!isEdgeLayer && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveLayer(idx, -1)}
                              disabled={idx <= 1}
                              className="p-1 text-slate-400 hover:text-slate-200 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveLayer(idx, 1)}
                              disabled={idx >= layers.length - 2}
                              className="p-1 text-slate-400 hover:text-slate-200 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeLayer(layer.id)}
                              className="p-1 text-slate-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {(layer.type === "dense" || layer.type === "hidden") && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Neurons</label>
                            <input
                              type="number"
                              min={1}
                              max={512}
                              value={layer.units}
                              onChange={(e) =>
                                updateLayer(layer.id, { units: Math.max(1, Math.min(512, Number(e.target.value) || 1)) })
                              }
                              className="w-full px-2 py-1 rounded bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Activation</label>
                            <select
                              value={layer.activation}
                              onChange={(e) => updateLayer(layer.id, { activation: e.target.value as NNActivation })}
                              className="w-full px-2 py-1 rounded bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49]"
                            >
                              {ACTIVATIONS.filter((a) => a !== "softmax").map((act) => (
                                <option key={act} value={act}>
                                  {act.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </div>
                          {!beginnerMode && (
                            <div className="flex flex-col justify-end">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer py-1">
                                <input
                                  type="checkbox"
                                  checked={layer.batchNormEnabled}
                                  onChange={(e) => updateLayer(layer.id, { batchNormEnabled: e.target.checked })}
                                />
                                <span>BatchNorm</span>
                              </label>
                            </div>
                          )}
                        </div>
                      )}

                      {layer.type === "dropout" && (
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-slate-400">Dropout Rate:</span>
                          <input
                            type="range"
                            min={0.05}
                            max={0.75}
                            step={0.05}
                            value={layer.dropoutRate}
                            onChange={(e) => updateLayer(layer.id, { dropoutRate: Number(e.target.value) })}
                            className="flex-1"
                          />
                          <span className="font-mono w-10 text-end">{layer.dropoutRate.toFixed(2)}</span>
                        </div>
                      )}

                      {layer.type === "batch_norm" && (
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>Normalizes activations across mini-batch (zero mean, unit variance).</span>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={layer.batchNormEnabled}
                              onChange={(e) => updateLayer(layer.id, { batchNormEnabled: e.target.checked })}
                            />
                            Enabled
                          </label>
                        </div>
                      )}

                      {layer.type === "output" && (
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Task Output</label>
                            <select
                              value={taskType}
                              onChange={(e) => handleTaskTypeChange(e.target.value as NNTaskType)}
                              className="w-full px-2 py-1 rounded bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49]"
                            >
                              <option value="classification">Classification</option>
                              <option value="regression">Regression</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Output Activation</label>
                            <select
                              value={layer.activation}
                              onChange={(e) => updateLayer(layer.id, { activation: e.target.value as NNActivation })}
                              className="w-full px-2 py-1 rounded bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49]"
                            >
                              {ACTIVATIONS.map((act) => (
                                <option key={act} value={act}>
                                  {act.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Visual SVG Network Topology & Summary */}
          <div className="xl:col-span-7 space-y-4">
            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    {isFa ? "نمای بصری معماری شبکه عصبی" : "Visual Neural Network Topology"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#98A4B0]">
                    Live graph of layer connections, neuron counts, activations, and trainable weights.
                  </p>
                </div>
                <div className="text-end">
                  <div className="text-lg font-mono font-bold text-[#0B4D63] dark:text-[#4BB2CC]">
                    {totalParams.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-400">Trainable Parameters</div>
                </div>
              </div>

              <div className="rounded-xl bg-[#14171A] border border-[#2E3640] p-4 overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(560, topologyNodes.length * 125)} 300`}
                  className="w-full min-w-[520px] h-[300px]"
                >
                  {/* Edges between consecutive layer columns */}
                  {topologyNodes.map((col, cIdx) => {
                    if (cIdx === topologyNodes.length - 1) return null;
                    const nextCol = topologyNodes[cIdx + 1];
                    const spacing = Math.max(115, 540 / Math.max(1, topologyNodes.length));
                    const x1 = 60 + cIdx * spacing;
                    const x2 = 60 + (cIdx + 1) * spacing;
                    const yStart1 = 140 - ((col.shownCount - 1) * 28) / 2;
                    const yStart2 = 140 - ((nextCol.shownCount - 1) * 28) / 2;

                    const lines: React.ReactNode[] = [];
                    for (let i = 0; i < col.shownCount; i++) {
                      for (let j = 0; j < nextCol.shownCount; j++) {
                        lines.push(
                          <line
                            key={`${cIdx}-${i}-${j}`}
                            x1={x1}
                            y1={yStart1 + i * 28}
                            x2={x2}
                            y2={yStart2 + j * 28}
                            stroke="#3AA8C1"
                            strokeOpacity={0.34}
                            strokeWidth={1}
                          />
                        );
                      }
                    }
                    return <g key={`edges-${col.id}`}>{lines}</g>;
                  })}

                  {/* Neuron nodes */}
                  {topologyNodes.map((col, cIdx) => {
                    const spacing = Math.max(115, 540 / Math.max(1, topologyNodes.length));
                    const x = 60 + cIdx * spacing;
                    const yStart = 140 - ((col.shownCount - 1) * 28) / 2;
                    return (
                      <g key={col.id}>
                        {Array.from({ length: col.shownCount }).map((_, nIdx) => (
                          <circle
                            key={nIdx}
                            cx={x}
                            cy={yStart + nIdx * 28}
                            r={9.5}
                            fill="#14171A"
                            stroke={col.color}
                            strokeWidth={2}
                          />
                        ))}
                        {col.actualCount > col.shownCount && (
                          <text x={x} y={yStart + col.shownCount * 28 + 4} textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">
                            +{col.actualCount - col.shownCount} more
                          </text>
                        )}
                        <text x={x} y={24} textAnchor="middle" className="fill-slate-100 text-[11px] font-semibold">
                          {col.title}
                        </text>
                        <text x={x} y={272} textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">
                          {col.sub}
                        </text>
                        {col.badge && (
                          <text x={x} y={288} textAnchor="middle" fill={col.color} className="text-[10px] font-mono">
                            {col.badge}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Quick Architecture Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                  <div className="text-slate-400">Input Dimensions</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 dark:text-[#EDF1F5] mt-0.5">
                    {estimatedInputDim}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                  <div className="text-slate-400">Output Units</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 dark:text-[#EDF1F5] mt-0.5">
                    {resolvedOutputDim} ({taskType})
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                  <div className="text-slate-400">Recommended Loss</div>
                  <div className="text-sm font-mono font-semibold text-[#06B6D4] mt-0.5">{lossFunction}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                  <div className="text-slate-400">Layers Count</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 dark:text-[#EDF1F5] mt-0.5">
                    {layers.length}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStudioTab("dataset")}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
                >
                  {isFa ? "مرحله بعد: داده و ویژگی‌ها" : "Next: Dataset & Preprocessing →"}
                </button>
                <button
                  type="button"
                  onClick={handleStartTraining}
                  disabled={!activeDataset || featureColumns.length === 0 || trainingStatus === "training"}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-slate-950"
                >
                  <Play className="w-3.5 h-3.5" />
                  {isFa ? "شروع آموزش شبکه عصبی" : "Train Neural Network"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DATASET MANAGEMENT & PREPROCESSING */}
      {studioTab === "dataset" && (
        <div className="space-y-6">
          {/* Import / Select Dataset Bar */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={activeDataset?.id || ""}
                onChange={(e) => onSelectDataset(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="" disabled>
                  Select workspace dataset...
                </option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.row_count} × {d.col_count})
                  </option>
                ))}
              </select>

              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white">
                <Upload className="w-3.5 h-3.5" />
                {importBusy ? "Importing..." : "Import CSV / XLSX / JSON"}
                <input type="file" accept=".csv,.xlsx,.xls,.json" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400">Quick Benchmark:</span>
              {BENCHMARK_DATASETS.slice(0, 3).map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleLoadBenchmark(idx)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-xs hover:border-[#14728F]"
                >
                  {b.title}
                </button>
              ))}
            </div>
          </div>

          {activeDataset && profile ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Stats + Feature/Target Selector */}
              <div className="lg:col-span-6 space-y-4">
                <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    Dataset Analysis: {activeDataset.name}
                  </h3>
                  <div className="grid grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-[#14171A]">
                      <div className="text-slate-400">Rows</div>
                      <div className="font-mono font-semibold mt-0.5">{profile.rowCount}</div>
                    </div>
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-[#14171A]">
                      <div className="text-slate-400">Columns</div>
                      <div className="font-mono font-semibold mt-0.5">{profile.colCount}</div>
                    </div>
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-[#14171A]">
                      <div className="text-slate-400">Missing</div>
                      <div className="font-mono font-semibold mt-0.5">{profile.totalMissing}</div>
                    </div>
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-[#14171A]">
                      <div className="text-slate-400">Duplicates</div>
                      <div className="font-mono font-semibold mt-0.5">{profile.duplicateRows}</div>
                    </div>
                  </div>

                  {/* Target & Task Type */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1">
                        Target Label (Y)
                      </label>
                      <select
                        value={targetColumn}
                        onChange={(e) => handleTargetChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                      >
                        {activeDataset.columns.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1">
                        Task Type (Auto-Detected + Override)
                      </label>
                      <select
                        value={taskType}
                        onChange={(e) => handleTaskTypeChange(e.target.value as NNTaskType)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                      >
                        <option value="classification">Classification ({detectedClassCount} classes)</option>
                        <option value="regression">Regression (Continuous numeric)</option>
                      </select>
                    </div>
                  </div>

                  {/* Feature Selection */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-500 dark:text-[#98A4B0]">
                        Input Features (X) — {featureColumns.length} selected
                      </label>
                      <button
                        type="button"
                        onClick={() => setFeatureColumns(activeDataset.columns.filter((c) => c !== targetColumn))}
                        className="text-[11px] text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
                      >
                        Select All
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                      {activeDataset.columns
                        .filter((c) => c !== targetColumn)
                        .map((col) => {
                          const selected = featureColumns.includes(col);
                          return (
                            <button
                              key={col}
                              type="button"
                              onClick={() =>
                                setFeatureColumns((prev) =>
                                  prev.includes(col) ? prev.filter((x) => x !== col) : [...prev, col]
                                )
                              }
                              className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                                selected
                                  ? "bg-[#0E5A72]/20 border-[#0E5A72] text-[#68C7DE]"
                                  : "bg-slate-50 dark:bg-[#14171A] border-slate-200 dark:border-[#2E3640] text-slate-400"
                              }`}
                            >
                              {col}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Automatic Preprocessing Pipeline Options */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-[#2E3640] text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Missing Values</label>
                      <select
                        value={missingStrategy}
                        onChange={(e) => setMissingStrategy(e.target.value as NNMissingStrategy)}
                        className="w-full px-2 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                      >
                        <option value="median">Median Impute</option>
                        <option value="mean">Mean Impute</option>
                        <option value="mode">Mode Impute</option>
                        <option value="drop">Drop Missing Rows</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Scaling</label>
                      <select
                        value={scalingStrategy}
                        onChange={(e) => setScalingStrategy(e.target.value as NNScalingStrategy)}
                        className="w-full px-2 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                      >
                        <option value="standard">Standardization (Z)</option>
                        <option value="minmax">Normalization [0,1]</option>
                        <option value="none">None</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Test Split</label>
                      <input
                        type="number"
                        min={0.1}
                        max={0.4}
                        step={0.05}
                        value={testSplit}
                        onChange={(e) => setTestSplit(Number(e.target.value) || 0.2)}
                        className="w-full px-2 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Column Schema + Sample Preview */}
              <div className="lg:col-span-6 space-y-4">
                <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    Column Statistics & Sample Records
                  </h3>
                  <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-[#2E3640] rounded-lg">
                    <table className="w-full text-xs text-start">
                      <thead className="bg-slate-50 dark:bg-[#14171A] text-slate-400">
                        <tr>
                          <th className="px-3 py-2 text-start">Column</th>
                          <th className="px-3 py-2 text-start">Type</th>
                          <th className="px-3 py-2 text-end">Missing</th>
                          <th className="px-3 py-2 text-end">Unique</th>
                          <th className="px-3 py-2 text-end">Mean / Mode</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]">
                        {profile.columns.map((c) => (
                          <tr key={c.name}>
                            <td className="px-3 py-1.5 font-medium">{c.name}</td>
                            <td className="px-3 py-1.5 font-mono text-[11px] text-[#06B6D4]">{c.inferredType}</td>
                            <td className="px-3 py-1.5 text-end font-mono">{c.missingCount}</td>
                            <td className="px-3 py-1.5 text-end font-mono">{c.uniqueCount}</td>
                            <td className="px-3 py-1.5 text-end font-mono">
                              {c.mean !== undefined ? c.mean.toFixed(2) : String(c.mode ?? "-")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 dark:border-[#2E3640] rounded-lg">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50 dark:bg-[#14171A] text-slate-400">
                        <tr>
                          {activeDataset.columns.slice(0, 6).map((c) => (
                            <th key={c} className="px-2.5 py-1.5 text-start font-medium">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]">
                        {activeDataset.rows.slice(0, 5).map((r, i) => (
                          <tr key={i}>
                            {activeDataset.columns.slice(0, 6).map((c) => (
                              <td key={c} className="px-2.5 py-1.5 font-mono truncate max-w-[110px]">
                                {String(r[c] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-2">
              <div className="text-sm font-medium">No dataset selected</div>
              <p className="text-xs text-slate-400">Import a CSV, XLSX, or JSON dataset above or load a benchmark dataset.</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TRAINING CONFIGURATION & REAL-TIME DASHBOARD */}
      {studioTab === "training" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Training Parameters & Controls */}
          <div className="xl:col-span-4 space-y-4">
            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
                  Training Configuration
                </h3>
                <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium border uppercase ${statusBadgeColor}`}>
                  {trainingStatus}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Epochs</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={epochs}
                    onChange={(e) => setEpochs(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Batch Size</label>
                  <input
                    type="number"
                    min={1}
                    max={1024}
                    value={batchSize}
                    onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 16))}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Learning Rate</label>
                  <input
                    type="number"
                    step={0.0005}
                    min={0.00001}
                    max={0.5}
                    value={learningRate}
                    onChange={(e) => setLearningRate(Number(e.target.value) || 0.001)}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Optimizer</label>
                  <select
                    value={optimizer}
                    onChange={(e) => setOptimizer(e.target.value as NNOptimizer)}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                  >
                    <option value="adam">Adam</option>
                    <option value="adamw">AdamW</option>
                    <option value="sgd">SGD (Momentum)</option>
                    <option value="rmsprop">RMSprop</option>
                  </select>
                </div>
              </div>

              {!beginnerMode && (
                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-[#2E3640]">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Loss Function</label>
                    <select
                      value={lossFunction}
                      onChange={(e) => setLossFunction(e.target.value as NNLossFunction)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                    >
                      {taskType === "regression" ? (
                        <>
                          <option value="mse">MSE Loss</option>
                          <option value="mae">MAE Loss</option>
                        </>
                      ) : (
                        <>
                          <option value="categorical_crossentropy">Categorical Cross-Entropy</option>
                          <option value="binary_crossentropy">Binary Cross-Entropy</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Validation Split</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0.05}
                      max={0.4}
                      value={validationSplit}
                      onChange={(e) => setValidationSplit(Number(e.target.value) || 0.15)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Patience</label>
                    <input
                      type="number"
                      min={2}
                      max={100}
                      value={earlyStoppingPatience}
                      onChange={(e) => setEarlyStoppingPatience(Number(e.target.value) || 10)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Random Seed</label>
                    <input
                      type="number"
                      value={randomSeed}
                      onChange={(e) => setRandomSeed(Number(e.target.value) || 42)}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                    />
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#98A4B0]">
                <input
                  type="checkbox"
                  checked={earlyStopping}
                  onChange={(e) => setEarlyStopping(e.target.checked)}
                />
                Enable Early Stopping (restores best validation weights)
              </label>

              {/* Action Controls */}
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleStartTraining}
                  disabled={!activeDataset || trainingStatus === "training" || trainingStatus === "preparing"}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-50 text-xs font-semibold text-white"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start Training
                </button>
                {(trainingStatus === "training" || trainingStatus === "paused") && (
                  <>
                    <button
                      type="button"
                      onClick={handlePauseResume}
                      className="inline-flex items-center gap-1 px-3 py-2.5 rounded-lg bg-amber-500/20 text-amber-400 text-xs font-medium"
                    >
                      {trainingStatus === "paused" ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      {trainingStatus === "paused" ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopTraining}
                      className="inline-flex items-center gap-1 px-3 py-2.5 rounded-lg bg-red-500/20 text-red-400 text-xs font-medium"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Stop
                    </button>
                  </>
                )}
              </div>

              {trainingError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                  {trainingError}
                </div>
              )}

              {/* Save Trained Model Card */}
              {trainingResult && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                  <div className="text-xs font-semibold text-emerald-400">
                    Training Completed in {trainingResult.durationMs} ms · {trainingResult.totalParameters.toLocaleString()} params
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={saveName}
                      onChange={(e) => setSaveName(e.target.value)}
                      placeholder="Model Name..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleSaveTrainedModel}
                      disabled={savingModel || Boolean(savedModelId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-emerald-500 disabled:opacity-60 text-xs font-semibold text-slate-950"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savedModelId ? "Saved" : savingModel ? "Saving..." : "Save Model"}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStudioTab("evaluation")}
                      className="text-xs text-[#06B6D4] hover:underline"
                    >
                      Inspect Evaluation & Test →
                    </button>
                    {savedModelId && (
                      <button
                        type="button"
                        onClick={() => onOpenChatWithModel(savedModelId)}
                        className="ms-auto text-xs font-semibold text-emerald-400 hover:underline"
                      >
                        Open in AI Model Chat →
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Epoch Progress & Charts */}
          <div className="xl:col-span-8 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
                <div className="text-slate-400">Epochs Completed</div>
                <div className="text-lg font-mono font-semibold mt-0.5">
                  {epochHistory.length} / {epochs}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
                <div className="text-slate-400">Latest Train Loss</div>
                <div className="text-lg font-mono font-semibold text-[#0B4D63] dark:text-[#4BB2CC] mt-0.5">
                  {epochHistory.length ? epochHistory[epochHistory.length - 1].trainLoss.toFixed(4) : "—"}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
                <div className="text-slate-400">Latest Val Loss</div>
                <div className="text-lg font-mono font-semibold text-[#06B6D4] mt-0.5">
                  {epochHistory.length ? epochHistory[epochHistory.length - 1].valLoss.toFixed(4) : "—"}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
                <div className="text-slate-400">
                  {taskType === "classification" ? "Latest Val Accuracy" : "Learning Rate"}
                </div>
                <div className="text-lg font-mono font-semibold text-[#22C55E] mt-0.5">
                  {epochHistory.length
                    ? taskType === "classification" && epochHistory[epochHistory.length - 1].valAcc !== undefined
                      ? `${((epochHistory[epochHistory.length - 1].valAcc ?? 0) * 100).toFixed(1)}%`
                      : epochHistory[epochHistory.length - 1].learningRate
                    : "—"}
                </div>
              </div>
            </div>

            <MetricLineChart
              title="Training Loss vs Validation Loss"
              series={[
                { label: "Train Loss", color: "#3AA8C1", values: epochHistory.map((e) => e.trainLoss) },
                { label: "Val Loss", color: "#F59E0B", values: epochHistory.map((e) => e.valLoss) },
              ]}
            />

            {taskType === "classification" ? (
              <MetricLineChart
                title="Training Accuracy vs Validation Accuracy"
                series={[
                  { label: "Train Acc", color: "#22C55E", values: epochHistory.map((e) => e.trainAcc ?? 0) },
                  { label: "Val Acc", color: "#F59E0B", values: epochHistory.map((e) => e.valAcc ?? 0) },
                ]}
              />
            ) : (
              <MetricLineChart
                title="Learning Rate Schedule"
                series={[
                  { label: "Learning Rate", color: "#22C55E", values: epochHistory.map((e) => e.learningRate) },
                ]}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 4: EVALUATION RESULTS & QUICK MODEL TESTING */}
      {studioTab === "evaluation" && (
        <div className="space-y-6">
          {trainingResult ? (
            <>
              {/* Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {Object.entries(trainingResult.metrics).map(([k, v]) =>
                  typeof v === "number" ? (
                    <div
                      key={k}
                      className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]"
                    >
                      <div className="text-xs uppercase text-slate-400">{k}</div>
                      <div className="text-2xl font-mono font-bold text-slate-900 dark:text-[#EDF1F5] mt-1">
                        {v.toFixed(4)}
                      </div>
                    </div>
                  ) : null
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Confusion Matrix OR Actual vs Predicted */}
                <div className="lg:col-span-6 p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                  {trainingResult.visuals.confusionMatrix ? (
                    <>
                      <h3 className="text-sm font-semibold">Confusion Matrix (Test Set)</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr>
                              <th className="p-2 text-start text-slate-400">Actual \ Pred</th>
                              {trainingResult.visuals.confusionMatrix.labels.map((lbl) => (
                                <th key={lbl} className="p-2 text-center font-mono text-slate-300">
                                  {lbl}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {trainingResult.visuals.confusionMatrix.matrix.map((row, rIdx) => (
                              <tr key={rIdx}>
                                <td className="p-2 font-mono text-slate-300">
                                  {trainingResult.visuals.confusionMatrix!.labels[rIdx]}
                                </td>
                                {row.map((val, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`p-2 text-center font-mono border border-slate-800 rounded ${
                                      rIdx === cIdx
                                        ? "bg-emerald-500/20 text-emerald-300 font-semibold"
                                        : val > 0
                                        ? "bg-red-500/15 text-red-300"
                                        : "bg-slate-900/40 text-slate-500"
                                    }`}
                                  >
                                    {val}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : trainingResult.visuals.actualVsPredicted ? (
                    <>
                      <h3 className="text-sm font-semibold">Actual vs Predicted (Test Set)</h3>
                      <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-[#2E3640] rounded-lg">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-[#14171A] text-slate-400">
                            <tr>
                              <th className="px-3 py-2 text-start">Sample #</th>
                              <th className="px-3 py-2 text-end">Actual</th>
                              <th className="px-3 py-2 text-end">Predicted</th>
                              <th className="px-3 py-2 text-end">Residual</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]">
                            {trainingResult.visuals.actualVsPredicted.slice(0, 30).map((pt, idx) => (
                              <tr key={idx}>
                                <td className="px-3 py-1.5 font-mono text-slate-400">{idx + 1}</td>
                                <td className="px-3 py-1.5 text-end font-mono">{pt.actual}</td>
                                <td className="px-3 py-1.5 text-end font-mono text-[#06B6D4]">{pt.predicted}</td>
                                <td className="px-3 py-1.5 text-end font-mono">
                                  {(pt.actual - pt.predicted).toFixed(4)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : null}
                </div>

                {/* Feature Importance */}
                <div className="lg:col-span-6 p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Statistical Feature Importance</h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      Method: {trainingResult.featureImportance[0]?.method || "gradient_input"}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {trainingResult.featureImportance.map((item) => (
                      <div key={item.feature} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{item.feature}</span>
                          <span className="font-mono text-[#06B6D4]">{(item.importance * 100).toFixed(1)}%</span>
                        </div>
                        <div className="h-2 rounded-md bg-slate-100 dark:bg-[#14171A] overflow-hidden">
                          <div
                            className="h-full rounded-md bg-[#0E5A72] dark:bg-[#3AA8C1]"
                            style={{ width: `${Math.min(100, Math.max(2, item.importance * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Test Inference Box */}
              <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Zap className="w-4 h-4 text-[#22C55E]" />
                      Test Trained Neural Network with Custom Inputs
                    </h3>
                    <p className="text-xs text-slate-400">
                      Runs live forward propagation on the trained weights stored on disk.
                    </p>
                  </div>
                  {savedModelId && (
                    <button
                      type="button"
                      onClick={() => onOpenChatWithModel(savedModelId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14728F] hover:bg-[#1988AA] text-xs font-semibold text-white transition-colors"
                    >
                      <MessageSquareCode className="w-3.5 h-3.5" />
                      Chat with this Model
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {featureColumns.map((col) => (
                    <div key={col}>
                      <label className="block text-[11px] text-slate-400 mb-1 truncate">{col}</label>
                      <input
                        value={testInputs[col] ?? ""}
                        onChange={(e) => setTestInputs((p) => ({ ...p, [col]: e.target.value }))}
                        placeholder="Enter value..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleQuickPredict}
                    disabled={predictBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-semibold text-slate-950"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {predictBusy ? "Running..." : "Run Prediction"}
                  </button>

                  {testPrediction && (
                    <div className="flex flex-wrap items-center gap-4 text-xs px-4 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                      <span>
                        Prediction ({targetColumn}):{" "}
                        <strong className="font-mono text-sm text-[#22C55E]">{String(testPrediction.prediction)}</strong>
                      </span>
                      {testPrediction.confidence !== null && (
                        <span>
                          Confidence:{" "}
                          <strong className="font-mono text-[#06B6D4]">
                            {(testPrediction.confidence * 100).toFixed(1)}%
                          </strong>
                        </span>
                      )}
                      <span className="font-mono text-slate-400">{testPrediction.latencyMs} ms</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-3">
              <div className="text-sm font-medium">No neural network training results yet</div>
              <p className="text-xs text-slate-400">
                Configure your layers and dataset, then run training to view evaluation metrics and feature importance.
              </p>
              <button
                type="button"
                onClick={() => setStudioTab("training")}
                className="px-4 py-2 rounded-lg bg-[#0E5A72] text-xs font-medium text-white"
              >
                Go to Training Dashboard
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: EDUCATIONAL MODE (PERSIAN & ENGLISH EXPLANATIONS) */}
      {studioTab === "education" && (
        <div className="space-y-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {isFa ? "آموزش گام‌به‌گام مفاهیم شبکه‌های عصبی" : "Interactive Neural Network Learning Guide (Persian + English)"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1">
              Clear intuitive explanations of every concept used inside Neural Network Studio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {EDUCATIONAL_CONCEPTS.map((c) => (
              <div
                key={c.id}
                className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#0B4D63] dark:text-[#4BB2CC]" dir="rtl">
                    {c.titleFa}
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400">{c.titleEn}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200" dir="rtl">
                  {c.summaryFa}
                </p>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-[#98A4B0]">
                  {c.summaryEn}
                </p>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] text-[11px] text-emerald-500 dark:text-emerald-400" dir="rtl">
                  {c.analogyFa}
                </div>
                {c.formula && (
                  <div className="px-3 py-1.5 rounded bg-slate-950 text-[#06B6D4] font-mono text-xs">
                    {c.formula}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Saved NN Models Quick Strip */}
      {nnModels.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-[#98A4B0]">
            Saved Neural Network Models in this project: <strong className="text-slate-900 dark:text-white">{nnModels.length}</strong>
          </div>
          <div className="flex flex-wrap gap-2">
            {nnModels.slice(0, 4).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenChatWithModel(m.id)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs hover:border-[#06B6D4]"
              >
                {m.name} ({m.task_type})
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
