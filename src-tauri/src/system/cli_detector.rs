use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::models::CliStatus;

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

    let (installed, resolved_str, version) = match resolved {
        Some(path) => {
            let ver = probe_version(&path);
            (true, Some(path.to_string_lossy().to_string()), ver)
        }
        None => (false, None, None),
    };

    CliStatus {
        id: desc.id.to_string(),
        label: desc.label.to_string(),
        installed,
        resolved_path: resolved_str,
        custom_path,
        version,
        auth_hint: desc.auth_hint.to_string(),
    }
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
