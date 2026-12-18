use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Repository {
    pub id: String,
    pub name: String,
    pub local_path: String,
    pub github_owner_repo: Option<String>,
    pub default_branch: String,
    pub intake_label: String,
    pub max_worktrees: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInspection {
    pub is_git_repo: bool,
    pub root_path: String,
    pub name: String,
    pub github_owner_repo: Option<String>,
    pub default_branch: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddRepositoryInput {
    pub local_path: String,
    pub name: Option<String>,
    pub github_owner_repo: Option<String>,
    pub intake_label: Option<String>,
    pub max_worktrees: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StationConfig {
    pub id: String,
    pub repo_id: String,
    pub station_key: String,
    pub display_name: String,
    pub runner_id: String,
    pub model_id: String,
    pub max_retries: i64,
    pub require_human_gate: bool,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStationConfigInput {
    pub id: String,
    pub runner_id: String,
    pub model_id: String,
    pub max_retries: i64,
    pub require_human_gate: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretListItem {
    pub id: String,
    pub repo_id: Option<String>,
    pub scope_label: String,
    pub name: String,
    pub masked_value: String,
    pub allowed_stations: Vec<String>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSecretInput {
    pub id: Option<String>,
    pub repo_id: Option<String>,
    pub name: String,
    pub value: String,
    pub allowed_stations: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvImportResult {
    pub imported_count: usize,
    pub updated_count: usize,
    pub skipped_lines: usize,
    pub names: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CliModelOption {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliStatus {
    pub id: String,
    pub label: String,
    pub installed: bool,
    pub resolved_path: Option<String>,
    pub custom_path: Option<String>,
    pub version: Option<String>,
    pub auth_hint: String,
    pub available_models: Vec<CliModelOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyTokenPoint {
    pub day_label: String,
    pub date_iso: String,
    pub total_tokens: i64,
    pub is_today: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StationTokenBreakdown {
    pub station_key: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsageSummary {
    pub session_id: String,
    pub session_started_at: i64,
    pub session_input_tokens: i64,
    pub session_output_tokens: i64,
    pub session_total_tokens: i64,
    pub session_cap_tokens: i64,
    pub session_percent: f64,
    pub week_total_tokens: i64,
    pub weekly_cap_tokens: i64,
    pub week_percent: f64,
    pub daily_points: Vec<DailyTokenPoint>,
    pub by_station: Vec<StationTokenBreakdown>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Package {
    pub id: String,
    pub repo_id: String,
    pub github_issue_number: Option<i64>,
    pub github_url: Option<String>,
    pub title: String,
    pub body: String,
    pub summary: String,
    pub labels: Vec<String>,
    pub stage: String,
    pub status: String,
    pub human_reason: Option<String>,
    pub branch_name: Option<String>,
    pub worktree_path: Option<String>,
    pub runner_override: Option<String>,
    pub model_override: Option<String>,
    pub retry_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageRun {
    pub id: String,
    pub package_id: String,
    pub station_key: String,
    pub runner_id: String,
    pub model_id: String,
    pub cli_session_id: Option<String>,
    pub status: String,
    pub handoff_summary: Option<String>,
    pub started_at: i64,
    pub finished_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub package_id: String,
    pub station_key: String,
    pub sender_role: String,
    pub kind: String,
    pub content: serde_json::Value,
    pub created_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateManualPackageInput {
    pub repo_id: String,
    pub title: String,
    pub body: String,
    pub labels: Option<Vec<String>>,
    pub auto_start: Option<bool>,
    pub runner_override: Option<String>,
    pub model_override: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubSyncResult {
    pub fetched_count: usize,
    pub created_count: usize,
    pub skipped_existing: usize,
    pub created_packages: Vec<Package>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModifiedFile {
    pub path: String,
    pub status: String,
    pub additions: i64,
    pub deletions: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageDiffResponse {
    pub branch_name: Option<String>,
    pub worktree_path: Option<String>,
    pub files: Vec<ModifiedFile>,
    pub diff_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamChunkPayload {
    pub package_id: String,
    pub station_key: String,
    pub text: String,
    pub reset: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapState {
    pub belt_paused: bool,
    pub key_storage_mode: String,
    pub repositories: Vec<Repository>,
    pub station_configs: Vec<StationConfig>,
    pub clis: Vec<CliStatus>,
    pub secrets: Vec<SecretListItem>,
    pub packages: Vec<Package>,
    pub token_usage: TokenUsageSummary,
}
