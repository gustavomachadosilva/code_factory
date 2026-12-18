use tauri::State;

use crate::error::AppResult;
use crate::models::{CliStatus, TokenUsageSummary};
use crate::state::AppState;
use crate::system::cli_detector::detect_all_clis;

#[tauri::command]
pub fn detect_clis(state: State<'_, AppState>) -> AppResult<Vec<CliStatus>> {
    let overrides = state.db.get_cli_overrides()?;
    Ok(detect_all_clis(&overrides))
}

#[tauri::command]
pub fn set_cli_path(
    state: State<'_, AppState>,
    cli_id: String,
    custom_path: Option<String>,
) -> AppResult<Vec<CliStatus>> {
    state.db.set_cli_override(&cli_id, custom_path)?;
    let overrides = state.db.get_cli_overrides()?;
    Ok(detect_all_clis(&overrides))
}

#[tauri::command]
pub fn get_token_usage_summary(state: State<'_, AppState>) -> AppResult<TokenUsageSummary> {
    state
        .db
        .get_token_usage_summary(&state.session_id, state.session_started_at)
}

#[tauri::command]
pub fn set_weekly_token_cap(
    state: State<'_, AppState>,
    weekly_cap_tokens: i64,
) -> AppResult<TokenUsageSummary> {
    state.db.set_weekly_token_cap(weekly_cap_tokens)?;
    state
        .db
        .get_token_usage_summary(&state.session_id, state.session_started_at)
}

#[tauri::command]
pub fn set_token_caps(
    state: State<'_, AppState>,
    session_cap_tokens: i64,
    weekly_cap_tokens: i64,
) -> AppResult<TokenUsageSummary> {
    state.db.set_session_token_cap(session_cap_tokens)?;
    state.db.set_weekly_token_cap(weekly_cap_tokens)?;
    state
        .db
        .get_token_usage_summary(&state.session_id, state.session_started_at)
}
