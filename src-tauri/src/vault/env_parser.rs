#[derive(Debug, PartialEq, Eq)]
pub struct ParsedEnvEntry {
    pub name: String,
    pub value: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct ParsedEnvOutput {
    pub entries: Vec<ParsedEnvEntry>,
    pub skipped_lines: usize,
}

pub fn parse_env_content(raw: &str) -> ParsedEnvOutput {
    let mut entries = Vec::new();
    let mut skipped_lines = 0;

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        let without_export = trimmed
            .strip_prefix("export ")
            .map(str::trim)
            .unwrap_or(trimmed);

        let Some((raw_key, raw_val)) = without_export.split_once('=') else {
            skipped_lines += 1;
            continue;
        };

        let name = raw_key.trim().to_string();
        if name.is_empty()
            || !name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            skipped_lines += 1;
            continue;
        }

        let value = parse_value(raw_val.trim());
        entries.push(ParsedEnvEntry { name, value });
    }

    ParsedEnvOutput {
        entries,
        skipped_lines,
    }
}

fn parse_value(raw: &str) -> String {
    if raw.len() >= 2 && raw.starts_with('"') && raw.ends_with('"') {
        return raw[1..raw.len() - 1]
            .replace("\\n", "\n")
            .replace("\\\"", "\"");
    }
    if raw.len() >= 2 && raw.starts_with('\'') && raw.ends_with('\'') {
        return raw[1..raw.len() - 1].to_string();
    }
    if let Some((before_comment, _)) = raw.split_once(" #") {
        return before_comment.trim_end().to_string();
    }
    raw.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_standard_env_formats() {
        let content = r#"
# Database config
DATABASE_URL="postgres://user:pass@localhost:5432/app?sslmode=disable"
export GITHUB_TOKEN='ghp_abc=123'
STRIPE_KEY=sk_test_12345 # inline comment
INVALID LINE WITHOUT EQUALS
BAD-KEY=123
"#;
        let parsed = parse_env_content(content);
        assert_eq!(parsed.skipped_lines, 2);
        assert_eq!(
            parsed.entries,
            vec![
                ParsedEnvEntry {
                    name: "DATABASE_URL".into(),
                    value: "postgres://user:pass@localhost:5432/app?sslmode=disable".into(),
                },
                ParsedEnvEntry {
                    name: "GITHUB_TOKEN".into(),
                    value: "ghp_abc=123".into(),
                },
                ParsedEnvEntry {
                    name: "STRIPE_KEY".into(),
                    value: "sk_test_12345".into(),
                },
            ]
        );
    }
}
