mod agents;
mod commands;
mod db;
mod error;
mod github;
mod models;
mod orchestrator;
mod state;
mod system;
mod vault;
mod workspace;

use std::sync::atomic::AtomicBool;

use chrono::Utc;
use tauri::Manager;
use uuid::Uuid;

use crate::db::Database;
use crate::orchestrator::ActiveRunRegistry;
use crate::state::AppState;
use crate::vault::keychain::load_or_create_master_key;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve Tauri app_data_dir");

            let db_path = app_data_dir.join("code_factory.db");
            let db = Database::open(&db_path).expect("failed to initialize SQLite database");
            let key_handle = load_or_create_master_key(&app_data_dir)
                .expect("failed to initialize vault master key");

            let state = AppState {
                db,
                master_key: key_handle.key,
                key_storage_mode: key_handle.storage_mode,
                session_id: Uuid::new_v4().to_string(),
                session_started_at: Utc::now().timestamp(),
                belt_paused: AtomicBool::new(false),
                active_runs: ActiveRunRegistry::new(),
            };

            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap::get_bootstrap_state,
            commands::bootstrap::toggle_belt_pause,
            commands::repos::inspect_local_repo,
            commands::repos::list_repositories,
            commands::repos::add_repository,
            commands::repos::remove_repository,
            commands::stations::list_station_configs,
            commands::stations::update_station_config,
            commands::vault::list_secrets,
            commands::vault::save_secret,
            commands::vault::reveal_secret,
            commands::vault::delete_secret,
            commands::vault::import_env_text,
            commands::vault::import_env_file,
            commands::system::detect_clis,
            commands::system::set_cli_path,
            commands::system::get_token_usage_summary,
            commands::system::set_weekly_token_cap,
            commands::system::set_token_caps,
            commands::packages::list_packages,
            commands::packages::create_manual_package,
            commands::packages::update_package_model,
            commands::packages::sync_github_issues,
            commands::packages::start_package,
            commands::packages::pause_package,
            commands::packages::approve_package_step,
            commands::packages::send_package_message,
            commands::packages::send_back_to_coder,
            commands::packages::list_package_chat,
            commands::packages::get_package_diff,
            commands::packages::delete_package,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Code Factory");
}
