use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::error::{AppError, AppResult};
use crate::models::{ModifiedFile, PackageDiffResponse};
use crate::vault::scrubber::scrub_secrets;

pub struct WorktreeHandle {
    pub branch_name: String,
    pub worktree_path: String,
}

pub fn ensure_worktree(
    repo_root: &str,
    default_branch: &str,
    issue_number: Option<i64>,
    package_id: &str,
) -> AppResult<WorktreeHandle> {
    let slug = match issue_number {
        Some(n) => format!("issue-{n}"),
        None => {
            let short: String = package_id.chars().take(8).collect();
            format!("pkg-{short}")
        }
    };
    let branch_name = format!("factory/{slug}");
    let worktrees_base = Path::new(repo_root).join(".code-factory").join("worktrees");
    fs::create_dir_all(&worktrees_base)?;
    let worktree_dir: PathBuf = worktrees_base.join(&slug);
    let worktree_str = worktree_dir.to_string_lossy().to_string();

    if worktree_dir.join(".git").exists() {
        return Ok(WorktreeHandle {
            branch_name,
            worktree_path: worktree_str,
        });
    }

    // Check if the branch already exists in git
    let branch_exists = Command::new("git")
        .args([
            "-C",
            repo_root,
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch_name}"),
        ])
        .status()
        .map(|s| s.success())
        .unwrap_or(false);

    let output = if branch_exists {
        Command::new("git")
            .args(["-C", repo_root, "worktree", "add", &worktree_str, &branch_name])
            .output()?
    } else {
        let base_ref = resolve_base_ref(repo_root, default_branch);
        Command::new("git")
            .args([
                "-C",
                repo_root,
                "worktree",
                "add",
                "-b",
                &branch_name,
                &worktree_str,
                &base_ref,
            ])
            .output()?
    };

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Validation(format!(
            "Failed to create git worktree: {}",
            stderr.trim()
        )));
    }

    Ok(WorktreeHandle {
        branch_name,
        worktree_path: worktree_str,
    })
}

fn resolve_base_ref(repo_root: &str, default_branch: &str) -> String {
    let exists = Command::new("git")
        .args([
            "-C",
            repo_root,
            "rev-parse",
            "--verify",
            "--quiet",
            default_branch,
        ])
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if exists {
        default_branch.to_string()
    } else {
        "HEAD".to_string()
    }
}

pub fn remove_worktree(repo_root: &str, worktree_path: &str) -> AppResult<()> {
    if !Path::new(worktree_path).exists() {
        return Ok(());
    }
    let output = Command::new("git")
        .args(["-C", repo_root, "worktree", "remove", "--force", worktree_path])
        .output()?;
    if !output.status.success() {
        // Fallback: remove directory and prune
        let _ = fs::remove_dir_all(worktree_path);
        let _ = Command::new("git")
            .args(["-C", repo_root, "worktree", "prune"])
            .output();
    }
    Ok(())
}

