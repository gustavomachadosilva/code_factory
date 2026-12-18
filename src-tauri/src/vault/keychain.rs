use std::fs;
use std::path::Path;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use keyring::Entry;
use rand::RngCore;

use crate::error::{AppError, AppResult};

const KEYCHAIN_SERVICE: &str = "com.codefactory.app";
const KEYCHAIN_USER: &str = "vault_master_key";

pub struct MasterKeyHandle {
    pub key: [u8; 32],
    pub storage_mode: String,
}

pub fn load_or_create_master_key(app_data_dir: &Path) -> AppResult<MasterKeyHandle> {
    if let Ok(key) = try_keychain_key() {
        return Ok(MasterKeyHandle {
            key,
            storage_mode: "macOS Keychain".to_string(),
        });
    }

    let key = load_or_create_fallback_file(app_data_dir)?;
    Ok(MasterKeyHandle {
        key,
        storage_mode: "Local Protected Keyfile".to_string(),
    })
}

fn try_keychain_key() -> AppResult<[u8; 32]> {
    let entry = Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_USER)
        .map_err(|e| AppError::Keychain(e.to_string()))?;

    match entry.get_password() {
        Ok(encoded) => decode_key(&encoded),
        Err(keyring::Error::NoEntry) => {
            let mut key = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut key);
            let encoded = STANDARD.encode(key);
            entry
                .set_password(&encoded)
                .map_err(|e| AppError::Keychain(e.to_string()))?;
            Ok(key)
        }
        Err(e) => Err(AppError::Keychain(e.to_string())),
    }
}

fn load_or_create_fallback_file(app_data_dir: &Path) -> AppResult<[u8; 32]> {
    fs::create_dir_all(app_data_dir)?;
    let key_path = app_data_dir.join(".vault_master.key");

    if key_path.exists() {
        let encoded = fs::read_to_string(&key_path)?;
        return decode_key(encoded.trim());
    }

    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    let encoded = STANDARD.encode(key);
    fs::write(&key_path, &encoded)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o600);
        let _ = fs::set_permissions(&key_path, perms);
    }

    Ok(key)
}

fn decode_key(encoded: &str) -> AppResult<[u8; 32]> {
    let bytes = STANDARD
        .decode(encoded)
        .map_err(|e| AppError::Keychain(format!("Invalid key encoding: {e}")))?;
    if bytes.len() != 32 {
        return Err(AppError::Keychain("Master key must be 32 bytes".into()));
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}
