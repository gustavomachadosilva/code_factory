use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::sync::Mutex;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::{mpsc, watch};

use crate::agents::protocol::{build_station_prompt, parse_agent_protocol};
use crate::agents::{execute_agent_run, AgentEvent, AgentRunRequest};
use crate::error::{AppError, AppResult};
use crate::models::{Package, StreamChunkPayload};
use crate::state::AppState;
use crate::system::cli_detector::detect_all_clis;
use crate::workspace::worktree::ensure_worktree;

pub const PHASE2_PIPELINE: &[&str] = &["triage", "architect", "coder"];

pub struct ActiveRunRegistry {
    cancel_senders: Mutex<HashMap<String, watch::Sender<bool>>>,
}

impl ActiveRunRegistry {
    pub fn new() -> Self {
        Self {
            cancel_senders: Mutex::new(HashMap::new()),
        }
    }

    pub fn register(&self, package_id: &str) -> watch::Receiver<bool> {
        let (tx, rx) = watch::channel(false);
        let mut map = self.cancel_senders.lock().expect("active runs lock");
        if let Some(prev) = map.insert(package_id.to_string(), tx) {
            let _ = prev.send(true);
        }
        rx
    }

    pub fn unregister(&self, package_id: &str) {
        let mut map = self.cancel_senders.lock().expect("active runs lock");
        map.remove(package_id);
    }

    pub fn is_running(&self, package_id: &str) -> bool {
        let map = self.cancel_senders.lock().expect("active runs lock");
        map.contains_key(package_id)
    }

    pub fn abort_package(&self, package_id: &str) -> bool {
        let mut map = self.cancel_senders.lock().expect("active runs lock");
        if let Some(tx) = map.remove(package_id) {
            let _ = tx.send(true);
            true
        } else {
            false
        }
    }

    pub fn abort_all(&self) {
        let mut map = self.cancel_senders.lock().expect("active runs lock");
        for (_, tx) in map.drain() {
            let _ = tx.send(true);
        }
    }
}

pub fn next_phase2_stage(current: &str) -> Option<&'static str> {
    match current {
        "intake" => Some("triage"),
        "triage" => Some("architect"),
        "architect" => Some("coder"),
        _ => None,
    }
}

pub fn start_package_pipeline(
    app: AppHandle,
    package_id: String,
    target_stage_override: Option<String>,
) -> AppResult<Package> {
    let state = app.state::<AppState>();
    if state.belt_paused.load(Ordering::SeqCst) {
        return Err(AppError::Validation(
            "A esteira está pausada. Retome a esteira no topo para executar pacotes.".into(),
        ));
    }

    let mut pkg = state.db.get_package(&package_id)?;
    let repo = state.db.get_repository(&pkg.repo_id)?;

    // Enforce max_worktrees if this package doesn't have one yet
    if pkg.worktree_path.is_none() {
        let active_wt = state.db.count_active_worktrees(&repo.id)?;
        if active_wt >= repo.max_worktrees {
            return Err(AppError::Validation(format!(
                "Limite de worktrees ativos atingido ({}/{}). Finalize ou remova um pacote antes de iniciar outro.",
                active_wt, repo.max_worktrees
            )));
        }

        let wt = ensure_worktree(
            &repo.local_path,
            &repo.default_branch,
            pkg.github_issue_number,
            &pkg.id,
        )?;
        pkg = state
            .db
            .update_package_worktree(&pkg.id, &wt.branch_name, &wt.worktree_path)?;
    }

    let start_stage = target_stage_override.unwrap_or_else(|| {
        if pkg.stage == "intake" {
            "triage".to_string()
        } else {
            pkg.stage.clone()
        }
    });

    pkg = state
        .db
        .update_package_state(&pkg.id, &start_stage, "running", None)?;
    let _ = app.emit("factory:package_updated", &pkg);

    let app_clone = app.clone();
    let pkg_id_clone = pkg.id.clone();

    tauri::async_runtime::spawn(async move {
        run_pipeline_loop(app_clone, pkg_id_clone, start_stage).await;
    });

    Ok(pkg)
}

