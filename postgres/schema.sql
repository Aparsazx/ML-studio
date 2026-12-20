-- ML Studio AI — Production PostgreSQL Schema (mirrors SQLite v4 migration)
-- All subscription prices are stored as integer Iranian Toman (never float).
-- Zarinpal v4 Toman -> Rial (*10) conversion happens strictly inside server/paymentAdapter.ts.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_language TEXT NOT NULL DEFAULT 'fa' CHECK (preferred_language IN ('fa', 'en')),
  preferred_theme TEXT NOT NULL DEFAULT 'dark' CHECK (preferred_theme IN ('dark', 'light')),
  avatar_url TEXT NOT NULL DEFAULT '',
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_fa TEXT NOT NULL,
  description_en TEXT NOT NULL DEFAULT '',
  description_fa TEXT NOT NULL DEFAULT '',
  price_toman INTEGER NOT NULL CHECK (price_toman >= 0),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  tier TEXT NOT NULL DEFAULT 'pro' CHECK (tier IN ('free', 'pro')),
  badge_en TEXT NOT NULL DEFAULT '',
  badge_fa TEXT NOT NULL DEFAULT '',
  entitlements_json JSONB NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  tier TEXT NOT NULL CHECK (tier IN ('free', 'pro')),
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'canceled')),
  starts_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  payment_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_subs_user ON user_subscriptions(user_id, status, expires_at DESC);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  amount_toman INTEGER NOT NULL CHECK (amount_toman >= 0),
  currency TEXT NOT NULL DEFAULT 'IRT',
  gateway TEXT NOT NULL,
  sandbox BOOLEAN NOT NULL DEFAULT TRUE,
  authority TEXT NOT NULL DEFAULT '',
  ref_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payment_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_authority ON payment_transactions(authority);

CREATE TABLE IF NOT EXISTS usage_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  month_key TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_usage_user_month ON usage_events(user_id, event_type, month_key);

CREATE TABLE IF NOT EXISTS platform_config (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS model_favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, model_key)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS user_learning_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_id TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  quiz_score INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, module_id)
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  filename TEXT NOT NULL,
  format TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  col_count INTEGER NOT NULL DEFAULT 0,
  memory_bytes INTEGER NOT NULL DEFAULT 0,
  columns_json JSONB NOT NULL,
  rows_json JSONB NOT NULL,
  original_rows_json JSONB NOT NULL,
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_datasets_user_proj ON datasets(user_id, project_id);

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  dataset_id TEXT REFERENCES datasets(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  algorithm TEXT NOT NULL,
  problem_type TEXT NOT NULL,
  target_column TEXT,
  feature_columns_json JSONB NOT NULL,
  params_json JSONB NOT NULL,
  metrics_json JSONB NOT NULL,
  artifact_json JSONB NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_models_user_proj ON models(user_id, project_id);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  dataset_id TEXT REFERENCES datasets(id) ON DELETE SET NULL,
  model_id TEXT REFERENCES models(id) ON DELETE SET NULL,
  algorithm TEXT NOT NULL,
  problem_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  config_json JSONB NOT NULL,
  metrics_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_experiments_user_proj ON experiments(user_id, project_id);

CREATE TABLE IF NOT EXISTS advanced_ml_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  algorithm_id TEXT NOT NULL,
  config_json JSONB NOT NULL,
  result_json JSONB NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_adv_ml_user ON advanced_ml_runs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rl_training_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  environment_id TEXT NOT NULL,
  algorithm_id TEXT NOT NULL,
  episodes INTEGER NOT NULL,
  config_json JSONB NOT NULL,
  summary_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rl_runs_user ON rl_training_runs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- Seed Commercial Subscription Plans (exact Toman pricing; identical Pro capabilities)
INSERT INTO subscription_plans (id, slug, name_en, name_fa, description_en, description_fa, price_toman, duration_days, tier, badge_en, badge_fa, entitlements_json, sort_order, is_active)
VALUES
  (
    'plan_pro_monthly',
    'monthly',
    'Pro Monthly',
    'پرو ماهانه',
    'Full access to all ML, DL, RL, RAG, and AI capabilities for 30 days.',
    'دسترسی کامل به تمام الگوریتم‌ها، شبکه عصبی، یادگیری تقویتی و استودیو RAG به مدت ۳۰ روز.',
    200000,
    30,
    'pro',
    '',
    '',
    '{"all_ml_algorithms":true,"advanced_ml_studios":true,"nn_studio":true,"nn_chat":true,"rl_studio":true,"rag_studio":true,"ai_assistant":true,"code_export":true,"max_projects":50,"max_datasets":200,"max_trained_models_per_month":500,"max_nn_runs_per_month":200,"max_rag_documents":500,"max_ai_messages_per_month":2000}'::jsonb,
    1,
    TRUE
  ),
  (
    'plan_pro_quarterly',
    'quarterly',
    'Pro Quarterly',
    'پرو سه‌ماهه',
    'Identical full Pro capabilities for 90 days.',
    'همان امکانات کامل پرو به مدت ۹۰ روز با ۸٪ صرفه‌جویی.',
    550000,
    90,
    'pro',
    'Save 8%',
    '۸٪ صرفه‌جویی',
    '{"all_ml_algorithms":true,"advanced_ml_studios":true,"nn_studio":true,"nn_chat":true,"rl_studio":true,"rag_studio":true,"ai_assistant":true,"code_export":true,"max_projects":50,"max_datasets":200,"max_trained_models_per_month":500,"max_nn_runs_per_month":200,"max_rag_documents":500,"max_ai_messages_per_month":2000}'::jsonb,
    2,
    TRUE
  ),
  (
    'plan_pro_yearly',
    'yearly',
    'Pro Yearly',
    'پرو سالانه',
    'Identical full Pro capabilities for 365 days — best value.',
    'همان امکانات کامل پرو به مدت ۳۶۵ روز — به‌صرفه‌ترین انتخاب.',
    1500000,
    365,
    'pro',
    'Best Value',
    'به‌صرفه‌ترین',
    '{"all_ml_algorithms":true,"advanced_ml_studios":true,"nn_studio":true,"nn_chat":true,"rl_studio":true,"rag_studio":true,"ai_assistant":true,"code_export":true,"max_projects":50,"max_datasets":200,"max_trained_models_per_month":500,"max_nn_runs_per_month":200,"max_rag_documents":500,"max_ai_messages_per_month":2000}'::jsonb,
    3,
    TRUE
  )
ON CONFLICT (id) DO NOTHING;
