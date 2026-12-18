use serde_json::json;
use tauri::{AppHandle, Emitter, State};

use crate::error::{AppError, AppResult};
use crate::github::fetch_open_issues_via_gh;
use crate::models::{
    ChatMessage, CreateManualPackageInput, GitHubSyncResult, Package, PackageDiffResponse,
};
use crate::orchestrator::{next_phase2_stage, start_package_pipeline, PHASE2_PIPELINE};
use crate::state::AppState;
use crate::system::cli_detector::detect_all_clis;
use crate::workspace::worktree::{collect_worktree_diff, remove_worktree};

#[tauri::command]
pub fn list_packages(state: State<'_, AppState>, repo_id: Option<String>) -> AppResult<Vec<Package>> {
    state.db.list_packages(repo_id.as_deref())
}

#[tauri::command]
pub fn create_manual_package(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CreateManualPackageInput,
) -> AppResult<Package> {
    if input.title.trim().is_empty() {
        return Err(AppError::Validation("O título do pacote não pode ser vazio.".into()));
    }
    let labels = input.labels.unwrap_or_else(|| vec!["manual".to_string()]);
    let (mut pkg, _) = state.db.create_package(
        &input.repo_id,
        None,
        None,
        input.title.trim().to_string(),
        input.body.trim().to_string(),
        labels,
    )?;

    if input.runner_override.is_some() || input.model_override.is_some() {
        pkg = state
            .db
            .update_package_model(&pkg.id, input.runner_override, input.model_override)?;
    }

    let _ = app.emit("factory:package_updated", &pkg);

    if input.auto_start.unwrap_or(false) {
        return start_package_pipeline(app, pkg.id, None);
    }

    Ok(pkg)
}

#[tauri::command]
pub fn update_package_model(
    app: AppHandle,
    state: State<'_, AppState>,
    package_id: String,
    runner_override: Option<String>,
    model_override: Option<String>,
) -> AppResult<Package> {
    let updated = state
        .db
        .update_package_model(&package_id, runner_override, model_override)?;
    let _ = app.emit("factory:package_updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn sync_github_issues(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: String,
) -> AppResult<GitHubSyncResult> {
    let repo = state.db.get_repository(&repo_id)?;
    let owner_repo = repo.github_owner_repo.clone().ok_or_else(|| {
        AppError::Validation(
            "Este repositório não possui `owner/repo` do GitHub configurado.".into(),
        )
    })?;

    let overrides = state.db.get_cli_overrides()?;
    let clis = detect_all_clis(&overrides);
    let gh_bin = clis
        .iter()
        .find(|c| c.id == "gh" && c.installed)
        .and_then(|c| c.resolved_path.clone())
        .ok_or_else(|| {
            AppError::Validation(
                "GitHub CLI (`gh`) não encontrada. Instale ou configure o caminho em Cofre .env & CLIs."
                    .into(),
            )
        })?;

    // Prefer GITHUB_TOKEN from Vault if explicitly configured for triage/all
    let station_secrets =
        state
            .db
            .get_decrypted_secrets_for_station(&state.master_key, &repo.id, "triage")?;
    let gh_token = station_secrets
        .iter()
        .find(|(k, _)| k == "GITHUB_TOKEN" || k == "GH_TOKEN")
        .map(|(_, v)| v.as_str());

    let fetched = fetch_open_issues_via_gh(&gh_bin, &owner_repo, &repo.intake_label, gh_token)?;
    let fetched_count = fetched.len();

    let mut created_packages = Vec::new();
    let mut skipped_existing = 0;

    for issue in fetched {
        let (pkg, created) = state.db.create_package(
            &repo.id,
            Some(issue.number),
            Some(issue.url),
            issue.title,
            issue.body,
            issue.labels,
        )?;
        if created {
            let _ = app.emit("factory:package_updated", &pkg);
            created_packages.push(pkg);
        } else {
            skipped_existing += 1;
        }
    }

    Ok(GitHubSyncResult {
        fetched_count,
        created_count: created_packages.len(),
        skipped_existing,
        created_packages,
    })
}

#[tauri::command]
pub fn start_package(app: AppHandle, package_id: String) -> AppResult<Package> {
    start_package_pipeline(app, package_id, None)
}

#[tauri::command]
pub fn pause_package(
    app: AppHandle,
    state: State<'_, AppState>,
    package_id: String,
) -> AppResult<Package> {
    state.active_runs.abort_package(&package_id);
    let pkg = state.db.get_package(&package_id)?;
    let updated = state
        .db
        .update_package_state(&package_id, &pkg.stage, "paused", None)?;
    let _ = app.emit("factory:package_updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn approve_package_step(
    app: AppHandle,
    state: State<'_, AppState>,
    package_id: String,
) -> AppResult<Package> {
    let pkg = state.db.get_package(&package_id)?;

    // If package finished Coder and was in Human Review, mark as done
    if pkg.stage == "coder" && pkg.human_reason.as_deref() == Some("review") {
        let done_pkg = state
            .db
            .update_package_state(&package_id, "done", "done", None)?;
        let _ = app.emit("factory:package_updated", &done_pkg);
        return Ok(done_pkg);
    }

    if let Some(next_stage) = next_phase2_stage(&pkg.stage) {
        if PHASE2_PIPELINE.contains(&next_stage) {
            if let Ok(handoff_msg) = state.db.append_chat_message(
                &package_id,
                &pkg.stage,
                "system",
                "handoff",
                json!({
                    "fromStation": pkg.stage,
                    "toStation": next_stage,
                    "summary": "Aprovado pelo humano para avançar na esteira."
                }),
            ) {
                let _ = app.emit("factory:chat_message", &handoff_msg);
            }
            return start_package_pipeline(app, package_id, Some(next_stage.to_string()));
        }
    }

    let done_pkg = state
        .db
        .update_package_state(&package_id, "done", "done", None)?;
    let _ = app.emit("factory:package_updated", &done_pkg);
    Ok(done_pkg)
}

#[tauri::command]
pub fn send_package_message(
    app: AppHandle,
    state: State<'_, AppState>,
    package_id: String,
    text: String,
    interrupt_if_running: Option<bool>,
) -> AppResult<ChatMessage> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("A mensagem não pode estar vazia.".into()));
    }

    let pkg = state.db.get_package(&package_id)?;
    let active_stage = if pkg.stage == "intake" {
        "triage".to_string()
    } else {
        pkg.stage.clone()
    };

    let msg = state.db.append_chat_message(
        &package_id,
        &active_stage,
        "human",
        "text",
        json!({ "text": trimmed }),
    )?;
    let _ = app.emit("factory:chat_message", &msg);

    let was_running = state.active_runs.is_running(&package_id);
    if was_running && interrupt_if_running.unwrap_or(true) {
        state.active_runs.abort_package(&package_id);
        let _ = start_package_pipeline(app, package_id, Some(active_stage));
    } else if !was_running && pkg.status != "done" {
        let _ = start_package_pipeline(app, package_id, Some(active_stage));
    }

    Ok(msg)
}

