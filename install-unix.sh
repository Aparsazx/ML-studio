#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "=== ML Studio AI - macOS / Linux Installer ==="
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 22+ is required: https://nodejs.org/"
  exit 1
fi

NODE_MAJOR=$(node -e "console.log(process.versions.node.split('.')[0])")
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "[ERROR] Node.js 22+ is required (detected v$NODE_MAJOR): https://nodejs.org/"
  exit 1
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
fi

npm install --no-audit --no-fund

if command -v python3 >/dev/null 2>&1; then
  if [ ! -d "python_service/.venv" ]; then
    echo "Creating Python virtual environment in python_service/.venv ..."
    python3 -m venv python_service/.venv || true
  fi
  if [ -x "python_service/.venv/bin/python" ]; then
    echo "Installing FastAPI, PyTorch & RAG Studio Python dependencies (PyMuPDF, FAISS, ChromaDB, SentenceTransformers)..."
    python_service/.venv/bin/pip install --upgrade pip --quiet || true
    python_service/.venv/bin/pip install -r python_service/requirements.txt || echo "[WARN] Optional Python dependencies skipped; built-in Node NN & RAG engines remain active."
  fi
fi

npm run build

if [ -x "python_service/.venv/bin/uvicorn" ]; then
  echo "Starting PyTorch & RAG FastAPI service on http://127.0.0.1:8090 ..."
  (cd python_service && .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8090) &
  PY_PID=$!
  trap "kill $PY_PID 2>/dev/null || true" EXIT
  export PYTHON_SERVICE_URL="http://127.0.0.1:8090"
fi

export NODE_ENV=production
echo "Starting ML Studio AI at http://localhost:3000 ..."
npx --no-install tsx server.ts
