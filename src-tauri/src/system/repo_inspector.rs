use std::path::Path;
use std::process::Command;

use crate::models::RepoInspection;

pub fn inspect_local_repo(path_str: &str) -> RepoInspection {
    let path = Path::new(path_str);
    if !path.exists() || !path.is_dir() {
        return RepoInspection {
            is_git_repo: false,
            root_path: path_str.to_string(),
            name: String::new(),
            github_owner_repo: None,
            default_branch: "main".to_string(),
            error: Some("Directory does not exist".to_string()),
        };
    }

    let root_out = Command::new("git")
        .args(["-C", path_str, "rev-parse", "--show-toplevel"])
        .output();

    let Ok(out) = root_out else {
        return RepoInspection {
            is_git_repo: false,
            root_path: path_str.to_string(),
            name: String::new(),
            github_owner_repo: None,
            default_branch: "main".to_string(),
            error: Some("Git binary not available".to_string()),
        };
    };

    if !out.status.success() {
        return RepoInspection {
            is_git_repo: false,
            root_path: path_str.to_string(),
            name: String::new(),
            github_owner_repo: None,
            default_branch: "main".to_string(),
            error: Some("Selected folder is not a Git repository".to_string()),
        };
    }

    let root_path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let name = Path::new(&root_path)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "repository".to_string());

    let origin_url = Command::new("git")
        .args(["-C", &root_path, "remote", "get-url", "origin"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());

    let github_owner_repo = origin_url.as_deref().and_then(parse_github_owner_repo);

    let default_branch = Command::new("git")
        .args(["-C", &root_path, "rev-parse", "--abbrev-ref", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|b| !b.is_empty() && b != "HEAD")
        .unwrap_or_else(|| "dev".to_string());

    RepoInspection {
        is_git_repo: true,
        root_path,
        name,
        github_owner_repo,
        default_branch,
        error: None,
    }
}

pub fn parse_github_owner_repo(remote_url: &str) -> Option<String> {
    let trimmed = remote_url.trim().trim_end_matches('/').trim_end_matches(".git");

    if let Some(rest) = trimmed.strip_prefix("https://github.com/") {
        return validate_owner_repo(rest);
    }
    if let Some(rest) = trimmed.strip_prefix("http://github.com/") {
        return validate_owner_repo(rest);
    }
    if let Some(rest) = trimmed.strip_prefix("git@github.com:") {
        return validate_owner_repo(rest);
    }
    if let Some(rest) = trimmed.strip_prefix("ssh://git@github.com/") {
        return validate_owner_repo(rest);
    }
    None
}

fn validate_owner_repo(slug: &str) -> Option<String> {
    let parts: Vec<&str> = slug.split('/').collect();
    if parts.len() == 2 && !parts[0].is_empty() && !parts[1].is_empty() {
        Some(format!("{}/{}", parts[0], parts[1]))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_https_and_ssh_github_remotes() {
        assert_eq!(
            parse_github_owner_repo("https://github.com/gustavomachadosilva/code_factory.git"),
            Some("gustavomachadosilva/code_factory".to_string())
        );
        assert_eq!(
            parse_github_owner_repo("git@github.com:gustavomachadosilva/code_factory.git"),
            Some("gustavomachadosilva/code_factory".to_string())
        );
        assert_eq!(
            parse_github_owner_repo("https://gitlab.com/user/repo.git"),
            None
        );
    }
}