pub fn collect_worktree_diff(
    branch_name: Option<String>,
    worktree_path: Option<String>,
    secrets: &[(String, String)],
) -> AppResult<PackageDiffResponse> {
    let Some(wt) = worktree_path else {
        return Ok(PackageDiffResponse {
            branch_name,
            worktree_path: None,
            files: vec![],
            diff_text: String::new(),
        });
    };

    if !Path::new(&wt).exists() {
        return Ok(PackageDiffResponse {
            branch_name,
            worktree_path: Some(wt),
            files: vec![],
            diff_text: String::new(),
        });
    }

    let status_out = Command::new("git")
        .args(["-C", &wt, "status", "--porcelain"])
        .output()?;
    let status_str = String::from_utf8_lossy(&status_out.stdout);

    let numstat_out = Command::new("git")
        .args(["-C", &wt, "diff", "--numstat", "HEAD"])
        .output()?;
    let numstat_str = String::from_utf8_lossy(&numstat_out.stdout);

    let mut stats_map: HashMap<String, (i64, i64)> = HashMap::new();
    for line in numstat_str.lines() {
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() >= 3 {
            let add = parts[0].parse::<i64>().unwrap_or(0);
            let del = parts[1].parse::<i64>().unwrap_or(0);
            stats_map.insert(parts[2].to_string(), (add, del));
        }
    }

    let mut files = Vec::new();
    let mut untracked_previews = Vec::new();

    for line in status_str.lines() {
        if line.len() < 4 {
            continue;
        }
        let code = line[..2].trim().to_string();
        let path = line[3..].trim().to_string();
        let (additions, deletions) = if code == "??" {
            let full_path = Path::new(&wt).join(&path);
            let line_count = fs::read_to_string(&full_path)
                .map(|content| {
                    let count = content.lines().count() as i64;
                    if untracked_previews.len() < 8 {
                        let preview_lines: String = content
                            .lines()
                            .take(120)
                            .map(|l| format!("+{l}"))
                            .collect::<Vec<_>>()
                            .join("\n");
                        untracked_previews.push(format!(
                            "diff --git a/{path} b/{path}\nnew file\n--- /dev/null\n+++ b/{path}\n{preview_lines}"
                        ));
                    }
                    count
                })
                .unwrap_or(0);
            (line_count, 0)
        } else {
            *stats_map.get(&path).unwrap_or(&(0, 0))
        };

        files.push(ModifiedFile {
            path,
            status: if code == "??" { "A".to_string() } else { code },
            additions,
            deletions,
        });
    }

    let diff_out = Command::new("git")
        .args(["-C", &wt, "diff", "HEAD"])
        .output()?;
    let mut combined_diff = String::from_utf8_lossy(&diff_out.stdout).to_string();
    if !untracked_previews.is_empty() {
        if !combined_diff.is_empty() {
            combined_diff.push('\n');
        }
        combined_diff.push_str(&untracked_previews.join("\n\n"));
    }

    // Cap huge diffs at ~120 KB for UI responsiveness
    if combined_diff.len() > 120_000 {
        combined_diff.truncate(120_000);
        combined_diff.push_str("\n\n... [diff truncado para visualização]");
    }

    let scrubbed = scrub_secrets(&combined_diff, secrets);

    Ok(PackageDiffResponse {
        branch_name,
        worktree_path: Some(wt),
        files,
        diff_text: scrubbed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn creates_worktree_collects_scrubbed_diff_and_cleans_up() {
        let base = std::env::temp_dir().join(format!("cf_wt_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&base).expect("mkdir");
        let repo_str = base.to_string_lossy().to_string();

        let run_git = |args: &[&str]| {
            let status = Command::new("git")
                .args(args)
                .current_dir(&base)
                .status()
                .expect("git");
            assert!(status.success(), "git {:?} failed", args);
        };

        run_git(&["init", "-b", "dev"]);
        run_git(&["config", "user.name", "Test"]);
        run_git(&["config", "user.email", "test@example.com"]);
        fs::write(base.join("README.md"), "hello\n").expect("write");
        run_git(&["add", "."]);
        run_git(&["commit", "-m", "init"]);

        let handle = ensure_worktree(&repo_str, "dev", Some(148), "pkg-id").expect("worktree");
        assert_eq!(handle.branch_name, "factory/issue-148");
        assert!(Path::new(&handle.worktree_path).exists());

        fs::write(
            Path::new(&handle.worktree_path).join("README.md"),
            "hello\nsecret=ghp_superSecret12345\n",
        )
        .expect("modify");

        let secrets = vec![("GITHUB_TOKEN".into(), "ghp_superSecret12345".into())];
        let diff = collect_worktree_diff(
            Some(handle.branch_name.clone()),
            Some(handle.worktree_path.clone()),
            &secrets,
        )
        .expect("diff");

        assert_eq!(diff.files.len(), 1);
        assert_eq!(diff.files[0].path, "README.md");
        assert_eq!(diff.files[0].additions, 1);
        assert!(diff.diff_text.contains("[REDACTED:GITHUB_TOKEN]"));
        assert!(!diff.diff_text.contains("ghp_superSecret12345"));

        remove_worktree(&repo_str, &handle.worktree_path).expect("remove");
        assert!(!Path::new(&handle.worktree_path).exists());
        let _ = fs::remove_dir_all(&base);
    }
}
