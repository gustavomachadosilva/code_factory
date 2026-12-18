use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde_json::json;
use uuid::Uuid;

use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::{ChatMessage, Package, PackageRun};

impl Database {
    pub fn list_packages(&self, repo_id: Option<&str>) -> AppResult<Vec<Package>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let query = match repo_id {
            Some(_) => {
                "SELECT id, repo_id, github_issue_number, github_url, title, body, summary, labels_json,
                        stage, status, human_reason, branch_name, worktree_path, runner_override, model_override,
                        retry_count, created_at, updated_at
                 FROM packages WHERE repo_id = ?1 ORDER BY updated_at DESC"
            }
            None => {
                "SELECT id, repo_id, github_issue_number, github_url, title, body, summary, labels_json,
                        stage, status, human_reason, branch_name, worktree_path, runner_override, model_override,
                        retry_count, created_at, updated_at
                 FROM packages ORDER BY updated_at DESC"
            }
        };

        let mut stmt = conn.prepare(query)?;
        let map_row = |row: &rusqlite::Row<'_>| -> rusqlite::Result<Package> {
            let labels_json: String = row.get(7)?;
            let labels: Vec<String> = serde_json::from_str(&labels_json).unwrap_or_default();
            Ok(Package {
                id: row.get(0)?,
                repo_id: row.get(1)?,
                github_issue_number: row.get(2)?,
                github_url: row.get(3)?,
                title: row.get(4)?,
                body: row.get(5)?,
                summary: row.get(6)?,
                labels,
                stage: row.get(8)?,
                status: row.get(9)?,
                human_reason: row.get(10)?,
                branch_name: row.get(11)?,
                worktree_path: row.get(12)?,
                runner_override: row.get(13)?,
                model_override: row.get(14)?,
                retry_count: row.get(15)?,
                created_at: row.get(16)?,
                updated_at: row.get(17)?,
            })
        };

        let rows = match repo_id {
            Some(rid) => stmt.query_map(params![rid], map_row)?.collect::<Result<Vec<_>, _>>()?,
            None => stmt.query_map([], map_row)?.collect::<Result<Vec<_>, _>>()?,
        };
        Ok(rows)
    }

    pub fn get_package(&self, package_id: &str) -> AppResult<Package> {
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.query_row(
            "SELECT id, repo_id, github_issue_number, github_url, title, body, summary, labels_json,
                    stage, status, human_reason, branch_name, worktree_path, runner_override, model_override,
                    retry_count, created_at, updated_at
             FROM packages WHERE id = ?1",
            params![package_id],
            |row| {
                let labels_json: String = row.get(7)?;
                let labels: Vec<String> = serde_json::from_str(&labels_json).unwrap_or_default();
                Ok(Package {
                    id: row.get(0)?,
                    repo_id: row.get(1)?,
                    github_issue_number: row.get(2)?,
                    github_url: row.get(3)?,
                    title: row.get(4)?,
                    body: row.get(5)?,
                    summary: row.get(6)?,
                    labels,
                    stage: row.get(8)?,
                    status: row.get(9)?,
                    human_reason: row.get(10)?,
                    branch_name: row.get(11)?,
                    worktree_path: row.get(12)?,
                    runner_override: row.get(13)?,
                    model_override: row.get(14)?,
                    retry_count: row.get(15)?,
                    created_at: row.get(16)?,
                    updated_at: row.get(17)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Package {package_id}")))
    }

    pub fn create_package(
        &self,
        repo_id: &str,
        github_issue_number: Option<i64>,
        github_url: Option<String>,
        title: String,
        body: String,
        labels: Vec<String>,
    ) -> AppResult<(Package, bool)> {
        let conn = self.conn.lock().expect("db lock poisoned");

        if let Some(issue_num) = github_issue_number {
            let existing_id: Option<String> = conn
                .query_row(
                    "SELECT id FROM packages WHERE repo_id = ?1 AND github_issue_number = ?2",
                    params![repo_id, issue_num],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(eid) = existing_id {
                drop(conn);
                return Ok((self.get_package(&eid)?, false));
            }
        }

        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp();
        let summary = summarize_initial_body(&title, &body);
        let labels_json = serde_json::to_string(&labels).unwrap_or_else(|_| "[]".to_string());

        conn.execute(
            "INSERT INTO packages (
                id, repo_id, github_issue_number, github_url, title, body, summary, labels_json,
                stage, status, human_reason, branch_name, worktree_path, retry_count, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'intake', 'queued', NULL, NULL, NULL, 0, ?9, ?9)",
            params![
                id,
                repo_id,
                github_issue_number,
                github_url,
                title,
                body,
                summary,
                labels_json,
                now
            ],
        )?;

        let pkg = Package {
            id,
            repo_id: repo_id.to_string(),
            github_issue_number,
            github_url,
            title,
            body,
            summary,
            labels,
            stage: "intake".to_string(),
            status: "queued".to_string(),
            human_reason: None,
            branch_name: None,
            worktree_path: None,
            runner_override: None,
            model_override: None,
            retry_count: 0,
            created_at: now,
            updated_at: now,
        };
        Ok((pkg, true))
    }

    pub fn update_package_model(
        &self,
        package_id: &str,
        runner_override: Option<String>,
        model_override: Option<String>,
    ) -> AppResult<Package> {
        let now = Utc::now().timestamp();
        let clean_runner = runner_override.filter(|s| !s.trim().is_empty());
        let clean_model = model_override.filter(|s| !s.trim().is_empty());
        {
            let conn = self.conn.lock().expect("db lock poisoned");
            conn.execute(
                "UPDATE packages SET runner_override = ?1, model_override = ?2, updated_at = ?3 WHERE id = ?4",
                params![clean_runner, clean_model, now, package_id],
            )?;
        }
        self.get_package(package_id)
    }

    pub fn update_package_state(
        &self,
        package_id: &str,
        stage: &str,
        status: &str,
        human_reason: Option<&str>,
    ) -> AppResult<Package> {
        let now = Utc::now().timestamp();
        {
            let conn = self.conn.lock().expect("db lock poisoned");
            conn.execute(
                "UPDATE packages SET stage = ?1, status = ?2, human_reason = ?3, updated_at = ?4 WHERE id = ?5",
                params![stage, status, human_reason, now, package_id],
            )?;
        }
        self.get_package(package_id)
    }

    pub fn update_package_worktree(
        &self,
        package_id: &str,
        branch_name: &str,
        worktree_path: &str,
    ) -> AppResult<Package> {
        let now = Utc::now().timestamp();
        {
            let conn = self.conn.lock().expect("db lock poisoned");
            conn.execute(
                "UPDATE packages SET branch_name = ?1, worktree_path = ?2, updated_at = ?3 WHERE id = ?4",
                params![branch_name, worktree_path, now, package_id],
            )?;
        }
        self.get_package(package_id)
    }

    pub fn update_package_summary(&self, package_id: &str, summary: &str) -> AppResult<Package> {
        let now = Utc::now().timestamp();
        {
            let conn = self.conn.lock().expect("db lock poisoned");
            conn.execute(
                "UPDATE packages SET summary = ?1, updated_at = ?2 WHERE id = ?3",
                params![summary, now, package_id],
            )?;
        }
        self.get_package(package_id)
    }

    pub fn delete_package(&self, package_id: &str) -> AppResult<()> {
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.execute("DELETE FROM packages WHERE id = ?1", params![package_id])?;
        Ok(())
    }

    pub fn count_active_worktrees(&self, repo_id: &str) -> AppResult<i64> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM packages WHERE repo_id = ?1 AND worktree_path IS NOT NULL AND status != 'done'",
            params![repo_id],
            |r| r.get(0),
        )?;
        Ok(count)
    }

    pub fn create_package_run(
        &self,
        package_id: &str,
        station_key: &str,
        runner_id: &str,
        model_id: &str,
    ) -> AppResult<PackageRun> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp();
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.execute(
            "INSERT INTO package_runs (id, package_id, station_key, runner_id, model_id, cli_session_id, status, handoff_summary, started_at, finished_at)
             VALUES (?1, ?2, ?3, ?4, ?5, NULL, 'running', NULL, ?6, NULL)",
            params![id, package_id, station_key, runner_id, model_id, now],
        )?;
        Ok(PackageRun {
            id,
            package_id: package_id.to_string(),
            station_key: station_key.to_string(),
            runner_id: runner_id.to_string(),
            model_id: model_id.to_string(),
            cli_session_id: None,
            status: "running".to_string(),
            handoff_summary: None,
            started_at: now,
            finished_at: None,
        })
    }

    pub fn finish_package_run(
        &self,
        run_id: &str,
        status: &str,
        cli_session_id: Option<&str>,
        handoff_summary: Option<&str>,
    ) -> AppResult<()> {
        let now = Utc::now().timestamp();
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.execute(
            "UPDATE package_runs
             SET status = ?1, cli_session_id = COALESCE(?2, cli_session_id),
                 handoff_summary = COALESCE(?3, handoff_summary), finished_at = ?4
             WHERE id = ?5",
            params![status, cli_session_id, handoff_summary, now, run_id],
        )?;
        Ok(())
    }

    pub fn latest_cli_session_for_station(
        &self,
        package_id: &str,
        station_key: &str,
        runner_id: &str,
    ) -> AppResult<Option<String>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.query_row(
            "SELECT cli_session_id FROM package_runs
             WHERE package_id = ?1 AND station_key = ?2 AND runner_id = ?3 AND cli_session_id IS NOT NULL
             ORDER BY started_at DESC LIMIT 1",
            params![package_id, station_key, runner_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(Into::into)
    }

    pub fn append_chat_message(
        &self,
        package_id: &str,
        station_key: &str,
        sender_role: &str,
        kind: &str,
        content: serde_json::Value,
    ) -> AppResult<ChatMessage> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp_millis();
        let content_json = serde_json::to_string(&content).unwrap_or_else(|_| "{}".to_string());
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.execute(
            "INSERT INTO chat_messages (id, package_id, station_key, sender_role, kind, content_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, package_id, station_key, sender_role, kind, content_json, now],
        )?;
        Ok(ChatMessage {
            id,
            package_id: package_id.to_string(),
            station_key: station_key.to_string(),
            sender_role: sender_role.to_string(),
            kind: kind.to_string(),
            content,
            created_at: now,
        })
    }

    pub fn list_chat_messages(&self, package_id: &str) -> AppResult<Vec<ChatMessage>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, package_id, station_key, sender_role, kind, content_json, created_at
             FROM chat_messages WHERE package_id = ?1 ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map(params![package_id], |row| {
            let content_json: String = row.get(5)?;
            let content = serde_json::from_str(&content_json).unwrap_or_else(|_| json!({}));
            Ok(ChatMessage {
                id: row.get(0)?,
                package_id: row.get(1)?,
                station_key: row.get(2)?,
                sender_role: row.get(3)?,
                kind: row.get(4)?,
                content,
                created_at: row.get(6)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }
}

fn summarize_initial_body(title: &str, body: &str) -> String {
    let first_non_empty = body
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with('#'));
    match first_non_empty {
        Some(line) => {
            let truncated: String = line.chars().take(180).collect();
            truncated
        }
        None => title.chars().take(180).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn deduplicates_github_issues_and_persists_chat_history() {
        let db = Database::open_in_memory().expect("db");
        let repo = db
            .create_repository(
                "code_factory".into(),
                "/tmp/cf".into(),
                Some("gustavo/code_factory".into()),
                "dev".into(),
                "factory:ready".into(),
                4,
                "agy",
            )
            .expect("repo");

        let (pkg1, created1) = db
            .create_package(
                &repo.id,
                Some(42),
                Some("https://github.com/gustavo/code_factory/issues/42".into()),
                "Fix token refresh".into(),
                "Refresh token should lock concurrent 401 calls.".into(),
                vec!["bug".into(), "factory:ready".into()],
            )
            .expect("pkg1");
        assert!(created1);
        assert_eq!(pkg1.stage, "intake");

        let (pkg_dup, created2) = db
            .create_package(
                &repo.id,
                Some(42),
                None,
                "Fix token refresh".into(),
                "".into(),
                vec![],
            )
            .expect("dup");
        assert!(!created2);
        assert_eq!(pkg_dup.id, pkg1.id);

        db.append_chat_message(
            &pkg1.id,
            "architect",
            "agent",
            "question",
            json!({"question": "Single device or all?", "options": ["Single", "All"]}),
        )
        .expect("q");
        db.append_chat_message(
            &pkg1.id,
            "architect",
            "human",
            "text",
            json!({"text": "Single device only"}),
        )
        .expect("a");

        let msgs = db.list_chat_messages(&pkg1.id).expect("msgs");
        assert_eq!(msgs.len(), 2);
        assert_eq!(msgs[0].kind, "question");
        assert_eq!(msgs[1].sender_role, "human");
    }
}
