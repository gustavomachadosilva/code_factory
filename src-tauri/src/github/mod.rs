use std::process::Command;

use serde::Deserialize;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone)]
pub struct FetchedGitHubIssue {
    pub number: i64,
    pub title: String,
    pub body: String,
    pub url: String,
    pub labels: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct GhIssueJson {
    number: i64,
    title: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    labels: Vec<GhLabelJson>,
}

#[derive(Debug, Deserialize)]
struct GhLabelJson {
    name: String,
}

pub fn fetch_open_issues_via_gh(
    gh_binary: &str,
    owner_repo: &str,
    intake_label: &str,
    github_token_override: Option<&str>,
) -> AppResult<Vec<FetchedGitHubIssue>> {
    let mut cmd = Command::new(gh_binary);
    cmd.args([
        "issue",
        "list",
        "--repo",
        owner_repo,
        "--state",
        "open",
        "--limit",
        "30",
        "--json",
        "number,title,body,labels,url",
    ]);

    if !intake_label.trim().is_empty() && intake_label.trim() != "*" {
        cmd.args(["--label", intake_label.trim()]);
    }

    if let Some(tok) = github_token_override {
        if !tok.trim().is_empty() {
            cmd.env("GH_TOKEN", tok.trim());
        }
    }

    let output = cmd.output().map_err(|e| {
        AppError::Validation(format!(
            "Não foi possível executar `gh` ({gh_binary}): {e}"
        ))
    })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Validation(format!(
            "Erro ao consultar GitHub Issues via gh: {}",
            stderr.trim()
        )));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_gh_issues_json(&stdout)
}

pub fn parse_gh_issues_json(raw_json: &str) -> AppResult<Vec<FetchedGitHubIssue>> {
    let parsed: Vec<GhIssueJson> = serde_json::from_str(raw_json)
        .map_err(|e| AppError::Validation(format!("Invalid GitHub JSON response: {e}")))?;

    Ok(parsed
        .into_iter()
        .map(|item| FetchedGitHubIssue {
            number: item.number,
            title: item.title,
            body: item.body,
            url: item.url,
            labels: item.labels.into_iter().map(|l| l.name).collect(),
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_gh_issue_list_json() {
        let raw = r#"[
            {
                "number": 148,
                "title": "Fix OAuth refresh lock",
                "body": "Deduplicate 401 requests.",
                "url": "https://github.com/acme/app/issues/148",
                "labels": [{"name": "bug"}, {"name": "factory:ready"}]
            }
        ]"#;
        let issues = parse_gh_issues_json(raw).expect("parse");
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].number, 148);
        assert_eq!(issues[0].labels, vec!["bug", "factory:ready"]);
    }
}