#[tauri::command]
pub fn send_back_to_coder(
    app: AppHandle,
    state: State<'_, AppState>,
    package_id: String,
    feedback: String,
) -> AppResult<Package> {
    let trimmed = feedback.trim();
    if !trimmed.is_empty() {
        let msg = state.db.append_chat_message(
            &package_id,
            "coder",
            "human",
            "text",
            json!({ "text": trimmed }),
        )?;
        let _ = app.emit("factory:chat_message", &msg);
    }

    let handoff = state.db.append_chat_message(
        &package_id,
        "human",
        "system",
        "handoff",
        json!({
            "fromStation": "human_review",
            "toStation": "coder",
            "summary": if trimmed.is_empty() { "Devolvido para ajustes no Coder." } else { trimmed }
        }),
    )?;
    let _ = app.emit("factory:chat_message", &handoff);

    start_package_pipeline(app, package_id, Some("coder".to_string()))
}

#[tauri::command]
pub fn list_package_chat(
    state: State<'_, AppState>,
    package_id: String,
) -> AppResult<Vec<ChatMessage>> {
    state.db.list_chat_messages(&package_id)
}

#[tauri::command]
pub fn get_package_diff(
    state: State<'_, AppState>,
    package_id: String,
) -> AppResult<PackageDiffResponse> {
    let pkg = state.db.get_package(&package_id)?;
    let all_secrets = state.db.get_all_decrypted_secrets(&state.master_key)?;
    collect_worktree_diff(pkg.branch_name, pkg.worktree_path, &all_secrets)
}

#[tauri::command]
pub fn delete_package(
    state: State<'_, AppState>,
    package_id: String,
    cleanup_worktree: Option<bool>,
) -> AppResult<()> {
    state.active_runs.abort_package(&package_id);
    let pkg = state.db.get_package(&package_id)?;
    if cleanup_worktree.unwrap_or(true) {
        if let (Ok(repo), Some(wt)) = (state.db.get_repository(&pkg.repo_id), pkg.worktree_path.as_deref()) {
            let _ = remove_worktree(&repo.local_path, wt);
        }
    }
    state.db.delete_package(&package_id)
}