async fn run_pipeline_loop(app: AppHandle, package_id: String, initial_stage: String) {
    let mut current_stage = initial_stage;

    loop {
        let state = app.state::<AppState>();
        if state.belt_paused.load(Ordering::SeqCst) {
            if let Ok(paused_pkg) =
                state
                    .db
                    .update_package_state(&package_id, &current_stage, "paused", None)
            {
                let _ = app.emit("factory:package_updated", &paused_pkg);
            }
            break;
        }

        let Ok(pkg) = state.db.get_package(&package_id) else {
            break;
        };
        let Ok(stations) = state.db.list_station_configs(Some(&pkg.repo_id)) else {
            break;
        };
        let Some(station_cfg) = stations.iter().find(|s| s.station_key == current_stage) else {
            break;
        };

        let Some(worktree_path) = pkg.worktree_path.clone() else {
            break;
        };

        let effective_runner = pkg
            .runner_override
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| station_cfg.runner_id.clone());
        let effective_model = pkg
            .model_override
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| station_cfg.model_id.clone());

        // Resolve CLI binary
        let overrides = state.db.get_cli_overrides().unwrap_or_default();
        let clis = detect_all_clis(&overrides);
        let cli_binary = clis
            .iter()
            .find(|c| c.id == effective_runner && c.installed)
            .and_then(|c| c.resolved_path.clone());

        let Some(binary_path) = cli_binary else {
            let err_msg = format!(
                "CLI '{}' não encontrada para a estação {}. Configure o caminho no Cofre .env & CLIs.",
                effective_runner, station_cfg.display_name
            );
            record_error_and_pause(&app, &package_id, &current_stage, &err_msg);
            break;
        };

        let chat_history = state.db.list_chat_messages(&package_id).unwrap_or_default();
        let prompt = build_station_prompt(&current_stage, &pkg, &chat_history);
        let resume_sid = state
            .db
            .latest_cli_session_for_station(&package_id, &current_stage, &effective_runner)
            .ok()
            .flatten();

        let station_secrets = state
            .db
            .get_decrypted_secrets_for_station(&state.master_key, &pkg.repo_id, &current_stage)
            .unwrap_or_default();
        let all_secrets = state
            .db
            .get_all_decrypted_secrets(&state.master_key)
            .unwrap_or_default();

        let Ok(run_record) = state.db.create_package_run(
            &package_id,
            &current_stage,
            &effective_runner,
            &effective_model,
        ) else {
            break;
        };

        if let Ok(running_pkg) =
            state
                .db
                .update_package_state(&package_id, &current_stage, "running", None)
        {
            let _ = app.emit("factory:package_updated", &running_pkg);
        }

        // Reset live stream indicator in UI
        let _ = app.emit(
            "factory:stream_chunk",
            StreamChunkPayload {
                package_id: package_id.clone(),
                station_key: current_stage.clone(),
                text: String::new(),
                reset: true,
            },
        );

        let cancel_rx = state.active_runs.register(&package_id);
        let (event_tx, mut event_rx) = mpsc::channel::<AgentEvent>(128);

        let app_stream = app.clone();
        let pkg_stream = package_id.clone();
        let stage_stream = current_stage.clone();
        let forward_task = tauri::async_runtime::spawn(async move {
            while let Some(ev) = event_rx.recv().await {
                match ev {
                    AgentEvent::TextChunk(chunk) => {
                        let _ = app_stream.emit(
                            "factory:stream_chunk",
                            StreamChunkPayload {
                                package_id: pkg_stream.clone(),
                                station_key: stage_stream.clone(),
                                text: chunk,
                                reset: false,
                            },
                        );
                    }
                    AgentEvent::ToolActivity(tool_label) => {
                        let st = app_stream.state::<AppState>();
                        if let Ok(msg) = st.db.append_chat_message(
                            &pkg_stream,
                            &stage_stream,
                            "agent",
                            "tool",
                            json!({ "label": tool_label }),
                        ) {
                            let _ = app_stream.emit("factory:chat_message", &msg);
                        }
                    }
                }
            }
        });

        let req = AgentRunRequest {
            runner_id: effective_runner.clone(),
            cli_binary: binary_path,
            model_id: effective_model.clone(),
            worktree_path,
            prompt,
            resume_session_id: resume_sid,
            station_secrets,
            all_secrets_for_scrub: all_secrets,
        };

        let result = execute_agent_run(&req, event_tx, cancel_rx).await;
        let _ = forward_task.await;
        state.active_runs.unregister(&package_id);

        // Clear transient stream buffer
        let _ = app.emit(
            "factory:stream_chunk",
            StreamChunkPayload {
                package_id: package_id.clone(),
                station_key: current_stage.clone(),
                text: String::new(),
                reset: true,
            },
        );

        match result {
            Err(err) => {
                let err_str = err.to_string();
                let _ = state
                    .db
                    .finish_package_run(&run_record.id, "failed", None, Some(&err_str));
                if err_str.contains("interrompida") {
                    if let Ok(paused) =
                        state
                            .db
                            .update_package_state(&package_id, &current_stage, "paused", None)
                    {
                        let _ = app.emit("factory:package_updated", &paused);
                    }
                } else {
                    record_error_and_pause(&app, &package_id, &current_stage, &err_str);
                }
                break;
            }
            Ok(output) => {
                // Record tokens in ledger & emit update
                let _ = state.db.record_token_usage(
                    &state.session_id,
                    Some(&package_id),
                    &current_stage,
                    &effective_runner,
                    &effective_model,
                    output.input_tokens,
                    output.output_tokens,
                    output.cached_tokens,
                    None,
                );
                if let Ok(usage) = state
                    .db
                    .get_token_usage_summary(&state.session_id, state.session_started_at)
                {
                    let _ = app.emit("factory:token_usage_updated", &usage);
                }

                let parsed = parse_agent_protocol(&output.full_text);

                if !parsed.display_text.is_empty() {
                    if let Ok(msg) = state.db.append_chat_message(
                        &package_id,
                        &current_stage,
                        "agent",
                        "text",
                        json!({
                            "text": parsed.display_text,
                            "runnerId": effective_runner,
                            "modelId": effective_model
                        }),
                    ) {
                        let _ = app.emit("factory:chat_message", &msg);
                    }
                }

                // Case 1: Agent asked a question (?)
                if let Some(q) = parsed.question {
                    let _ = state.db.finish_package_run(
                        &run_record.id,
                        "waiting_human",
                        output.cli_session_id.as_deref(),
                        None,
                    );
                    if let Ok(q_msg) = state.db.append_chat_message(
                        &package_id,
                        &current_stage,
                        "agent",
                        "question",
                        json!({
                            "question": q.question,
                            "options": q.options,
                            "answered": false
                        }),
                    ) {
                        let _ = app.emit("factory:chat_message", &q_msg);
                    }
                    if let Ok(waiting_pkg) = state.db.update_package_state(
                        &package_id,
                        &current_stage,
                        "waiting_human",
                        Some("question"),
                    ) {
                        let _ = app.emit("factory:package_updated", &waiting_pkg);
                        send_native_notification(
                            &app,
                            &format!("Dúvida em {}", waiting_pkg.title),
                            &q.question,
                        );
                    }
                    break;
                }

                // Station finished cleanly
                let handoff_summary = parsed
                    .handoff
                    .as_ref()
                    .map(|h| h.summary.clone())
                    .unwrap_or_else(|| {
                        parsed
                            .display_text
                            .lines()
                            .next()
                            .unwrap_or("Estação concluída.")
                            .chars()
                            .take(200)
                            .collect()
                    });

                let _ = state.db.finish_package_run(
                    &run_record.id,
                    "completed",
                    output.cli_session_id.as_deref(),
                    Some(&handoff_summary),
                );

                if current_stage == "triage" && !handoff_summary.is_empty() {
                    let _ = state.db.update_package_summary(&package_id, &handoff_summary);
                }

                // Case 2: Human Gate configured on this station
                if station_cfg.require_human_gate {
                    if let Ok(waiting_pkg) = state.db.update_package_state(
                        &package_id,
                        &current_stage,
                        "waiting_human",
                        Some("gate"),
                    ) {
                        let _ = app.emit("factory:package_updated", &waiting_pkg);
                        send_native_notification(
                            &app,
                            &format!("Aprovação pendente: {}", waiting_pkg.title),
                            &format!("{} aguardando aprovação para avançar.", station_cfg.display_name),
                        );
                    }
                    break;
                }

                // Case 3: Advance to next Phase 2 station or park for review after Coder
                if let Some(next_stage) = next_phase2_stage(&current_stage) {
                    if PHASE2_PIPELINE.contains(&next_stage) {
                        if let Ok(handoff_msg) = state.db.append_chat_message(
                            &package_id,
                            &current_stage,
                            "system",
                            "handoff",
                            json!({
                                "fromStation": current_stage,
                                "toStation": next_stage,
                                "summary": handoff_summary
                            }),
                        ) {
                            let _ = app.emit("factory:chat_message", &handoff_msg);
                        }
                        current_stage = next_stage.to_string();
                        continue;
                    }
                }

                // Completed Coder -> surface in Human Review Bay for diff inspection
                if let Ok(review_pkg) = state.db.update_package_state(
                    &package_id,
                    &current_stage,
                    "waiting_human",
                    Some("review"),
                ) {
                    let _ = app.emit("factory:package_updated", &review_pkg);
                    send_native_notification(
                        &app,
                        &format!("Pronto para revisão: {}", review_pkg.title),
                        "Código concluído no worktree — revise o diff na Sala Humana.",
                    );
                }
                break;
            }
        }
    }
}

fn record_error_and_pause(app: &AppHandle, package_id: &str, stage: &str, err_msg: &str) {
    let state = app.state::<AppState>();
    if let Ok(msg) = state.db.append_chat_message(
        package_id,
        stage,
        "system",
        "error",
        json!({ "text": err_msg }),
    ) {
        let _ = app.emit("factory:chat_message", &msg);
    }
    if let Ok(failed_pkg) =
        state
            .db
            .update_package_state(package_id, stage, "waiting_human", Some("error"))
    {
        let _ = app.emit("factory:package_updated", &failed_pkg);
    }
}

fn send_native_notification(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}
