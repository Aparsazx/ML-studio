import importlib.util
import json
import os
import queue
import threading
import uuid
from typing import Any, Dict
import torch
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from inference.predictor import delete_saved_model, run_prediction, save_temp_model
from rag.router import rag_router
from schemas.requests import ExplainRequest, PredictRequest, SaveArtifactRequest, TrainRequest
from training.trainer import train_pytorch_job

app = FastAPI(title="ML Studio AI - PyTorch & RAG FastAPI Service", version="1.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

INTERNAL_TOKEN = os.environ.get("PYTHON_INTERNAL_TOKEN", "").strip()


@app.middleware("http")
async def verify_internal_token(request: Request, call_next):
    # Always allow lightweight health checks inside Docker/orchestrators
    if request.url.path == "/health":
        return await call_next(request)
    if INTERNAL_TOKEN:
        provided = request.headers.get("X-Internal-Token", "").strip()
        if provided != INTERNAL_TOKEN:
            return JSONResponse(status_code=401, content={"detail": "Unauthorized internal service call"})
    return await call_next(request)


app.include_router(rag_router, prefix="/rag")

JOBS: Dict[str, Dict[str, Any]] = {}


def _has_pkg(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


@app.get("/health")
def health():
    cuda = torch.cuda.is_available()
    return {
        "status": "ok",
        "engine": "pytorch-fastapi",
        "torchVersion": torch.__version__,
        "cudaAvailable": cuda,
        "device": "cuda" if cuda else "cpu",
    }


@app.get("/capabilities")
def capabilities():
    cuda = torch.cuda.is_available()
    return {
        "status": "ok",
        "torchVersion": torch.__version__,
        "device": "cuda" if cuda else "cpu",
        "packages": {
            "torch": _has_pkg("torch"),
            "sklearn": _has_pkg("sklearn"),
            "xgboost": _has_pkg("xgboost"),
            "lightgbm": _has_pkg("lightgbm"),
            "catboost": _has_pkg("catboost"),
            "hdbscan": _has_pkg("hdbscan"),
            "umap": _has_pkg("umap"),
            "prophet": _has_pkg("prophet"),
            "statsmodels": _has_pkg("statsmodels"),
        },
    }


@app.post("/train")
def start_training(req: TrainRequest):
    job_id = req.jobId or f"nnjob_{uuid.uuid4().hex[:10]}"
    ev_queue: "queue.Queue[Dict[str, Any]]" = queue.Queue()
    pause_event = threading.Event()
    cancel_event = threading.Event()

    JOBS[job_id] = {
        "queue": ev_queue,
        "pause": pause_event,
        "cancel": cancel_event,
        "done": False,
    }

    def emit(msg: Dict[str, Any]):
        ev_queue.put(msg)

    def worker():
        try:
            train_pytorch_job(job_id, req.model_dump(), pause_event, cancel_event, emit)
        except Exception as exc:
            ev_queue.put({"type": "failed", "error": str(exc)})
        finally:
            JOBS[job_id]["done"] = True
            ev_queue.put({"type": "_eof"})

    threading.Thread(target=worker, daemon=True).start()
    return {"jobId": job_id}


@app.get("/train/{job_id}/stream")
def stream_training(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Training job not found")
    q: "queue.Queue[Dict[str, Any]]" = JOBS[job_id]["queue"]

    def event_gen():
        while True:
            item = q.get()
            if item.get("type") == "_eof":
                break
            yield f"data: {json.dumps(item)}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.post("/train/{job_id}/pause")
def pause_training(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Training job not found")
    JOBS[job_id]["pause"].set()
    return {"paused": True}


@app.post("/train/{job_id}/resume")
def resume_training(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Training job not found")
    JOBS[job_id]["pause"].clear()
    return {"paused": False}


@app.post("/train/{job_id}/cancel")
def cancel_training(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Training job not found")
    JOBS[job_id]["cancel"].set()
    JOBS[job_id]["pause"].clear()
    return {"cancelled": True}


@app.post("/models/save")
def save_model(req: SaveArtifactRequest):
    try:
        saved_id = save_temp_model(req.tempArtifactId, req.targetModelId)
        return {"saved": True, "modelId": saved_id}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/models/{model_id}")
def remove_model(model_id: str):
    try:
        delete_saved_model(model_id)
        return {"deleted": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/predict")
def predict(req: PredictRequest):
    try:
        return run_prediction(req.modelId, req.rows)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/explain")
def explain(req: ExplainRequest):
    try:
        res = run_prediction(req.modelId, req.sampleRows or [{}])
        return {"featureImportance": res["featureImportance"]}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
