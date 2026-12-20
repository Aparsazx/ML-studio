# ML Studio AI

AI-Powered Machine Learning, Neural Network, and Retrieval-Augmented Generation (RAG) Development Environment.

## Features

- **Dashboard**: Real-time workspace statistics backed by SQLite, recent training sessions, model summaries, and project notes.
- **Dataset Explorer**: Import CSV, XLSX, XLS, JSON, and TXT files with interactive sorting, filtering, column profiling (type-aware stats), and confirmation-guarded column edits.
- **Data Cleaning Studio**: Imputation (mean, median, mode, constant, drop rows/cols), duplicate removal, outlier detection (IQR / Z-score), encoding (Label, One-Hot, Ordinal), scaling (Standard, MinMax, Robust), before-and-after previews, undo stack, and original snapshot restoration.
- **Visualization Studio**: 9 interactive chart types (Scatter, Line, Bar, Histogram, Box Plot, 2D Heatmap, Correlation Matrix, Pair Plot, KDE Distribution) with zoom, pan, hover tooltips, automatic recommendations, and SVG export.
- **Model Builder & Training Center**: 15 real Regression, Classification, and Clustering algorithms with hyperparameter tuning, mathematical model equations, dataset-aware recommendations, leakage-safe train/test split & K-Fold cross-validation, and multi-model benchmarking.
- **Neural Network Studio**:
  - **Visual Architecture Builder**: Interactive SVG topology canvas and stack editor supporting Input, Dense, Hidden, Dropout, Batch Normalization, and Output layers (`ReLU`, `Sigmoid`, `Tanh`, `Softmax`, `Linear`, `GELU`) with live trainable parameter counts.
  - **Dataset & Preprocessing**: CSV/XLSX/JSON import, automatic task detection + override, missing value handling, Standardization / MinMax scaling, one-hot categorical encoding, and train/val/test splitting.
  - **Live Training Dashboard**: Real-time SSE epoch streaming for Loss & Accuracy curves with Start, Pause, Resume, Stop, Early Stopping, and disk weight persistence.
  - **Dual Execution Backend**: Automatically uses the **PyTorch + FastAPI** microservice (`python_service/`) with CUDA/CPU support when running, or seamlessly executes real backpropagation on the built-in **Node CPU Neural Network Engine** (`server/nnEngine.ts`).
  - **Educational Mode & Beginner/Advanced Toggle**: Clear Persian & English explanations of Neurons, Layers, Weights, Biases, Activation Functions, Forward/Backpropagation, Loss, Gradient Descent, Epochs, and Overfitting.
- **AI Model Chat**:
  - **Mode A (Model Prediction)**: Executes actual trained neural network inference from structured inputs or natural language feature pairs, returning validated processed features, real outputs, and classification confidence (strictly `null` for regression).
  - **Mode B (Grounded AI Assistant)**: Answers analytical questions strictly grounded in measured evaluation metrics, training history, architecture, and SHAP/gradient feature importance.
- **RAG Studio (12 Integrated Workspaces)**:
  - **RAG Dashboard**: Live SQLite & vector storage metrics, project CRUD, duplication, and JSON export.
  - **Knowledge Bases**: Isolated knowledge domains with independent chunking, embedding models, vector stores, and automatic index-compatibility checking.
  - **Document Manager**: Multi-file & folder drag-and-drop upload (`PDF`, `DOCX`, `TXT`, `MD`, `CSV`, `XLSX`, `JSON`, `HTML`), SSRF-guarded URL ingestion, raw text paste, extraction preview, duplicate hash handling, and background indexing jobs with cancel/retry.
  - **Chunking Studio**: 6 real chunking strategies (`Fixed-Size`, `Recursive Character`, `Paragraph`, `Sentence`, `Markdown Heading`, `Document Structure-Aware`) with live chunk preview, token estimation, and side-by-side comparison.
  - **Embedding Studio & Vector Database**: Multilingual EN + FA offline embeddings (`local_multilingual`), Gemini (`gemini-embedding-2`), SentenceTransformers, Ollama, and OpenAI-compatible embeddings; FAISS, ChromaDB, and SQLite Metadata + External Vectors storage outside SQLite (`./data/rag_storage/`).
  - **Retrieval Playground & Prompt Engineering**: Dense Cosine, BM25 Keyword, Hybrid RRF fusion, Reranking, metadata filtering, selection reasons, variable validation (`{question}`, `{context}`, `{chat_history}`, `{source_documents}`), prompt injection boundary wrapping, and version history restore.
  - **RAG Chat**: Multi-conversation grounded Q&A with clickable `[Source N]` citations opening exact chunk passages and full document preview, per-stage timing breakdown, and strict zero-match refusal.
  - **Visual RAG Pipeline Builder**: Interactive graph editor with all 18 RAG node types, topological DAG validation, cycle/incompatibility detection, and live execution logs.
  - **Evaluation Center**: Test Q&A dataset builder, batch runner, Retrieval Ranking Metrics (`Precision@K`, `Recall@K`, `MRR`, `nDCG@K`, `Hit Rate`), automated Generation Quality Estimates, per-case breakdown, and side-by-side run comparison.
  - **RAG Settings & Educational Mode**: Provider connection testing, Beginner/Advanced toggle, and 11 interactive English & Persian RAG lessons.
- **Production & Predict (Classical Inference Studio)**: Test any trained classical model interactively or score batch CSV files via UI or `POST /api/models/:id/predict`.
- **AI Assistant**: Context-aware streaming assistant supporting Gemini, local Ollama, and OpenAI-compatible APIs with safe code review before export.
- **Code Workspace**: Reproducible Scikit-Learn Python pipeline generation with syntax view, edit mode, `.py` export, and full `.zip` project bundle export.
- **Model Library**: Versioned SQLite metadata + disk weights storage for Classical ML and Neural Network models, with safe JSON export/import (rejects unsafe pickle/joblib execution).
- **Learning Center**: 15 interactive ML modules with diagrams, Python examples, hands-on exercises, and tracked quizzes.
- **Settings & Localization**: Dark/Light themes and full English (LTR) / Persian (RTL) localization.

## Local Setup

### 1. Node.js Backend & Frontend (Required)

```bash
npm install
npm run dev
```

Or run the one-click installers:
- **Windows**: `install-windows.bat` (creates Desktop shortcut & runs `start-ml-studio.bat`)
- **macOS / Linux**: `./install-unix.sh`

### 2. Optional PyTorch + RAG FastAPI Microservice (Recommended)

```bash
cd python_service
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8090
```

> **Note on Scanned PDFs**: Text-based PDFs are extracted natively via PyMuPDF (when Python service is running) or the built-in Node PDF extractor. For image-only scanned PDFs requiring OCR, ensure Tesseract OCR (`tesseract-ocr`) is installed on your OS alongside `pymupdf` / `pillow`.

When the FastAPI server is running on port `8090`, ML Studio AI automatically routes PyTorch NN training, SHAP attribution, PyMuPDF/DOCX parsing, SentenceTransformers embeddings, and FAISS/ChromaDB vector indexing to Python (`CUDA` if available, otherwise `CPU`). Otherwise, ML Studio AI executes everything seamlessly using its built-in Node.js engines.

## Verification & Tests

```bash
npm test
npm run lint
npm run build
```
