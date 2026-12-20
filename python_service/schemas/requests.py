from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class LayerSpec(BaseModel):
    id: str
    type: Literal["input", "dense", "hidden", "dropout", "batch_norm", "output"]
    units: int = Field(default=64, ge=1, le=2048)
    activation: Literal["relu", "sigmoid", "tanh", "softmax", "linear", "gelu"] = "relu"
    dropoutRate: float = Field(default=0.2, ge=0.0, le=0.9)
    batchNormEnabled: bool = False


class PreprocessingConfig(BaseModel):
    missingStrategy: Literal["median", "mean", "mode", "drop"] = "median"
    scalingStrategy: Literal["standard", "minmax", "none"] = "standard"
    testSplit: float = Field(default=0.2, ge=0.05, le=0.45)


class TrainRequest(BaseModel):
    jobId: Optional[str] = None
    taskType: Literal["classification", "regression"]
    featureColumns: List[str] = Field(min_length=1)
    targetColumn: str
    rows: List[Dict[str, Any]] = Field(min_length=10)
    layers: List[LayerSpec] = Field(min_length=1)
    epochs: int = Field(default=50, ge=1, le=500)
    batchSize: int = Field(default=32, ge=1, le=2048)
    learningRate: float = Field(default=0.001, gt=0.0, le=1.0)
    optimizer: Literal["adam", "sgd", "rmsprop", "adamw"] = "adam"
    lossFunction: Literal[
        "mse", "mae", "binary_crossentropy", "categorical_crossentropy", "crossentropy"
    ] = "crossentropy"
    validationSplit: float = Field(default=0.15, ge=0.05, le=0.4)
    earlyStopping: bool = True
    earlyStoppingPatience: int = Field(default=10, ge=2, le=100)
    randomSeed: int = 42
    preprocessing: PreprocessingConfig = Field(default_factory=PreprocessingConfig)


class PredictRequest(BaseModel):
    modelId: str
    rows: List[Dict[str, Any]] = Field(min_length=1, max_length=5000)


class ExplainRequest(BaseModel):
    modelId: str
    sampleRows: Optional[List[Dict[str, Any]]] = None


class SaveArtifactRequest(BaseModel):
    tempArtifactId: str
    targetModelId: str
