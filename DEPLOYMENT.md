# ML Studio AI — Production Deployment Guide

## 1. Local Development
```bash
npm install
cp .env.example .env
npm run dev
```
- The Express + Vite server listens on `http://localhost:3000`.
- Default persistence uses built-in `node:sqlite` (`DatabaseSync`) with automatic schema migration (`v4`) and timestamped `.bak-<ts>` backup created prior to upgrading.
- Optional Python FastAPI service (for PyTorch/XGBoost/LightGBM/CatBoost/HDBSCAN/UMAP/Prophet):
```bash
cd python_service
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8001
```

## 2. Admin Account Bootstrap
Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` before first boot, **or** use the first-run Admin Setup flow inside the Auth Modal (`POST /api/auth/bootstrap-admin`). Once at least one admin exists in the database, the bootstrap endpoint locks permanently.

## 3. Payment Gateway Configuration (Zarinpal v4 / Sandbox)
- **Sandbox (default)**: `PAYMENT_PROVIDER=sandbox`, `PAYMENT_SANDBOX=true`. Transactions are explicitly flagged `sandbox: true` and separated from live revenue in the Admin Panel.
- **Live Zarinpal v4**: Set `PAYMENT_PROVIDER=zarinpal`, `PAYMENT_SANDBOX=false`, `ZARINPAL_MERCHANT_ID=<your-36-char-merchant-id>`, and `APP_URL=https://your-domain.com`.
- All plan prices are stored in **integer Toman** (`monthly: 200000`, `quarterly: 550000`, `yearly: 1500000`). Conversion to Rial (`× 10`) happens strictly inside `server/paymentAdapter.ts`.
- Verification is strictly server-side and idempotent (`UNIQUE(idempotency_key)` + duplicate activation guard).

## 4. Database Backup, Restore & PostgreSQL Migration
- **SQLite backup**: copy the `.db` file (and `.db-wal` / `.db-shm` if present) under your app data directory, or trigger `sqlite3 ml_studio.db ".backup backup.db"`.
- **Restore**: stop the app, replace the `.db` file with your backup, and restart.
- **PostgreSQL production schema**: apply `postgres/schema.sql` directly via `docker-compose.yml` or `psql "$DATABASE_URL" -f postgres/schema.sql`. Note that the current Express server defaults to `node:sqlite`; migrating runtime queries to `pg` requires replacing the `DatabaseSync` adapter in `server/db.ts`.

## 5. Docker Production Stack
```bash
cp .env.example .env
# Edit .env with strong POSTGRES_PASSWORD, PYTHON_INTERNAL_TOKEN, GEMINI_API_KEY, and Zarinpal credentials
docker compose up -d --build
```
The `python-service` container is intentionally **not** exposed to the public host and requires the shared `X-Internal-Token` header on all routes except `/health`.

## 6. Security Checklist Before Go-Live
- Put HTTPS/TLS termination (Nginx/Caddy/Cloudflare) in front of port `3000`.
- Set `NODE_ENV=production` so session cookies use `HttpOnly; Secure; SameSite=None`.
- Rotate `PYTHON_INTERNAL_TOKEN` and `ADMIN_PASSWORD`.
- Configure SMTP credentials so email verification and password reset tokens are sent via email instead of dev responses.
- Run `npm run lint`, `npm run build`, and `npm test` before deploying.
