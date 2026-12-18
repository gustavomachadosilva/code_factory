use serde::{Deserialize, Serialize};

use crate::models::{ChatMessage, Package};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ParsedQuestion {
    pub question: String,
    #[serde(default)]
    pub options: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ParsedHandoff {
    pub summary: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedAgentResponse {
    pub display_text: String,
    pub question: Option<ParsedQuestion>,
    pub handoff: Option<ParsedHandoff>,
}

pub fn parse_agent_protocol(raw: &str) -> ParsedAgentResponse {
    let (after_q, question) = extract_tag_json::<ParsedQuestion>(raw, "factory_question");
    let (cleaned, handoff) = extract_tag_json::<ParsedHandoff>(&after_q, "factory_handoff");

    ParsedAgentResponse {
        display_text: cleaned.trim().to_string(),
        question,
        handoff,
    }
}

fn extract_tag_json<T: for<'de> Deserialize<'de>>(
    input: &str,
    tag: &str,
) -> (String, Option<T>) {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");

    let Some(start_idx) = input.find(&open) else {
        return (input.to_string(), None);
    };
    let content_start = start_idx + open.len();
    let Some(rel_end) = input[content_start..].find(&close) else {
        return (input.to_string(), None);
    };
    let content_end = content_start + rel_end;
    let json_slice = input[content_start..content_end].trim();

    let parsed = serde_json::from_str::<T>(json_slice).ok();
    let mut cleaned = String::with_capacity(input.len());
    cleaned.push_str(&input[..start_idx]);
    cleaned.push_str(&input[content_end + close.len()..]);

    (cleaned, parsed)
}

pub fn station_role_instructions(station_key: &str) -> &'static str {
    match station_key {
        "triage" => {
            "You are Station 1 (TRIAGE AGENT) in Code Factory. \
             Analyze the task and repository context briefly. Do NOT modify files yet. \
             Verify whether requirements are clear enough to plan and implement. \
             If crucial business/product requirements are ambiguous or missing, ask the human using <factory_question>. \
             Otherwise, produce a concise refined summary and acceptance criteria, then emit <factory_handoff>."
        }
        "architect" => {
            "You are Station 2 (ARCHITECT AGENT) in Code Factory. \
             Inspect the relevant files in this git worktree and produce a concrete, minimal technical plan \
             (exact files to edit/create, edge cases, and verification steps). Do NOT implement full code yet. \
             If an architectural decision needs human input, emit <factory_question>. \
             Otherwise emit <factory_handoff> with your concise technical plan."
        }
        "coder" => {
            "You are Station 3 (CODER AGENT) in Code Factory. \
             Implement the requested changes cleanly in this isolated git worktree following the technical plan and human instructions. \
             Run relevant checks/tests if available. Do NOT push to remote or switch branches. \
             If you hit an ambiguous requirement or blocker that needs human judgment, emit <factory_question>. \
             When implementation is ready for review, summarize what changed and emit <factory_handoff>."
        }
        "qa" => {
            "You are Station 4 (QA AGENT) in Code Factory. \
             Verify the changes in this worktree by running build, typecheck, lint, and tests. \
             Report clear results and emit <factory_handoff>."
        }
        _ => {
            "You are an agent in Code Factory working on this isolated git worktree. \
             Follow the task instructions and emit <factory_handoff> when done."
        }
    }
}

pub fn build_station_prompt(
    station_key: &str,
    package: &Package,
    chat_history: &[ChatMessage],
) -> String {
    let mut prompt = String::new();
    prompt.push_str(station_role_instructions(station_key));
    prompt.push_str("\n\n");

    prompt.push_str("## Package / Issue\n");
    if let Some(num) = package.github_issue_number {
        prompt.push_str(&format!("Issue #{num}: {}\n", package.title));
    } else {
        prompt.push_str(&format!("Task: {}\n", package.title));
    }
    if !package.labels.is_empty() {
        prompt.push_str(&format!("Labels: {}\n", package.labels.join(", ")));
    }
    if !package.body.trim().is_empty() {
        prompt.push_str(&format!("\n{}\n", package.body.trim()));
    }

    if !chat_history.is_empty() {
        prompt.push_str("\n## Shared Package Chat & Previous Station Context\n");
        let recent = if chat_history.len() > 20 {
            &chat_history[chat_history.len() - 20..]
        } else {
            chat_history
        };
        for msg in recent {
            match msg.kind.as_str() {
                "handoff" => {
                    if let Some(summary) = msg.content.get("summary").and_then(|v| v.as_str()) {
                        prompt.push_str(&format!(
                            "- [HANDOFF from {}]: {}\n",
                            msg.station_key, summary
                        ));
                    }
                }
                "question" => {
                    if let Some(q) = msg.content.get("question").and_then(|v| v.as_str()) {
                        prompt.push_str(&format!(
                            "- [AGENT QUESTION at {}]: {}\n",
                            msg.station_key, q
                        ));
                    }
                }
                "text" => {
                    if let Some(t) = msg.content.get("text").and_then(|v| v.as_str()) {
                        let role = if msg.sender_role == "human" {
                            "HUMAN"
                        } else {
                            "AGENT"
                        };
                        let snippet: String = t.chars().take(1200).collect();
                        prompt.push_str(&format!("- [{role} at {}]: {snippet}\n", msg.station_key));
                    }
                }
                _ => {}
            }
        }
    }

    prompt.push_str(
        "\n## Output Protocol (IMPORTANT)\n\
         - If you need clarification from the human before proceeding, end your message with:\n\
           <factory_question>{\"question\": \"Your concise question\", \"options\": [\"Option A\", \"Option B\"]}</factory_question>\n\
         - Otherwise, when you finish this station's work, end your message with:\n\
           <factory_handoff>{\"summary\": \"1-3 sentence summary of results for the next station\"}</factory_handoff>\n",
    );

    prompt
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_factory_question_and_strips_tag() {
        let raw = "I checked auth.ts and have one question.\n<factory_question>{\"question\": \"Revoke only current device?\", \"options\": [\"Current device\", \"All sessions\"]}</factory_question>";
        let parsed = parse_agent_protocol(raw);
        assert_eq!(parsed.display_text, "I checked auth.ts and have one question.");
        assert!(parsed.handoff.is_none());
        let q = parsed.question.expect("question");
        assert_eq!(q.question, "Revoke only current device?");
        assert_eq!(q.options, vec!["Current device", "All sessions"]);
    }

    #[test]
    fn parses_factory_handoff_and_strips_tag() {
        let raw = "Plan is ready.\n<factory_handoff>{\"summary\": \"Update src/auth.ts and add unit tests.\"}</factory_handoff>";
        let parsed = parse_agent_protocol(raw);
        assert_eq!(parsed.display_text, "Plan is ready.");
        assert!(parsed.question.is_none());
        assert_eq!(
            parsed.handoff.expect("handoff").summary,
            "Update src/auth.ts and add unit tests."
        );
    }
}
