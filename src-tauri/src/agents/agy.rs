use std::collections::HashMap;
use std::process::Stdio;

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::{mpsc, watch};

use crate::agents::{AgentEvent, AgentRunRequest, AgentRunResult};
use crate::error::{AppError, AppResult};
use crate::vault::scrubber::scrub_secrets;

pub fn build_agy_args(req: &AgentRunRequest) -> Vec<String> {
    let mut args = vec![
        "--dangerously-skip-permissions".to_string(),
        "--print-timeout=15m".to_string(),
    ];

    if !req.model_id.is_empty() && req.model_id != "default" {
        args.push(format!("--model={}", req.model_id));
    }

    // Attach the prompt directly via `--print=<prompt>` so Go's flag parser
    // never confuses another flag or a leading `-` in the prompt.
    args.push(format!("--print={}", req.prompt));
    args
}

pub async fn run_agy(
    req: &AgentRunRequest,
    env: HashMap<String, String>,
    event_tx: mpsc::Sender<AgentEvent>,
    mut cancel_rx: watch::Receiver<bool>,
) -> AppResult<AgentRunResult> {
    let mut cmd = Command::new(&req.cli_binary);
    cmd.current_dir(&req.worktree_path)
        .env_clear()
        .envs(env)
        .args(build_agy_args(req))
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| {
        AppError::Validation(format!(
            "Falha ao iniciar Antigravity CLI ({}): {e}",
            req.cli_binary
        ))
    })?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::Validation("Could not capture agy stdout".into()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::Validation("Could not capture agy stderr".into()))?;

    let mut stdout_reader = BufReader::new(stdout).lines();
    let stderr_handle = tokio::spawn(async move {
        let mut r = BufReader::new(stderr).lines();
        let mut buf = String::new();
        while let Ok(Some(line)) = r.next_line().await {
            buf.push_str(&line);
            buf.push('\n');
        }
        buf
    });

    let mut accumulated_text = String::new();

    loop {
        tokio::select! {
            _ = cancel_rx.changed() => {
                if *cancel_rx.borrow() {
                    let _ = child.kill().await;
                    return Err(AppError::Validation("Execução interrompida pelo usuário".into()));
                }
            }
            line_res = stdout_reader.next_line() => {
                match line_res {
                    Ok(Some(line)) => {
                        let safe_line = scrub_secrets(&line, &req.all_secrets_for_scrub);
                        accumulated_text.push_str(&safe_line);
                        accumulated_text.push('\n');
                        let _ = event_tx.send(AgentEvent::TextChunk(format!("{safe_line}\n"))).await;
                    }
                    Ok(None) => break,
                    Err(e) => return Err(AppError::Io(e)),
                }
            }
        }
    }

    let status = child.wait().await?;
    let stderr_text = stderr_handle.await.unwrap_or_default();

    if !status.success() {
        let scrubbed_err = scrub_secrets(stderr_text.trim(), &req.all_secrets_for_scrub);
        return Err(AppError::Validation(format!(
            "agy finalizou com erro ({}): {}",
            status,
            if scrubbed_err.is_empty() {
                "sem detalhes no stderr".to_string()
            } else {
                scrubbed_err
            }
        )));
    }

    // Estimate tokens conservatively (~4 chars/token) when CLI print mode doesn't emit raw counts
    let est_input = ((req.prompt.len() as i64) / 4).max(1);
    let est_output = ((accumulated_text.len() as i64) / 4).max(1);

    Ok(AgentRunResult {
        full_text: accumulated_text,
        cli_session_id: None,
        input_tokens: est_input,
        output_tokens: est_output,
        cached_tokens: 0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_agy_args_with_attached_print_prompt() {
        let req = AgentRunRequest {
            runner_id: "agy".into(),
            cli_binary: "/usr/local/bin/agy".into(),
            model_id: "gemini-2.5-pro".into(),
            worktree_path: "/tmp/wt".into(),
            prompt: "Analyze this issue".into(),
            resume_session_id: None,
            station_secrets: vec![],
            all_secrets_for_scrub: vec![],
        };

        let args = build_agy_args(&req);
        assert_eq!(
            args,
            vec![
                "--dangerously-skip-permissions",
                "--print-timeout=15m",
                "--model=gemini-2.5-pro",
                "--print=Analyze this issue",
            ]
        );
    }

    #[test]
    fn omits_model_flag_when_default() {
        let req = AgentRunRequest {
            runner_id: "agy".into(),
            cli_binary: "/usr/local/bin/agy".into(),
            model_id: "default".into(),
            worktree_path: "/tmp/wt".into(),
            prompt: "- leading dash prompt".into(),
            resume_session_id: None,
            station_secrets: vec![],
            all_secrets_for_scrub: vec![],
        };

        let args = build_agy_args(&req);
        assert_eq!(
            args,
            vec![
                "--dangerously-skip-permissions",
                "--print-timeout=15m",
                "--print=- leading dash prompt",
            ]
        );
    }
}
