pub mod migrations;
pub mod packages;

use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use chrono::{Datelike, Duration, Local, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    DailyTokenPoint, Repository, SaveSecretInput, SecretListItem, StationConfig,
    StationTokenBreakdown, TokenUsageSummary, UpdateStationConfigInput,
};
use crate::vault::crypto::{decrypt_secret, encrypt_secret, mask_secret_value};

const DEFAULT_SESSION_TOKEN_CAP: i64 = 500_000;
const DEFAULT_WEEKLY_TOKEN_CAP: i64 = 5_000_000;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        migrations::run(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        migrations::run(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn list_repositories(&self) -> AppResult<Vec<Repository>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, local_path, github_owner_repo, default_branch, intake_label, max_worktrees, created_at
             FROM repositories ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(Repository {
                id: row.get(0)?,
                name: row.get(1)?,
                local_path: row.get(2)?,
                github_owner_repo: row.get(3)?,
                default_branch: row.get(4)?,
                intake_label: row.get(5)?,
                max_worktrees: row.get(6)?,
                created_at: row.get(7)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_repository(
        &self,
        name: String,
        local_path: String,
        github_owner_repo: Option<String>,
        default_branch: String,
        intake_label: String,
        max_worktrees: i64,
        default_runner_id: &str,
    ) -> AppResult<Repository> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp();

        conn.execute(
            "INSERT INTO repositories (id, name, local_path, github_owner_repo, default_branch, intake_label, max_worktrees, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                name,
                local_path,
                github_owner_repo,
                default_branch,
                intake_label,
                max_worktrees.clamp(1, 12),
                now
            ],
        )?;

        let default_model = "default";
        let fast_model = "default";

        let stations = [
            ("triage", "1. Triage", default_runner_id, fast_model, 1, 0, 1),
            ("architect", "2. Architect", default_runner_id, default_model, 2, 0, 2),
            ("coder", "3. Coder", default_runner_id, default_model, 3, 0, 3),
            ("qa", "4. QA Test", default_runner_id, fast_model, 3, 0, 4),
            ("pr_ship", "5. PR Ship", default_runner_id, fast_model, 1, 1, 5),
        ];

        for (key, label, runner, model, retries, gate, order) in stations {
            conn.execute(
                "INSERT INTO station_configs (id, repo_id, station_key, display_name, runner_id, model_id, max_retries, require_human_gate, sort_order)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    Uuid::new_v4().to_string(),
                    id,
                    key,
                    label,
                    runner,
                    model,
                    retries,
                    gate,
                    order
                ],
            )?;
        }

        Ok(Repository {
            id,
            name,
            local_path,
            github_owner_repo,
            default_branch,
            intake_label,
            max_worktrees: max_worktrees.clamp(1, 12),
            created_at: now,
        })
    }

    pub fn remove_repository(&self, repo_id: &str) -> AppResult<()> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let affected = conn.execute("DELETE FROM repositories WHERE id = ?1", params![repo_id])?;
        if affected == 0 {
            return Err(AppError::NotFound(format!("Repository {repo_id}")));
        }
        Ok(())
    }

    pub fn get_repository(&self, repo_id: &str) -> AppResult<Repository> {
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.query_row(
            "SELECT id, name, local_path, github_owner_repo, default_branch, intake_label, max_worktrees, created_at
             FROM repositories WHERE id = ?1",
            params![repo_id],
            |row| {
                Ok(Repository {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    local_path: row.get(2)?,
                    github_owner_repo: row.get(3)?,
                    default_branch: row.get(4)?,
                    intake_label: row.get(5)?,
                    max_worktrees: row.get(6)?,
                    created_at: row.get(7)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Repository {repo_id}")))
    }

    pub fn get_decrypted_secrets_for_station(
        &self,
        master_key: &[u8; 32],
        repo_id: &str,
        station_key: &str,
    ) -> AppResult<Vec<(String, String)>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT name, encrypted_value, nonce, allowed_stations_json
             FROM secrets
             WHERE repo_id IS NULL OR repo_id = ?1
             ORDER BY CASE WHEN repo_id IS NULL THEN 0 ELSE 1 END ASC",
        )?;
        let rows = stmt.query_map(params![repo_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Vec<u8>>(1)?,
                r.get::<_, Vec<u8>>(2)?,
                r.get::<_, String>(3)?,
            ))
        })?;

        let mut out = Vec::new();
        for row in rows {
            let (name, ct, nonce, stations_json) = row?;
            let allowed: Vec<String> =
                serde_json::from_str(&stations_json).unwrap_or_else(|_| vec!["all".to_string()]);
            let permitted = allowed
                .iter()
                .any(|s| s == "all" || s == station_key);
            if permitted {
                if let Ok(plain) = decrypt_secret(master_key, &ct, &nonce) {
                    out.push((name, plain));
                }
            }
        }
        Ok(out)
    }

    pub fn get_all_decrypted_secrets(&self, master_key: &[u8; 32]) -> AppResult<Vec<(String, String)>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let mut stmt = conn.prepare("SELECT name, encrypted_value, nonce FROM secrets")?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Vec<u8>>(1)?,
                r.get::<_, Vec<u8>>(2)?,
            ))
        })?;

        let mut out = Vec::new();
        for row in rows {
            let (name, ct, nonce) = row?;
            if let Ok(plain) = decrypt_secret(master_key, &ct, &nonce) {
                out.push((name, plain));
            }
        }
        Ok(out)
    }

    pub fn list_station_configs(&self, repo_id: Option<&str>) -> AppResult<Vec<StationConfig>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let query = match repo_id {
            Some(_) => {
                "SELECT id, repo_id, station_key, display_name, runner_id, model_id, max_retries, require_human_gate, sort_order
                 FROM station_configs WHERE repo_id = ?1 ORDER BY sort_order ASC"
            }
            None => {
                "SELECT id, repo_id, station_key, display_name, runner_id, model_id, max_retries, require_human_gate, sort_order
                 FROM station_configs ORDER BY repo_id ASC, sort_order ASC"
            }
        };

        let mut stmt = conn.prepare(query)?;
        let map_row = |row: &rusqlite::Row<'_>| -> rusqlite::Result<StationConfig> {
            Ok(StationConfig {
                id: row.get(0)?,
                repo_id: row.get(1)?,
                station_key: row.get(2)?,
                display_name: row.get(3)?,
                runner_id: row.get(4)?,
                model_id: row.get(5)?,
                max_retries: row.get(6)?,
                require_human_gate: row.get::<_, i64>(7)? != 0,
                sort_order: row.get(8)?,
            })
        };

        let result = match repo_id {
            Some(rid) => stmt.query_map(params![rid], map_row)?.collect::<Result<Vec<_>, _>>()?,
            None => stmt.query_map([], map_row)?.collect::<Result<Vec<_>, _>>()?,
        };
        Ok(result)
    }

    pub fn update_station_config(&self, input: UpdateStationConfigInput) -> AppResult<StationConfig> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let gate_int = if input.require_human_gate { 1 } else { 0 };
        let retries = input.max_retries.clamp(1, 10);

        let affected = conn.execute(
            "UPDATE station_configs
             SET runner_id = ?1, model_id = ?2, max_retries = ?3, require_human_gate = ?4
             WHERE id = ?5",
            params![input.runner_id, input.model_id, retries, gate_int, input.id],
        )?;
        if affected == 0 {
            return Err(AppError::NotFound(format!("Station config {}", input.id)));
        }

        let updated = conn.query_row(
            "SELECT id, repo_id, station_key, display_name, runner_id, model_id, max_retries, require_human_gate, sort_order
             FROM station_configs WHERE id = ?1",
            params![input.id],
            |row| {
                Ok(StationConfig {
                    id: row.get(0)?,
                    repo_id: row.get(1)?,
                    station_key: row.get(2)?,
                    display_name: row.get(3)?,
                    runner_id: row.get(4)?,
                    model_id: row.get(5)?,
                    max_retries: row.get(6)?,
                    require_human_gate: row.get::<_, i64>(7)? != 0,
                    sort_order: row.get(8)?,
                })
            },
        )?;
        Ok(updated)
    }

    pub fn list_secrets(&self) -> AppResult<Vec<SecretListItem>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT s.id, s.repo_id, COALESCE(r.github_owner_repo, r.name, 'Global') as scope_label,
                    s.name, s.masked_value, s.allowed_stations_json, s.updated_at
             FROM secrets s
             LEFT JOIN repositories r ON r.id = s.repo_id
             ORDER BY s.updated_at DESC, s.name ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let stations_json: String = row.get(5)?;
            let allowed_stations: Vec<String> =
                serde_json::from_str(&stations_json).unwrap_or_else(|_| vec!["all".to_string()]);
            Ok(SecretListItem {
                id: row.get(0)?,
                repo_id: row.get(1)?,
                scope_label: row.get(2)?,
                name: row.get(3)?,
                masked_value: row.get(4)?,
                allowed_stations,
                updated_at: row.get(6)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn save_secret(
        &self,
        master_key: &[u8; 32],
        input: SaveSecretInput,
    ) -> AppResult<(SecretListItem, bool)> {
        let clean_name = input.name.trim().to_uppercase().replace(' ', "_");
        if clean_name.is_empty()
            || !clean_name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            return Err(AppError::Validation(
                "Token name must contain only letters, numbers, and underscores".into(),
            ));
        }
        if input.value.is_empty() {
            return Err(AppError::Validation("Token value cannot be empty".into()));
        }

        let (ciphertext, nonce) = encrypt_secret(master_key, &input.value)?;
        let masked = mask_secret_value(&input.value);
        let stations = if input.allowed_stations.is_empty() {
            vec!["all".to_string()]
        } else {
            input.allowed_stations
        };
        let stations_json = serde_json::to_string(&stations)
            .map_err(|e| AppError::Validation(e.to_string()))?;
        let now = Utc::now().timestamp();

        let conn = self.conn.lock().expect("db lock poisoned");

        // Check if a secret with the same scope + name already exists
        let existing_id: Option<String> = if let Some(explicit_id) = input.id {
            Some(explicit_id)
        } else {
            match &input.repo_id {
                Some(rid) => conn
                    .query_row(
                        "SELECT id FROM secrets WHERE repo_id = ?1 AND name = ?2",
                        params![rid, clean_name],
                        |r| r.get(0),
                    )
                    .optional()?,
                None => conn
                    .query_row(
                        "SELECT id FROM secrets WHERE repo_id IS NULL AND name = ?1",
                        params![clean_name],
                        |r| r.get(0),
                    )
                    .optional()?,
            }
        };

        let (id, was_updated) = if let Some(existing) = existing_id {
            conn.execute(
                "UPDATE secrets
                 SET repo_id = ?1, name = ?2, encrypted_value = ?3, nonce = ?4, masked_value = ?5,
                     allowed_stations_json = ?6, updated_at = ?7
                 WHERE id = ?8",
                params![
                    input.repo_id,
                    clean_name,
                    ciphertext,
                    nonce,
                    masked,
                    stations_json,
                    now,
                    existing
                ],
            )?;
            (existing, true)
        } else {
            let new_id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO secrets (id, repo_id, name, encrypted_value, nonce, masked_value, allowed_stations_json, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    new_id,
                    input.repo_id,
                    clean_name,
                    ciphertext,
                    nonce,
                    masked,
                    stations_json,
                    now
                ],
            )?;
            (new_id, false)
        };

        let scope_label: String = match &input.repo_id {
            Some(rid) => conn
                .query_row(
                    "SELECT COALESCE(github_owner_repo, name) FROM repositories WHERE id = ?1",
                    params![rid],
                    |r| r.get(0),
                )
                .optional()?
                .unwrap_or_else(|| "Repository".to_string()),
            None => "Global".to_string(),
        };

        Ok((
            SecretListItem {
                id,
                repo_id: input.repo_id,
                scope_label,
                name: clean_name,
                masked_value: masked,
                allowed_stations: stations,
                updated_at: now,
            },
            was_updated,
        ))
    }

    pub fn reveal_secret(&self, master_key: &[u8; 32], secret_id: &str) -> AppResult<String> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let row: Option<(Vec<u8>, Vec<u8>)> = conn
            .query_row(
                "SELECT encrypted_value, nonce FROM secrets WHERE id = ?1",
                params![secret_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;

        let (ct, nonce) = row.ok_or_else(|| AppError::NotFound(format!("Secret {secret_id}")))?;
        decrypt_secret(master_key, &ct, &nonce)
    }

    pub fn delete_secret(&self, secret_id: &str) -> AppResult<()> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let affected = conn.execute("DELETE FROM secrets WHERE id = ?1", params![secret_id])?;
        if affected == 0 {
            return Err(AppError::NotFound(format!("Secret {secret_id}")));
        }
        Ok(())
    }

    pub fn get_cli_overrides(&self) -> AppResult<HashMap<String, String>> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let mut stmt = conn.prepare("SELECT cli_id, custom_path FROM cli_settings WHERE custom_path IS NOT NULL")?;
        let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
        let mut map = HashMap::new();
        for row in rows {
            let (k, v) = row?;
            if !v.trim().is_empty() {
                map.insert(k, v);
            }
        }
        Ok(map)
    }

    pub fn set_cli_override(&self, cli_id: &str, custom_path: Option<String>) -> AppResult<()> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let now = Utc::now().timestamp();
        let cleaned = custom_path.and_then(|p| {
            let t = p.trim().to_string();
            if t.is_empty() { None } else { Some(t) }
        });
        conn.execute(
            "INSERT INTO cli_settings (cli_id, custom_path, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(cli_id) DO UPDATE SET custom_path = excluded.custom_path, updated_at = excluded.updated_at",
            params![cli_id, cleaned, now],
        )?;
        Ok(())
    }

    pub fn get_session_token_cap(&self) -> AppResult<i64> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let val: Option<String> = conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = 'session_token_cap'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        Ok(val
            .and_then(|v| v.parse::<i64>().ok())
            .filter(|&n| n > 0)
            .unwrap_or(DEFAULT_SESSION_TOKEN_CAP))
    }

    pub fn set_session_token_cap(&self, cap: i64) -> AppResult<i64> {
        let clamped = cap.clamp(10_000, 50_000_000);
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('session_token_cap', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![clamped.to_string()],
        )?;
        Ok(clamped)
    }

    pub fn get_weekly_token_cap(&self) -> AppResult<i64> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let val: Option<String> = conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = 'weekly_token_cap'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        Ok(val
            .and_then(|v| v.parse::<i64>().ok())
            .filter(|&n| n > 0)
            .unwrap_or(DEFAULT_WEEKLY_TOKEN_CAP))
    }

    pub fn set_weekly_token_cap(&self, cap: i64) -> AppResult<i64> {
        let clamped = cap.clamp(100_000, 100_000_000);
        let conn = self.conn.lock().expect("db lock poisoned");
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('weekly_token_cap', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![clamped.to_string()],
        )?;
        Ok(clamped)
    }

    #[allow(dead_code)]
    pub fn record_token_usage(
        &self,
        session_id: &str,
        package_id: Option<&str>,
        station: &str,
        runner_id: &str,
        model_id: &str,
        input_tokens: i64,
        output_tokens: i64,
        cached_tokens: i64,
        created_at: Option<i64>,
    ) -> AppResult<()> {
        let conn = self.conn.lock().expect("db lock poisoned");
        let ts = created_at.unwrap_or_else(|| Utc::now().timestamp());
        conn.execute(
            "INSERT INTO token_usage_ledger (id, session_id, package_id, station, runner_id, model_id, input_tokens, output_tokens, cached_tokens, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                Uuid::new_v4().to_string(),
                session_id,
                package_id,
                station,
                runner_id,
                model_id,
                input_tokens,
                output_tokens,
                cached_tokens,
                ts
            ],
        )?;
        Ok(())
    }

    pub fn get_token_usage_summary(
        &self,
        session_id: &str,
        session_started_at: i64,
    ) -> AppResult<TokenUsageSummary> {
        let session_cap = self.get_session_token_cap()?;
        let weekly_cap = self.get_weekly_token_cap()?;
        let conn = self.conn.lock().expect("db lock poisoned");

        let (session_in, session_out): (i64, i64) = conn.query_row(
            "SELECT COALESCE(SUM(input_tokens), 0), COALESCE(SUM(output_tokens), 0)
             FROM token_usage_ledger WHERE session_id = ?1",
            params![session_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let today = Local::now().date_naive();
        let start_date = today - Duration::days(6);
        let start_ts = Local
            .from_local_datetime(&start_date.and_hms_opt(0, 0, 0).expect("valid midnight"))
            .single()
            .map(|dt| dt.timestamp())
            .unwrap_or_else(|| Utc::now().timestamp() - 7 * 86_400);

        let mut stmt = conn.prepare(
            "SELECT created_at, input_tokens, output_tokens
             FROM token_usage_ledger WHERE created_at >= ?1",
        )?;
        let rows = stmt.query_map(params![start_ts], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))
        })?;

        let mut daily_totals: HashMap<String, i64> = HashMap::new();
        let mut week_total: i64 = 0;

        for row in rows {
            let (ts, inp, out) = row?;
            let total = inp + out;
            week_total += total;
            if let Some(dt_utc) = Utc.timestamp_opt(ts, 0).single() {
                let key = dt_utc.with_timezone(&Local).date_naive().format("%Y-%m-%d").to_string();
                *daily_totals.entry(key).or_insert(0) += total;
            }
        }

        let mut daily_points = Vec::with_capacity(7);
        for offset in 0..7 {
            let d = start_date + Duration::days(offset);
            let date_iso = d.format("%Y-%m-%d").to_string();
            let day_label = match d.weekday() {
                chrono::Weekday::Mon => "Seg",
                chrono::Weekday::Tue => "Ter",
                chrono::Weekday::Wed => "Qua",
                chrono::Weekday::Thu => "Qui",
                chrono::Weekday::Fri => "Sex",
                chrono::Weekday::Sat => "Sáb",
                chrono::Weekday::Sun => "Dom",
            }
            .to_string();
            let total_tokens = *daily_totals.get(&date_iso).unwrap_or(&0);
            daily_points.push(DailyTokenPoint {
                day_label,
                date_iso,
                total_tokens,
                is_today: d == today,
            });
        }

        let mut st_stmt = conn.prepare(
            "SELECT station, COALESCE(SUM(input_tokens), 0), COALESCE(SUM(output_tokens), 0)
             FROM token_usage_ledger
             WHERE created_at >= ?1
             GROUP BY station",
        )?;
        let by_station = st_stmt
            .query_map(params![start_ts], |r| {
                let inp: i64 = r.get(1)?;
                let out: i64 = r.get(2)?;
                Ok(StationTokenBreakdown {
                    station_key: r.get(0)?,
                    input_tokens: inp,
                    output_tokens: out,
                    total_tokens: inp + out,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let session_total = session_in + session_out;
        let session_percent = ((session_total as f64 / session_cap.max(1) as f64) * 100.0).min(100.0);
        let week_percent = ((week_total as f64 / weekly_cap.max(1) as f64) * 100.0).min(100.0);

        Ok(TokenUsageSummary {
            session_id: session_id.to_string(),
            session_started_at,
            session_input_tokens: session_in,
            session_output_tokens: session_out,
            session_total_tokens: session_total,
            session_cap_tokens: session_cap,
            session_percent,
            week_total_tokens: week_total,
            weekly_cap_tokens: weekly_cap,
            week_percent,
            daily_points,
            by_station,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_repo_with_five_default_stations() {
        let db = Database::open_in_memory().expect("in-memory db");
        let repo = db
            .create_repository(
                "code_factory".into(),
                "/tmp/code_factory".into(),
                Some("gustavo/code_factory".into()),
                "dev".into(),
                "factory:ready".into(),
                4,
                "agy",
            )
            .expect("create repo");

        let stations = db.list_station_configs(Some(&repo.id)).expect("stations");
        assert_eq!(stations.len(), 5);
        assert_eq!(stations[0].station_key, "triage");
        assert_eq!(stations[2].station_key, "coder");
        assert_eq!(stations[4].station_key, "pr_ship");
        assert!(stations[4].require_human_gate);
    }

    #[test]
    fn saves_reveals_and_updates_encrypted_secrets() {
        let db = Database::open_in_memory().expect("in-memory db");
        let key = [9u8; 32];

        let (item, updated) = db
            .save_secret(
                &key,
                SaveSecretInput {
                    id: None,
                    repo_id: None,
                    name: "github_token".into(),
                    value: "ghp_1234567890abcdef".into(),
                    allowed_stations: vec!["triage".into(), "pr_ship".into()],
                },
            )
            .expect("save secret");
        assert!(!updated);
        assert_eq!(item.name, "GITHUB_TOKEN");
        assert_eq!(item.masked_value, "ghp_••••••••cdef");

        let revealed = db.reveal_secret(&key, &item.id).expect("reveal");
        assert_eq!(revealed, "ghp_1234567890abcdef");

        let (_, updated_again) = db
            .save_secret(
                &key,
                SaveSecretInput {
                    id: None,
                    repo_id: None,
                    name: "GITHUB_TOKEN".into(),
                    value: "ghp_newTokenValue9999".into(),
                    allowed_stations: vec!["all".into()],
                },
            )
            .expect("update secret");
        assert!(updated_again);
        assert_eq!(db.list_secrets().expect("list").len(), 1);
    }

    #[test]
    fn aggregates_session_and_weekly_token_ledger() {
        let db = Database::open_in_memory().expect("in-memory db");
        let now = Utc::now().timestamp();

        db.record_token_usage("sess-1", None, "coder", "agy", "gemini-2.5-pro", 10_000, 4_000, 0, Some(now))
            .expect("record 1");
        db.record_token_usage("sess-old", None, "qa", "claude", "claude-haiku-3.5", 6_000, 2_000, 0, Some(now - 86_400))
            .expect("record 2");

        let summary = db.get_token_usage_summary("sess-1", now).expect("summary");
        assert_eq!(summary.session_total_tokens, 14_000);
        assert_eq!(summary.week_total_tokens, 22_000);
        assert_eq!(summary.daily_points.len(), 7);
        assert_eq!(summary.by_station.len(), 2);
    }
}
