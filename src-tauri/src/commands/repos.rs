use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{AddRepositoryInput, RepoInspection, Repository, StationConfig};
use crate::state::AppState;
use crate::system::cli_detector::detect_all_clis;
use crate::system::repo_inspector;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddRepositoryResponse {
    pub repository: Repository,
    pub station_configs: Vec<StationConfig>,
}

#[tauri::command]
pub fn inspect_local_repo(path: String) -> RepoInspection {
    repo_inspector::inspect_local_repo(&path)
}

#[tauri::command]
pub fn list_repositories(state: State<'_, AppState>) -> AppResult<Vec<Repository>> {
    state.db.list_repositories()
}

#[tauri::command]
pub fn add_repository(
    state: State<'_, AppState>,
    input: AddRepositoryInput,
) -> AppResult<AddRepositoryResponse> {
    let inspection = repo_inspector::inspect_local_repo(&input.local_path);
    if !inspection.is_git_repo {
        return Err(AppError::Validation(
            inspection
                .error
                .unwrap_or_else(|| "Selected folder is not a valid Git repository".into()),
        ));
    }

    let overrides = state.db.get_cli_overrides()?;
    let clis = detect_all_clis(&overrides);
    let default_runner = clis
        .iter()
        .find(|c| (c.id == "agy" || c.id == "claude") && c.installed)
        .map(|c| c.id.as_str())
        .unwrap_or("agy");

    let name = input
        .name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(inspection.name);
    let github_owner_repo = input
        .github_owner_repo
        .filter(|s| !s.trim().is_empty())
        .or(inspection.github_owner_repo);
    let intake_label = input
        .intake_label
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "factory:ready".to_string());
    let max_worktrees = input.max_worktrees.unwrap_or(4);

    let repository = state.db.create_repository(
        name,
        inspection.root_path,
        github_owner_repo,
        inspection.default_branch,
        intake_label,
        max_worktrees,
        default_runner,
    )?;

    let station_configs = state.db.list_station_configs(Some(&repository.id))?;
    Ok(AddRepositoryResponse {
        repository,
        station_configs,
    })
}

#[tauri::command]
pub fn remove_repository(state: State<'_, AppState>, repo_id: String) -> AppResult<()> {
    state.db.remove_repository(&repo_id)
}
