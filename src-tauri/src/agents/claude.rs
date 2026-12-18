use std::collections::HashMap;
use std::process::Stdio;

use serde_json::Value;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::{mpsc, watch};

use crate::agents::{AgentEvent, AgentRunRequest, AgentRunResult};
use crate::error::{AppError, AppResult};
use crate::vault::scrubber::scrub_secrets;

pub async fn run_claude(
    req: &AgentRunRequest,
    env: HashMap<String, String>,
    event_tx: mpsc::Sender<AgentEvent>,
    mut cancel_rx: watch::Receiver<bool>,
) -> AppResult<AgentRunResult> {
    let mut cmd = Command::new(&req.cli_binary);
    cmd.current_dir(&req.worktree_path)
        .env_clear()
        .envs(env)
        .arg("-p")
        .arg(&req.prompt)
        .arg("--output-format")
        .arg("stream-json")
        .arg("--verbose")
        .arg("--dangerously-skip-permissions");

    if !req.model_id.is_empty() && req.model_id != "default" {
        cmd.arg("--model").arg(&req.model_id);
    }
    if let Some(session_id) = &req.resume_session_id {
        if !session_id.is_empty() {
            cmd.arg("--resume").arg(session_id);
        }
    }

    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| {
        AppError::Validation(format!(
            "Falha ao iniciar Claude Code ({}): {e}",
            req.cli_binary
        ))
    })?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::Validation("Could not capture claude stdout".into()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::Validation("Could not capture claude stderr".into()))?;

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
    let mut session_id: Option<String> = req.resume_session_id.clone();
    let mut input_tokens: i64 = 0;
    let mut output_tokens: i64 = 0;
    let mut cached_tokens: i64 = 0;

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
                        let parsed = parse_claude_stream_line(&line);
                        if let Some(sid) = parsed.session_id {
                            session_id = Some(sid);
                        }
                        if let Some((inp, out, cached)) = parsed.usage {
                            input_tokens += inp;
                            output_tokens += out;
                            cached_tokens += cached;
                        }
                        if let Some(tool) = parsed.tool_label {
                            let safe_tool = scrub_secrets(&tool, &req.all_secrets_for_scrub);
                            let _ = event_tx.send(AgentEvent::ToolActivity(safe_tool)).await;
                        }
                        if let Some(text) = parsed.text {
                            let safe = scrub_secrets(&text, &req.all_secrets_for_scrub);
                            accumulated_text.push_str(&safe);
                            if !accumulated_text.ends_with('\n') {
                                accumulated_text.push('\n');
                            }
                            let _ = event_tx.send(AgentEvent::TextChunk(safe)).await;
                        }
                    }
                    Ok(None) => break,
                    Err(e) => return Err(AppError::Io(e)),
                }
            }
        }
    }

    let status = child.wait().await?;
    let stderr_text = stderr_handle.await.unwrap_or_default();

    if !status.success() && accumulated_text.trim().is_empty() {
        let scrubbed_err = scrub_secrets(stderr_text.trim(), &req.all_secrets_for_scrub);
        return Err(AppError::Validation(format!(
            "Claude Code finalizou com erro ({}): {}",
            status,
            if scrubbed_err.is_empty() {
                "sem detalhes no stderr".to_string()
            } else {
                scrubbed_err
            }
        )));
    }

    Ok(AgentRunResult {
        full_text: accumulated_text,
        cli_session_id: session_id,
        input_tokens,
        output_tokens,
        cached_tokens,
    })
}

#[derive(Debug, Default)]
pub struct ParsedClaudeLine {
    pub text: Option<String>,
    pub tool_label: Option<String>,
    pub session_id: Option<String>,
    pub usage: Option<(i64, i64, i64)>,
}

pub fn parse_claude_stream_line(line: &str) -> ParsedClaudeLine {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return ParsedClaudeLine::default();
    }

    let Ok(json) = serde_json::from_str::<Value>(trimmed) else {
        return ParsedClaudeLine {
            text: Some(trimmed.to_string()),
            ..Default::default()
        };
    };

    let mut out = ParsedClaudeLine::default();
    if let Some(sid) = json.get("session_id").and_then(Value::as_str) {
        out.session_id = Some(sid.to_string());
    }

    let msg_type = json.get("type").and_then(Value::as_str).unwrap_or("");
    match msg_type {
        "assistant" => {
            if let Some(blocks) = json
                .get("message")
                .and_then(|m| m.get("content"))
                .and_then(Value::as_array)
            {
                let mut texts = Vec::new();
                for block in blocks {
                    let btype = block.get("type").and_then(Value::as_str).unwrap_or("");
                    if btype == "text" {
                        if let Some(t) = block.get("text").and_then(Value::as_str) {
                            texts.push(t.to_string());
                        }
                    } else if btype == "tool_use" {
                        if let Some(name) = block.get("name").and_then(Value::as_str) {
                            out.tool_label = Some(format!("Tool: {name}"));
                        }
                    }
                }
                if !texts.is_empty() {
                    out.text = Some(texts.join("\n"));
                }
            }
        }
        "result" => {
            if let Some(usage) = json.get("usage") {
                let inp = usage.get("input_tokens").and_then(Value::as_i64).unwrap_or(0);
                let out_tok = usage.get("output_tokens").and_then(Value::as_i64).unwrap_or(0);
                let cached = usage
                    .get("cache_read_input_tokens")
                    .and_then(Value::as_i64)
                    .unwrap_or(0);
                if inp > 0 || out_tok > 0 || cached > 0 {
                    out.usage = Some((inp, out_tok, cached));
                }
            }
            if out.text.is_none() {
                if let Some(res_text) = json.get("result").and_then(Value::as_str) {
                    if !res_text.is_empty() {
                        out.text = Some(res_text.to_string());
                    }
                }
            }
        }
        _ => {}
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_claude_assistant_and_result_events() {
        let assistant_line = r#"{"type":"assistant","session_id":"sess_abc","message":{"content":[{"type":"text","text":"Editing src/auth.ts"},{"type":"tool_use","name":"Edit"}]}}"#;
        let parsed = parse_claude_stream_line(assistant_line);
        assert_eq!(parsed.session_id.as_deref(), Some("sess_abc"));
        assert_eq!(parsed.text.as_deref(), Some("Editing src/auth.ts"));
        assert_eq!(parsed.tool_label.as_deref(), Some("Tool: Edit"));

        let result_line = r#"{"type":"result","session_id":"sess_abc","usage":{"input_tokens":1200,"output_tokens":450,"cache_read_input_tokens":300}}"#;
        let parsed_res = parse_claude_stream_line(result_line);
        assert_eq!(parsed_res.usage, Some((1200, 450, 300)));
    }
}
