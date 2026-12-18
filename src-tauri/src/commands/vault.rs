use std::fs;
use tauri::State;

use crate::error::AppResult;
use crate::models::{EnvImportResult, SaveSecretInput, SecretListItem};
use crate::state::AppState;
use crate::vault::env_parser::parse_env_content;

#[tauri::command]
pub fn list_secrets(state: State<'_, AppState>) -> AppResult<Vec<SecretListItem>> {
    state.db.list_secrets()
}

#[tauri::command]
pub fn save_secret(
    state: State<'_, AppState>,
    input: SaveSecretInput,
) -> AppResult<SecretListItem> {
    let (item, _) = state.db.save_secret(&state.master_key, input)?;
    Ok(item)
}

#[tauri::command]
pub fn reveal_secret(state: State<'_, AppState>, secret_id: String) -> AppResult<String> {
    state.db.reveal_secret(&state.master_key, &secret_id)
}

#[tauri::command]
pub fn delete_secret(state: State<'_, AppState>, secret_id: String) -> AppResult<()> {
    state.db.delete_secret(&secret_id)
}

#[tauri::command]
pub fn import_env_text(
    state: State<'_, AppState>,
    raw_content: String,
    repo_id: Option<String>,
    allowed_stations: Vec<String>,
) -> AppResult<EnvImportResult> {
    import_env_internal(&state, &raw_content, repo_id, allowed_stations)
}

#[tauri::command]
pub fn import_env_file(
    state: State<'_, AppState>,
    file_path: String,
    repo_id: Option<String>,
    allowed_stations: Vec<String>,
) -> AppResult<EnvImportResult> {
    let raw_content = fs::read_to_string(&file_path)?;
    import_env_internal(&state, &raw_content, repo_id, allowed_stations)
}

fn import_env_internal(
    state: &AppState,
    raw_content: &str,
    repo_id: Option<String>,
    allowed_stations: Vec<String>,
) -> AppResult<EnvImportResult> {
    let parsed = parse_env_content(raw_content);
    let mut imported_count = 0;
    let mut updated_count = 0;
    let mut names = Vec::with_capacity(parsed.entries.len());

    let stations = if allowed_stations.is_empty() {
        vec!["coder".to_string(), "qa".to_string()]
    } else {
        allowed_stations
    };

    for entry in parsed.entries {
        if entry.value.is_empty() {
            continue;
        }
        let (item, was_updated) = state.db.save_secret(
            &state.master_key,
            SaveSecretInput {
                id: None,
                repo_id: repo_id.clone(),
                name: entry.name,
                value: entry.value,
                allowed_stations: stations.clone(),
            },
        )?;
        if was_updated {
            updated_count += 1;
        } else {
            imported_count += 1;
        }
        names.push(item.name);
    }

    Ok(EnvImportResult {
        imported_count,
        updated_count,
        skipped_lines: parsed.skipped_lines,
        names,
    })
}
