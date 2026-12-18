use tauri::State;

use crate::error::AppResult;
use crate::models::{StationConfig, UpdateStationConfigInput};
use crate::state::AppState;

#[tauri::command]
pub fn list_station_configs(
    state: State<'_, AppState>,
    repo_id: Option<String>,
) -> AppResult<Vec<StationConfig>> {
    state.db.list_station_configs(repo_id.as_deref())
}

#[tauri::command]
pub fn update_station_config(
    state: State<'_, AppState>,
    input: UpdateStationConfigInput,
) -> AppResult<StationConfig> {
    state.db.update_station_config(input)
}
