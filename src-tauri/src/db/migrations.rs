use rusqlite::Connection;

use crate::error::AppResult;

const MIGRATION_001: &str = r#"
CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    local_path TEXT NOT NULL UNIQUE,
    github_owner_repo TEXT,
    default_branch TEXT NOT NULL DEFAULT 'dev',
    intake_label TEXT NOT NULL DEFAULT 'factory:ready',
    max_worktrees INTEGER NOT NULL DEFAULT 4,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS station_configs (
    id TEXT PRIMARY KEY,
    repo_id TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    station_key TEXT NOT NULL,
    display_name TEXT NOT NULL,
    runner_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    max_retries INTEGER NOT NULL DEFAULT 3,
    require_human_gate INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL,
    UNIQUE(repo_id, station_key)
);

CREATE TABLE IF NOT EXISTS secrets (
    id TEXT PRIMARY KEY,
    repo_id TEXT REFERENCES repositories(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    encrypted_value BLOB NOT NULL,
    nonce BLOB NOT NULL,
    masked_value TEXT NOT NULL,
    allowed_stations_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_secrets_global_name
    ON secrets(name) WHERE repo_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_secrets_repo_name
    ON secrets(repo_id, name) WHERE repo_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS cli_settings (
    cli_id TEXT PRIMARY KEY,
    custom_path TEXT,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS token_usage_ledger (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    package_id TEXT,
    station TEXT NOT NULL,
    runner_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cached_tokens INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_created_at ON token_usage_ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_session_id ON token_usage_ledger(session_id);
"#;

const MIGRATION_002: &str = r#"
CREATE TABLE IF NOT EXISTS packages (
    id TEXT PRIMARY KEY,
    repo_id TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    github_issue_number INTEGER,
    github_url TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    labels_json TEXT NOT NULL DEFAULT '[]',
    stage TEXT NOT NULL DEFAULT 'intake',
    status TEXT NOT NULL DEFAULT 'queued',
    human_reason TEXT,
    branch_name TEXT,
    worktree_path TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_packages_repo_issue
    ON packages(repo_id, github_issue_number)
    WHERE github_issue_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_packages_repo_stage
    ON packages(repo_id, stage, status);

CREATE TABLE IF NOT EXISTS package_runs (
    id TEXT PRIMARY KEY,
    package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    station_key TEXT NOT NULL,
    runner_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    cli_session_id TEXT,
    status TEXT NOT NULL,
    handoff_summary TEXT,
    started_at INTEGER NOT NULL,
    finished_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_runs_package
    ON package_runs(package_id, started_at);

CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    station_key TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    kind TEXT NOT NULL,
    content_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_package_time
    ON chat_messages(package_id, created_at);
"#;

pub fn run(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(MIGRATION_001)?;
    conn.execute_batch(MIGRATION_002)?;
    migrate_003_package_model_overrides(conn)?;
    Ok(())
}

fn migrate_003_package_model_overrides(conn: &Connection) -> AppResult<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(packages)")?;
    let cols: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<Vec<_>, _>>()?;

    if !cols.iter().any(|c| c == "runner_override") {
        conn.execute("ALTER TABLE packages ADD COLUMN runner_override TEXT", [])?;
    }
    if !cols.iter().any(|c| c == "model_override") {
        conn.execute("ALTER TABLE packages ADD COLUMN model_override TEXT", [])?;
    }

    // Reset legacy hardcoded model IDs on agy stations to 'default' so CLI picks a valid local model.
    conn.execute(
        "UPDATE station_configs
         SET model_id = 'default'
         WHERE runner_id = 'agy'
           AND model_id IN ('gemini-2.5-pro', 'gemini-2.5-flash', 'claude-sonnet-4', 'claude-haiku-3.5')",
        [],
    )?;

    Ok(())
}
