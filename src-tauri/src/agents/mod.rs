pub mod agy;
pub mod claude;
pub mod protocol;

use std::collections::HashMap;

use tokio::sync::{mpsc, watch};

use crate::error::{AppError, AppResult};
use crate::vault::scrubber::build_sanitized_cli_env;

#[derive(Debug, Clone)]
pub struct AgentRunRequest {
    pub runner_id: String,
    pub cli_binary: String,
    pub model_id: String,
    pub worktree_path: String,
    pub prompt: String,
    pub resume_session_id: Option<String>,
    pub station_secrets: Vec<(String, String)>,
    pub all_secrets_for_scrub: Vec<(String, String)>,
}

#[derive(Debug, Clone)]
pub enum AgentEvent {
    TextChunk(String),
    ToolActivity(String),
}

#[derive(Debug, Clone)]
pub struct AgentRunResult {
    pub full_text: String,
    pub cli_session_id: Option<String>,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cached_tokens: i64,
}

pub async fn execute_agent_run(
    req: &AgentRunRequest,
    event_tx: mpsc::Sender<AgentEvent>,
    cancel_rx: watch::Receiver<bool>,
) -> AppResult<AgentRunResult> {
    let base_env: HashMap<String, String> = std::env::vars().collect();
    // Always strip paid LLM API keys so monthly plans are used cleanly
    let sanitized_env = build_sanitized_cli_env(base_env, &req.station_secrets, true);

    match req.runner_id.as_str() {
        "agy" => agy::run_agy(req, sanitized_env, event_tx, cancel_rx).await,
        "claude" => claude::run_claude(req, sanitized_env, event_tx, cancel_rx).await,
        other => Err(AppError::Validation(format!(
            "Runner desconhecido: {other}"
        ))),
    }
}
