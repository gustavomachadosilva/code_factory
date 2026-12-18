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

pub fn run(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(MIGRATION_001)?;
    Ok(())
}
