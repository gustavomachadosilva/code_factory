// Consumed by CLI AgentRunners in Phase 2; tested in Phase 1.
#![allow(dead_code)]

use std::collections::HashMap;

/// Environment variables stripped before launching monthly-plan CLIs
/// so tools like `claude` or `agy` never silently switch to pay-per-token API billing.
pub const STRIPPED_LLM_BILLING_ENV_VARS: &[&str] = &[
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
];

pub fn scrub_secrets(input: &str, secrets: &[(String, String)]) -> String {
    let mut output = input.to_string();
    // Sort longest values first so partial overlaps don't leak suffixes.
    let mut sorted: Vec<&(String, String)> = secrets
        .iter()
        .filter(|(_, val)| val.len() >= 4)
        .collect();
    sorted.sort_by(|a, b| b.1.len().cmp(&a.1.len()));

    for (name, value) in sorted {
        let placeholder = format!("[REDACTED:{name}]");
        output = output.replace(value.as_str(), &placeholder);
    }
    output
}

pub fn build_sanitized_cli_env(
    base_env: HashMap<String, String>,
    vault_secrets: &[(String, String)],
    strip_llm_api_keys: bool,
) -> HashMap<String, String> {
    let mut env = base_env;

    if strip_llm_api_keys {
        for key in STRIPPED_LLM_BILLING_ENV_VARS {
            env.remove(*key);
        }
    }

    for (name, value) in vault_secrets {
        if strip_llm_api_keys && STRIPPED_LLM_BILLING_ENV_VARS.contains(&name.as_str()) {
            continue;
        }
        env.insert(name.clone(), value.clone());
    }

    env
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scrubs_known_secret_values() {
        let secrets = vec![
            ("STRIPE_TEST_KEY".into(), "sk_test_51ABC999".into()),
            ("GITHUB_TOKEN".into(), "ghp_secretToken42".into()),
        ];
        let log = "Auth failed for ghp_secretToken42 while calling sk_test_51ABC999";
        assert_eq!(
            scrub_secrets(log, &secrets),
            "Auth failed for [REDACTED:GITHUB_TOKEN] while calling [REDACTED:STRIPE_TEST_KEY]"
        );
    }

    #[test]
    fn strips_llm_billing_keys_in_monthly_plan_mode() {
        let mut base = HashMap::new();
        base.insert("PATH".into(), "/usr/bin".into());
        base.insert("ANTHROPIC_API_KEY".into(), "sk-ant-paid".into());
        base.insert("GEMINI_API_KEY".into(), "AIza-paid".into());

        let vault = vec![
            ("GITHUB_TOKEN".into(), "ghp_work".into()),
            ("OPENAI_API_KEY".into(), "sk-openai-paid".into()),
        ];

        let sanitized = build_sanitized_cli_env(base, &vault, true);
        assert_eq!(sanitized.get("PATH").map(String::as_str), Some("/usr/bin"));
        assert_eq!(
            sanitized.get("GITHUB_TOKEN").map(String::as_str),
            Some("ghp_work")
        );
        assert!(!sanitized.contains_key("ANTHROPIC_API_KEY"));
        assert!(!sanitized.contains_key("GEMINI_API_KEY"));
        assert!(!sanitized.contains_key("OPENAI_API_KEY"));
    }
}
