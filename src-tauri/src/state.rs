use std::sync::atomic::AtomicBool;

use crate::db::Database;
use crate::orchestrator::ActiveRunRegistry;

pub struct AppState {
    pub db: Database,
    pub master_key: [u8; 32],
    pub key_storage_mode: String,
    pub session_id: String,
    pub session_started_at: i64,
    pub belt_paused: AtomicBool,
    pub active_runs: ActiveRunRegistry,
}
