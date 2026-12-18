use std::sync::atomic::Ordering;
use tauri::State;

use crate::error::AppResult;
use crate::models::BootstrapState;
use crate::state::AppState;
use crate::system::cli_detector::detect_all_clis;

#[tauri::command]
pub fn get_bootstrap_state(state: State<'_, AppState>) -> AppResult<BootstrapState> {
    let repositories = state.db.list_repositories()?;
    let station_configs = state.db.list_station_configs(None)?;
    let overrides = state.db.get_cli_overrides()?;
    let clis = detect_all_clis(&overrides);
    let secrets = state.db.list_secrets()?;
    let packages = state.db.list_packages(None)?;
    let token_usage = state
        .db
        .get_token_usage_summary(&state.session_id, state.session_started_at)?;

    Ok(BootstrapState {
        belt_paused: state.belt_paused.load(Ordering::SeqCst),
        key_storage_mode: state.key_storage_mode.clone(),
        repositories,
        station_configs,
        clis,
        secrets,
        packages,
        token_usage,
    })
}

#[tauri::command]
pub fn toggle_belt_pause(state: State<'_, AppState>, paused: bool) -> AppResult<bool> {
    state.belt_paused.store(paused, Ordering::SeqCst);
    if paused {
        state.active_runs.abort_all();
    }
    Ok(paused)
}
