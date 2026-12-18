use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::models::{CliModelOption, CliStatus};

struct CliDescriptor {
    id: &'static str,
    label: &'static str,
    binary: &'static str,
    auth_hint: &'static str,
}

const SUPPORTED_CLIS: &[CliDescriptor] = &[
    CliDescriptor {
        id: "agy",
        label: "Antigravity CLI (agy)",
        binary: "agy",
        auth_hint: "Usa login do seu plano mensal Antigravity (sem custo de API)",
    },
    CliDescriptor {
        id: "claude",
        label: "Claude Code (claude)",
        binary: "claude",
        auth_hint: "Usa login OAuth Claude Pro/Max (chaves ANTHROPIC_API_KEY são isoladas)",
    },
    CliDescriptor {
        id: "gh",
        label: "GitHub CLI (gh)",
        binary: "gh",
        auth_hint: "Opcional: usado para sincronizar issues e abrir PRs sem precisar de PAT manual",
    },
];

pub fn detect_all_clis(overrides: &HashMap<String, String>) -> Vec<CliStatus> {
    SUPPORTED_CLIS
        .iter()
        .map(|desc| detect_single_cli(desc, overrides.get(desc.id).cloned()))
        .collect()
}

fn detect_single_cli(desc: &CliDescriptor, custom_path: Option<String>) -> CliStatus {
    let resolved = custom_path
        .as_deref()
        .and_then(|p| {
            let path = PathBuf::from(p);
            if path.is_file() { Some(path) } else { None }
        })
        .or_else(|| find_binary(desc.binary));

    let (installed, resolved_str, version, available_models) = match resolved {
        Some(path) => {
            let ver = probe_version(&path);
            let models = discover_models_for_cli(desc.id, &path);
            (true, Some(path.to_string_lossy().to_string()), ver, models)
        }
        None => (false, None, None, fallback_models_for_cli(desc.id)),
    };

    CliStatus {
        id: desc.id.to_string(),
        label: desc.label.to_string(),
        installed,
        resolved_path: resolved_str,
        custom_path,
        version,
        auth_hint: desc.auth_hint.to_string(),
        available_models,
    }
}

fn discover_models_for_cli(cli_id: &str, path: &Path) -> Vec<CliModelOption> {
    match cli_id {
        "agy" => {
            let mut models = vec![CliModelOption {
                id: "default".to_string(),
                label: "Padrão do agy".to_string(),
            }];
            if let Some(output) = Command::new(path).arg("models").output().ok() {
                if output.status.success() {
                    let stdout = String::from_utf8_lossy(&output.stdout);
                    let parsed = parse_agy_models_output(&stdout);
                    if !parsed.is_empty() {
                        models.extend(parsed);
                        return models;
                    }
                }
            }
            models
        }
        "claude" => fallback_models_for_cli("claude"),
        _ => vec![],
    }
}

fn fallback_models_for_cli(cli_id: &str) -> Vec<CliModelOption> {
    match cli_id {
        "agy" => vec![CliModelOption {
            id: "default".to_string(),
            label: "Padrão do agy".to_string(),
        }],
        "claude" => vec![
            CliModelOption {
                id: "default".to_string(),
                label: "Padrão do Claude Code".to_string(),
            },
            CliModelOption {
                id: "sonnet".to_string(),
                label: "Claude Sonnet (alias)".to_string(),
            },
            CliModelOption {
                id: "opus".to_string(),
                label: "Claude Opus (alias)".to_string(),
            },
            CliModelOption {
                id: "haiku".to_string(),
                label: "Claude Haiku (alias)".to_string(),
            },
        ],
        _ => vec![],
    }
}

pub fn parse_agy_models_output(raw: &str) -> Vec<CliModelOption> {
    let mut out = Vec::new();
    for line in raw.lines() {
        // Spinner output uses `\r` before the first model line; take the segment after the last `\r`.
        let clean = line.rsplit('\r').next().unwrap_or(line).trim();
        if clean.is_empty()
            || clean.starts_with("Fetching")
            || clean.starts_with("Available")
            || clean.starts_with("Error")
        {
            continue;
        }
        let mut parts = clean.splitn(2, char::is_whitespace);
        let Some(id) = parts.next().map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        if !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        {
            continue;
        }
        let label = parts
            .next()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(id)
            .to_string();
        out.push(CliModelOption {
            id: id.to_string(),
            label,
        });
    }
    out
}

fn find_binary(binary: &str) -> Option<PathBuf> {
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(binary);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    let mut fallback_dirs: Vec<PathBuf> = vec![
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
    ];

    if let Some(home) = dirs::home_dir() {
        fallback_dirs.push(home.join(".local/bin"));
        fallback_dirs.push(home.join(".claude/local"));
        fallback_dirs.push(home.join(".npm-global/bin"));
        fallback_dirs.push(home.join(".cargo/bin"));
    }

    for dir in fallback_dirs {
        let candidate = dir.join(binary);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    None
}

fn probe_version(path: &Path) -> Option<String> {
    let output = Command::new(path).arg("--version").output().ok()?;
    let raw = if !output.stdout.is_empty() {
        String::from_utf8_lossy(&output.stdout).to_string()
    } else {
        String::from_utf8_lossy(&output.stderr).to_string()
    };

    raw.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(|s| s.chars().take(80).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_agy_models_stdout_with_spinner_prefix() {
        let raw = "\r⠋ Fetching available models...\rgemini-4-neon-high            Gemini 4 Neon (High)\nclaude-sonnet-5-5-medium      Claude Sonnet 5.5 (Medium)\n";
        let models = parse_agy_models_output(raw);
        assert_eq!(
            models,
            vec![
                CliModelOption {
                    id: "gemini-4-neon-high".into(),
                    label: "Gemini 4 Neon (High)".into(),
                },
                CliModelOption {
                    id: "claude-sonnet-5-5-medium".into(),
                    label: "Claude Sonnet 5.5 (Medium)".into(),
                },
            ]
        );
    }
}
