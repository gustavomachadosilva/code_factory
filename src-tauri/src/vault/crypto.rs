use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use rand::RngCore;

use crate::error::{AppError, AppResult};

pub fn encrypt_secret(master_key: &[u8; 32], plaintext: &str) -> AppResult<(Vec<u8>, Vec<u8>)> {
    let cipher = Aes256Gcm::new_from_slice(master_key)
        .map_err(|e| AppError::Crypto(format!("Invalid AES key: {e}")))?;

    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|e| AppError::Crypto(format!("Encryption failed: {e}")))?;

    Ok((ciphertext, nonce_bytes.to_vec()))
}

pub fn decrypt_secret(
    master_key: &[u8; 32],
    ciphertext: &[u8],
    nonce_bytes: &[u8],
) -> AppResult<String> {
    if nonce_bytes.len() != 12 {
        return Err(AppError::Crypto("Invalid nonce length".into()));
    }

    let cipher = Aes256Gcm::new_from_slice(master_key)
        .map_err(|e| AppError::Crypto(format!("Invalid AES key: {e}")))?;
    let nonce = Nonce::from_slice(nonce_bytes);

    let plaintext_bytes = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| AppError::Crypto("Decryption failed or ciphertext tampered".into()))?;

    String::from_utf8(plaintext_bytes)
        .map_err(|e| AppError::Crypto(format!("Decrypted secret is not valid UTF-8: {e}")))
}

pub fn mask_secret_value(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    if chars.len() <= 8 {
        return "••••••••".to_string();
    }
    let prefix: String = chars[..4].iter().collect();
    let suffix: String = chars[chars.len() - 4..].iter().collect();
    format!("{prefix}••••••••{suffix}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_encryption_works() {
        let key = [42u8; 32];
        let secret = "ghp_superSecretToken123456";
        let (ct, nonce) = encrypt_secret(&key, secret).expect("encrypt");
        assert_ne!(ct, secret.as_bytes());
        let plain = decrypt_secret(&key, &ct, &nonce).expect("decrypt");
        assert_eq!(plain, secret);
    }

    #[test]
    fn rejects_tampered_ciphertext() {
        let key = [7u8; 32];
        let (mut ct, nonce) = encrypt_secret(&key, "my_secret_value").expect("encrypt");
        ct[0] ^= 0xFF;
        let result = decrypt_secret(&key, &ct, &nonce);
        assert!(result.is_err());
    }

    #[test]
    fn masks_short_and_long_values() {
        assert_eq!(mask_secret_value("short"), "••••••••");
        assert_eq!(mask_secret_value("ghp_123456789abcd"), "ghp_••••••••abcd");
    }
}
