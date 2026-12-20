import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, "ml_studio.db");
export const db = new DatabaseSync(DB_PATH);

export function initDatabase(): void {
  db.exec(`PRAGMA journal_mode = WAL;`);
  db.exec(`PRAGMA foreign_keys = ON;`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const row = db.prepare("SELECT MAX(version) as v FROM schema_version").get() as { v: number | null } | undefined;
  const currentVersion = row?.v ?? 0;

  if (currentVersion < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        active_dataset_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        filename TEXT NOT NULL,
        format TEXT NOT NULL,
        row_count INTEGER NOT NULL DEFAULT 0,
        col_count INTEGER NOT NULL DEFAULT 0,
        memory_bytes INTEGER NOT NULL DEFAULT 0,
        columns_json TEXT NOT NULL,
        rows_json TEXT NOT NULL,
        original_rows_json TEXT NOT NULL,
        history_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS models (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        dataset_id TEXT,
        name TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        problem_type TEXT NOT NULL,
        target_column TEXT,
        feature_columns_json TEXT NOT NULL,
        params_json TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        artifact_json TEXT NOT NULL,
        version TEXT NOT NULL DEFAULT '1.0.0',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS experiments (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        dataset_id TEXT,
        model_id TEXT,
        algorithm TEXT NOT NULL,
        problem_type TEXT NOT NULL,
        status TEXT NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        config_json TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS learning_progress (
        module_id INTEGER PRIMARY KEY,
        completed INTEGER NOT NULL DEFAULT 0,
        quiz_score INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        provider TEXT,
        model TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS saved_charts (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        dataset_id TEXT NOT NULL,
        title TEXT NOT NULL,
        config_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      INSERT INTO schema_version (version, applied_at) VALUES (1, datetime('now'));
    `);
  }

  if (currentVersion < 2) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS nn_models (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        dataset_id TEXT,
        dataset_name TEXT DEFAULT '',
        name TEXT NOT NULL,
        task_type TEXT NOT NULL,
        architecture_json TEXT NOT NULL,
        feature_columns_json TEXT NOT NULL,
        target_column TEXT NOT NULL,
        training_params_json TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        history_json TEXT NOT NULL DEFAULT '[]',
        feature_importance_json TEXT NOT NULL DEFAULT '[]',
        backend_engine TEXT NOT NULL DEFAULT 'node-cpu-engine',
        device TEXT NOT NULL DEFAULT 'cpu',
        model_file_ref TEXT NOT NULL,
        version TEXT NOT NULL DEFAULT '1.0.0',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS nn_training_runs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        dataset_id TEXT,
        model_id TEXT,
        task_type TEXT NOT NULL,
        status TEXT NOT NULL,
        backend_engine TEXT NOT NULL,
        device TEXT NOT NULL,
        epochs_completed INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        config_json TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        history_json TEXT NOT NULL DEFAULT '[]',
        error_message TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS nn_chat_messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        model_id TEXT,
        mode TEXT NOT NULL DEFAULT 'auto',
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      INSERT INTO schema_version (version, applied_at) VALUES (2, datetime('now'));
    `);
  }

  if (currentVersion < 3) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS embedding_configs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider TEXT NOT NULL,
        model_name TEXT NOT NULL,
        dimensions INTEGER NOT NULL DEFAULT 384,
        batch_size INTEGER NOT NULL DEFAULT 32,
        normalize_vectors INTEGER NOT NULL DEFAULT 1,
        device TEXT NOT NULL DEFAULT 'auto',
        endpoint_url TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS knowledge_bases (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        chunking_strategy TEXT NOT NULL DEFAULT 'recursive',
        chunk_size INTEGER NOT NULL DEFAULT 512,
        chunk_overlap INTEGER NOT NULL DEFAULT 64,
        min_chunk_length INTEGER NOT NULL DEFAULT 40,
        max_chunk_length INTEGER NOT NULL DEFAULT 2000,
        separators_json TEXT NOT NULL DEFAULT '["\\n\\n","\\n",". "," "]',
        preserve_headings INTEGER NOT NULL DEFAULT 1,
        preserve_metadata INTEGER NOT NULL DEFAULT 1,
        remove_empty_chunks INTEGER NOT NULL DEFAULT 1,
        embedding_provider TEXT NOT NULL DEFAULT 'local_multilingual',
        embedding_model TEXT NOT NULL DEFAULT 'local-multilingual-v1',
        embedding_dimensions INTEGER NOT NULL DEFAULT 384,
        vector_db_type TEXT NOT NULL DEFAULT 'faiss_local',
        index_status TEXT NOT NULL DEFAULT 'empty',
        index_compatible INTEGER NOT NULL DEFAULT 1,
        last_indexed_at TEXT,
        storage_dir TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_projects (
        id TEXT PRIMARY KEY,
        workspace_project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        knowledge_base_id TEXT,
        embedding_provider TEXT NOT NULL DEFAULT 'local_multilingual',
        embedding_model TEXT NOT NULL DEFAULT 'local-multilingual-v1',
        llm_provider TEXT NOT NULL DEFAULT 'gemini',
        llm_model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
        retrieval_config_json TEXT NOT NULL DEFAULT '{}',
        prompt_template_id TEXT,
        pipeline_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (workspace_project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        knowledge_base_id TEXT NOT NULL,
        filename TEXT NOT NULL,
        title TEXT NOT NULL,
        file_type TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'upload',
        source_url TEXT DEFAULT '',
        file_size INTEGER NOT NULL DEFAULT 0,
        page_count INTEGER NOT NULL DEFAULT 1,
        char_count INTEGER NOT NULL DEFAULT 0,
        chunk_count INTEGER NOT NULL DEFAULT 0,
        content_hash TEXT NOT NULL,
        raw_file_path TEXT DEFAULT '',
        extracted_text_path TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'pending',
        error_message TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS document_chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        knowledge_base_id TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        token_estimate INTEGER NOT NULL DEFAULT 0,
        char_count INTEGER NOT NULL DEFAULT 0,
        page_number INTEGER,
        section TEXT DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        embedding_status TEXT NOT NULL DEFAULT 'pending',
        embedding_model TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS vector_indexes (
        id TEXT PRIMARY KEY,
        knowledge_base_id TEXT NOT NULL UNIQUE,
        backend_type TEXT NOT NULL DEFAULT 'faiss_local',
        embedding_provider TEXT NOT NULL,
        embedding_model TEXT NOT NULL,
        dimensions INTEGER NOT NULL DEFAULT 384,
        vector_count INTEGER NOT NULL DEFAULT 0,
        metric TEXT NOT NULL DEFAULT 'cosine',
        index_path TEXT NOT NULL,
        compatible INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'ready',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_pipelines (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        edges_json TEXT NOT NULL DEFAULT '[]',
        is_valid INTEGER NOT NULL DEFAULT 1,
        validation_errors_json TEXT NOT NULL DEFAULT '[]',
        last_executed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS pipeline_nodes (
        id TEXT PRIMARY KEY,
        pipeline_id TEXT NOT NULL,
        node_key TEXT NOT NULL,
        node_type TEXT NOT NULL,
        label TEXT NOT NULL,
        position_x REAL NOT NULL DEFAULT 100,
        position_y REAL NOT NULL DEFAULT 100,
        config_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        FOREIGN KEY (pipeline_id) REFERENCES rag_pipelines(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS prompt_templates (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        system_prompt TEXT NOT NULL,
        user_prompt_template TEXT NOT NULL,
        context_template TEXT NOT NULL,
        citation_instructions TEXT NOT NULL,
        fallback_behavior TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        versions_json TEXT NOT NULL DEFAULT '[]',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_conversations (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        rag_project_id TEXT,
        knowledge_base_id TEXT,
        title TEXT NOT NULL,
        llm_provider TEXT NOT NULL DEFAULT 'gemini',
        llm_model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
        retrieval_config_json TEXT NOT NULL DEFAULT '{}',
        prompt_template_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS rag_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        citations_json TEXT NOT NULL DEFAULT '[]',
        retrieved_chunks_json TEXT NOT NULL DEFAULT '[]',
        retrieved_count INTEGER NOT NULL DEFAULT 0,
        retrieval_time_ms INTEGER NOT NULL DEFAULT 0,
        generation_time_ms INTEGER NOT NULL DEFAULT 0,
        total_time_ms INTEGER NOT NULL DEFAULT 0,
        grounded_match INTEGER NOT NULL DEFAULT 1,
        provider_used TEXT DEFAULT '',
        model_used TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES rag_conversations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_test_datasets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        knowledge_base_id TEXT,
        name TEXT NOT NULL,
        cases_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_evaluations (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        knowledge_base_id TEXT NOT NULL,
        test_dataset_id TEXT,
        run_name TEXT NOT NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        retrieval_metrics_json TEXT NOT NULL DEFAULT '{}',
        generation_metrics_json TEXT NOT NULL DEFAULT '{}',
        case_results_json TEXT NOT NULL DEFAULT '[]',
        avg_latency_ms REAL NOT NULL DEFAULT 0,
        total_cases INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS indexing_jobs (
        id TEXT PRIMARY KEY,
        knowledge_base_id TEXT NOT NULL,
        job_type TEXT NOT NULL DEFAULT 'index_documents',
        status TEXT NOT NULL DEFAULT 'queued',
        total_documents INTEGER NOT NULL DEFAULT 0,
        processed_documents INTEGER NOT NULL DEFAULT 0,
        total_chunks INTEGER NOT NULL DEFAULT 0,
        processed_chunks INTEGER NOT NULL DEFAULT 0,
        total_embeddings INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL DEFAULT '{}',
        error_message TEXT DEFAULT '',
        started_at TEXT,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS llm_providers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider_type TEXT NOT NULL,
        base_url TEXT NOT NULL,
        default_model TEXT NOT NULL,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        config_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_rag_kb_project ON knowledge_bases(project_id);
      CREATE INDEX IF NOT EXISTS idx_rag_docs_kb ON documents(knowledge_base_id);
      CREATE INDEX IF NOT EXISTS idx_rag_docs_hash ON documents(knowledge_base_id, content_hash);
      CREATE INDEX IF NOT EXISTS idx_rag_chunks_kb ON document_chunks(knowledge_base_id);
      CREATE INDEX IF NOT EXISTS idx_rag_chunks_doc ON document_chunks(document_id);
      CREATE INDEX IF NOT EXISTS idx_rag_msgs_conv ON rag_messages(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_rag_jobs_kb ON indexing_jobs(knowledge_base_id, status);
      CREATE INDEX IF NOT EXISTS idx_rag_eval_kb ON rag_evaluations(knowledge_base_id);

      INSERT INTO schema_version (version, applied_at) VALUES (3, datetime('now'));
    `);
  }

  if (currentVersion < 4) {
    // Backup existing database file before applying schema v4 migration
    if (currentVersion > 0 && fs.existsSync(DB_PATH)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const backupPath = path.join(DATA_DIR, `ml_studio.db.bak-${stamp}`);
      try {
        db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
        fs.copyFileSync(DB_PATH, backupPath);
      } catch {
        // Non-fatal in constrained filesystems; migration itself uses safe IF NOT EXISTS guards
      }
    }

    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        status TEXT NOT NULL DEFAULT 'active',
        email_verified INTEGER NOT NULL DEFAULT 0,
        preferred_language TEXT NOT NULL DEFAULT 'fa',
        preferred_theme TEXT NOT NULL DEFAULT 'dark',
        avatar_url TEXT DEFAULT '',
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        ip_address TEXT DEFAULT '',
        user_agent TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS email_verifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS subscription_plans (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_fa TEXT NOT NULL,
        description_en TEXT DEFAULT '',
        description_fa TEXT DEFAULT '',
        price_toman INTEGER NOT NULL,
        duration_days INTEGER NOT NULL,
        tier TEXT NOT NULL DEFAULT 'pro',
        is_active INTEGER NOT NULL DEFAULT 1,
        badge_en TEXT DEFAULT '',
        badge_fa TEXT DEFAULT '',
        entitlements_json TEXT NOT NULL DEFAULT '{}',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        plan_slug TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        starts_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        payment_id TEXT,
        auto_renew INTEGER NOT NULL DEFAULT 0,
        canceled_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
      );

      CREATE TABLE IF NOT EXISTS payment_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        plan_slug TEXT NOT NULL,
        amount_toman INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'IRT',
        gateway TEXT NOT NULL,
        sandbox INTEGER NOT NULL DEFAULT 1,
        idempotency_key TEXT NOT NULL UNIQUE,
        authority TEXT DEFAULT '',
        ref_id TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        failure_reason TEXT DEFAULT '',
        refund_reason TEXT DEFAULT '',
        refunded_at TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        verified_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
      );

      CREATE TABLE IF NOT EXISTS usage_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        month_key TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS platform_config (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        description TEXT DEFAULT '',
        updated_by TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_favorites (
        user_id TEXT NOT NULL,
        model_key TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, model_key),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (user_id, key),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_learning_progress (
        user_id TEXT NOT NULL,
        module_id INTEGER NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        quiz_score INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, module_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS advanced_ml_runs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        project_id TEXT NOT NULL,
        dataset_id TEXT,
        category TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        engine TEXT NOT NULL DEFAULT 'native-ts',
        config_json TEXT NOT NULL DEFAULT '{}',
        metrics_json TEXT NOT NULL DEFAULT '{}',
        result_json TEXT NOT NULL DEFAULT '{}',
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rl_training_runs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        project_id TEXT NOT NULL,
        environment TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        episodes INTEGER NOT NULL DEFAULT 0,
        config_json TEXT NOT NULL DEFAULT '{}',
        metrics_json TEXT NOT NULL DEFAULT '{}',
        rewards_json TEXT NOT NULL DEFAULT '[]',
        policy_json TEXT NOT NULL DEFAULT '{}',
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT DEFAULT '',
        target_id TEXT DEFAULT '',
        details_json TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_subs_user ON user_subscriptions(user_id, status, expires_at);
      CREATE INDEX IF NOT EXISTS idx_payments_user ON payment_transactions(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_usage_user_month ON usage_events(user_id, month_key, resource_type);
      CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_adv_ml_user ON advanced_ml_runs(user_id, category);
      CREATE INDEX IF NOT EXISTS idx_rl_runs_user ON rl_training_runs(user_id);
    `);

    const tablesToAddUserId = [
      "projects",
      "datasets",
      "models",
      "experiments",
      "saved_charts",
      "ai_messages",
      "nn_models",
      "nn_training_runs",
      "nn_chat_messages",
      "knowledge_bases",
      "rag_projects",
      "rag_pipelines",
      "prompt_templates",
      "rag_conversations",
      "rag_test_datasets",
      "rag_evaluations",
    ];

    for (const table of tablesToAddUserId) {
      const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!cols.some((c) => c.name === "user_id")) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN user_id TEXT;`);
      }
      db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_user_id ON ${table}(user_id);`);
    }

    db.exec(`INSERT INTO schema_version (version, applied_at) VALUES (4, datetime('now'));`);
  }

  // Ensure data storage directories exist
  const nnDir = path.join(DATA_DIR, "nn_models");
  if (!fs.existsSync(nnDir)) {
    fs.mkdirSync(nnDir, { recursive: true });
  }

  const ragSubDirs = ["documents", "chunks", "vectors", "indexes"];
  const ragRoot = path.join(DATA_DIR, "rag_storage");
  for (const sub of ragSubDirs) {
    const p = path.join(ragRoot, sub);
    if (!fs.existsSync(p)) {
      fs.mkdirSync(p, { recursive: true });
    }
  }

  // Seed subscription plans (integer Toman pricing; all 3 paid plans unlock identical Pro entitlements)
  const proEntitlements = {
    all_ml_algorithms: true,
    advanced_ml_studios: true,
    nn_studio: true,
    nn_chat: true,
    rl_studio: true,
    rag_studio: true,
    ai_assistant: true,
    code_export: true,
    max_projects: 50,
    max_datasets: 200,
    max_trained_models_per_month: 500,
    max_nn_runs_per_month: 200,
    max_rag_documents: 500,
    max_ai_messages_per_month: 2000,
  };

  const nowIso = new Date().toISOString();
  const upsertPlan = db.prepare(`
    INSERT OR IGNORE INTO subscription_plans (
      id, slug, name_en, name_fa, description_en, description_fa,
      price_toman, duration_days, tier, is_active, badge_en, badge_fa,
      entitlements_json, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pro', 1, ?, ?, ?, ?, ?, ?)
  `);

  upsertPlan.run(
    "plan_pro_monthly",
    "monthly",
    "Pro Monthly",
    "پرو ماهانه",
    "Full access to all ML, Deep Learning, RL, RAG, and AI capabilities for 30 days.",
    "دسترسی کامل به تمامی الگوریتم‌های ML، شبکه عصبی، یادگیری تقویتی، RAG و دستیار هوش مصنوعی به مدت ۳۰ روز.",
    200000,
    30,
    "",
    "",
    JSON.stringify(proEntitlements),
    1,
    nowIso,
    nowIso
  );
  upsertPlan.run(
    "plan_pro_quarterly",
    "quarterly",
    "Pro Quarterly",
    "پرو سه‌ماهه",
    "Same full Pro capabilities for 90 days — save 8% compared to monthly billing.",
    "همان امکانات کامل پرو به مدت ۹۰ روز — ۸٪ صرفه‌جویی نسبت به پرداخت ماهانه.",
    550000,
    90,
    "Save 8%",
    "۸٪ صرفه‌جویی",
    JSON.stringify(proEntitlements),
    2,
    nowIso,
    nowIso
  );
  upsertPlan.run(
    "plan_pro_yearly",
    "yearly",
    "Pro Yearly",
    "پرو سالانه",
    "Same full Pro capabilities for 365 days — best value, save 37% annually.",
    "همان امکانات کامل پرو به مدت ۳۶۵ روز — بهترین انتخاب با ۳۷٪ صرفه‌جویی سالانه.",
    1500000,
    365,
    "Best Value",
    "به‌صرفه‌ترین",
    JSON.stringify(proEntitlements),
    3,
    nowIso,
    nowIso
  );

  // Seed default platform configuration (free limits, feature flags, model overrides)
  const defaultPlatformConfig: Record<string, { value: unknown; desc: string }> = {
    free_limits: {
      value: {
        max_projects: 2,
        max_datasets: 5,
        max_trained_models_per_month: 20,
        max_nn_runs_per_month: 2,
        max_rag_documents: 3,
        max_ai_messages_per_month: 25,
      },
      desc: "Configurable usage limits applied to Free plan accounts.",
    },
    feature_flags: {
      value: {
        nn_studio_free_preview: true,
        rag_studio_enabled: true,
        rl_studio_enabled: true,
        python_service_enabled: true,
        registration_enabled: true,
        email_verification_required: false,
      },
      desc: "Global SaaS feature flags managed from the Admin Dashboard.",
    },
    disabled_models: {
      value: [],
      desc: "List of model registry keys disabled globally by admin.",
    },
  };
  const insertCfg = db.prepare(`
    INSERT OR IGNORE INTO platform_config (key, value_json, description, updated_at)
    VALUES (?, ?, ?, ?)
  `);
  for (const [k, obj] of Object.entries(defaultPlatformConfig)) {
    insertCfg.run(k, JSON.stringify(obj.value), obj.desc, nowIso);
  }

  // Ensure at least one default workspace project exists without fabricating fake ML data
  const projCount = db.prepare("SELECT COUNT(*) as c FROM projects").get() as { c: number };
  if (projCount.c === 0) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO projects (id, name, description, notes, active_dataset_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?)
    `).run(
      "proj_default",
      "Default ML Workspace",
      "Primary workspace for dataset exploration, preprocessing, and model experimentation.",
      "",
      now,
      now
    );
  }

  // Seed default RAG prompt template if none exists
  const promptCount = db.prepare("SELECT COUNT(*) as c FROM prompt_templates").get() as { c: number };
  if (promptCount.c === 0) {
    const now = new Date().toISOString();
    const defaultSystemPrompt = [
      "You are a helpful, accurate AI assistant.",
      "Answer the user's question using ONLY the provided context.",
      "If the answer cannot be found in the context, state clearly that the provided documents do not contain enough information.",
      "Cite your sources using the document names and chunk references provided.",
      "Do not invent facts or use unsupported assumptions.",
    ].join("\n");

    const defaultUserTemplate = [
      "Conversation History:",
      "{chat_history}",
      "",
      "Retrieved Context:",
      "{context}",
      "",
      "Available Source Documents: {source_documents}",
      "",
      "User Question: {question}",
    ].join("\n");

    const defaultContextTemplate = "[Source {{index}}: {{document_name}} | Chunk #{{chunk_index}} | Page {{page_number}}]\n{{content}}";
    const defaultCitations = "Reference supporting passages inline like [Source 1] using exact document names and chunk numbers.";
    const defaultFallback = "If no relevant passages are retrieved or the context lacks the answer, explicitly inform the user that the indexed documents do not contain enough information.";

    const initialVersion = [
      {
        version: 1,
        saved_at: now,
        system_prompt: defaultSystemPrompt,
        user_prompt_template: defaultUserTemplate,
        context_template: defaultContextTemplate,
        citation_instructions: defaultCitations,
        fallback_behavior: defaultFallback,
      },
    ];

    db.prepare(`
      INSERT INTO prompt_templates (
        id, project_id, name, description, system_prompt, user_prompt_template, context_template,
        citation_instructions, fallback_behavior, version, versions_json, is_default, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)
    `).run(
      "prm_default_grounded",
      "proj_default",
      "Strict Grounded RAG Assistant",
      "Default retrieval-grounded prompt with mandatory citations and strict anti-hallucination fallback.",
      defaultSystemPrompt,
      defaultUserTemplate,
      defaultContextTemplate,
      defaultCitations,
      defaultFallback,
      JSON.stringify(initialVersion),
      now,
      now
    );
  }

  // Seed default LLM providers if empty
  const llmProvCount = db.prepare("SELECT COUNT(*) as c FROM llm_providers").get() as { c: number };
  if (llmProvCount.c === 0) {
    const now = new Date().toISOString();
    const insertProv = db.prepare(`
      INSERT INTO llm_providers (id, name, provider_type, base_url, default_model, is_enabled, config_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, '{}', ?, ?)
    `);
    insertProv.run("llm_gemini", "Google Gemini (Server-Side)", "gemini", "https://generativelanguage.googleapis.com", "gemini-4-hydrogen", now, now);
    insertProv.run("llm_ollama", "Ollama Local", "ollama", "http://localhost:11434", "llama3.1", now, now);
    insertProv.run("llm_openai_compat", "OpenAI-Compatible API", "openai_compatible", "http://localhost:1234/v1", "local-model", now, now);
  }

  // Default global settings (Persian default language as required)
  const defaultSettings: Record<string, string> = {
    theme: "dark",
    language: "fa",
    ai_provider: "gemini",
    ai_model: "gemini-4-hydrogen",
    ollama_url: "http://localhost:11434",
    ollama_model: "llama3.1",
    openai_base_url: "http://localhost:1234/v1",
    openai_model: "local-model",
    default_test_size: "0.2",
    default_random_state: "42",
    default_cv_folds: "5",
    max_preview_rows: "500",
    log_level: "info",
    rag_experience_mode: "beginner",
    rag_default_top_k: "5",
    rag_default_threshold: "0.15",
    rag_default_embedding_provider: "local_multilingual",
    rag_default_embedding_model: "local-multilingual-v1",
    rag_default_vector_db: "faiss_local",
    rag_max_file_mb: "20",
  };

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }
}

export function getNnModelsBaseDir(): string {
  const dir = path.join(DATA_DIR, "nn_models");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getRagStorageDir(subDir?: "documents" | "chunks" | "vectors" | "indexes"): string {
  const dir = subDir ? path.join(DATA_DIR, "rag_storage", subDir) : path.join(DATA_DIR, "rag_storage");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getDatabasePath(): string {
  return DB_PATH;
}

