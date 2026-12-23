use serde::{Deserialize, Serialize};

use crate::models::background::{validate_background_config, BackgroundConfig};
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{AccentColor, ThemeMode};

pub const DEWTHEME_SCHEMA_VERSION: u32 = 1;
pub const DEWTHEME_KIND: &str = "dewdrop-theme";
pub const MAX_DEWTHEME_FILE_BYTES: usize = 20 * 1024 * 1024;
pub const MAX_RECENT_APPEARANCES: usize = 12;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSnapshot {
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    #[serde(default)]
    pub custom_accent_hex: Option<String>,
    pub opacity: f64,
    pub background_config: BackgroundConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppearancePreset {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub author: Option<String>,
    pub source: String,
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    pub custom_accent_hex: Option<String>,
    pub opacity: f64,
    pub background_config: BackgroundConfig,
    pub is_favorite: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteAppearance {
    pub id: String,
    pub label: String,
    pub fingerprint: String,
    pub preset_id: Option<String>,
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    pub custom_accent_hex: Option<String>,
    pub opacity: f64,
    pub background_config: BackgroundConfig,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentAppearance {
    pub id: String,
    pub label: String,
    pub fingerprint: String,
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    pub custom_accent_hex: Option<String>,
    pub opacity: f64,
    pub background_config: BackgroundConfig,
    pub applied_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWidgetSnapshot {
    pub widget_id: String,
    pub widget_name: String,
    #[serde(default)]
    pub theme_override: Option<ThemeMode>,
    #[serde(default)]
    pub accent_override: Option<AccentColor>,
    #[serde(default)]
    pub opacity_override: Option<f64>,
    #[serde(default)]
    pub background_config: Option<BackgroundConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceNoteSnapshot {
    pub note_id: String,
    pub note_title: String,
    #[serde(default)]
    pub theme_override: Option<ThemeMode>,
    pub opacity: f64,
    #[serde(default)]
    pub background_config: Option<BackgroundConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTheme {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub is_starter: bool,
    pub global_snapshot: AppearanceSnapshot,
    pub widget_snapshots: Vec<WorkspaceWidgetSnapshot>,
    pub note_snapshots: Vec<WorkspaceNoteSnapshot>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DewthemeEmbeddedAsset {
    pub id: String,
    pub sha256: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
    pub byte_size: u64,
    pub data_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DewthemeFile {
    pub schema_version: u32,
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub author: Option<String>,
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    #[serde(default)]
    pub custom_accent_hex: Option<String>,
    pub opacity: f64,
    pub background_config: BackgroundConfig,
    #[serde(default)]
    pub embedded_assets: Vec<DewthemeEmbeddedAsset>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DewthemeImportPreview {
    pub name: String,
    pub description: Option<String>,
    pub author: Option<String>,
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    pub custom_accent_hex: Option<String>,
    pub opacity: f64,
    pub background_config: BackgroundConfig,
    pub embedded_asset_count: usize,
    pub has_name_conflict: bool,
    pub conflicting_preset_id: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThemeConflictResolution {
    KeepBoth,
    Replace,
    Cancel,
}

pub fn validate_theme_text(raw: &str, field: &str, max_len: usize) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(format!("{field} cannot be empty.")));
    }
    if trimmed.chars().count() > max_len {
        return Err(AppError::Validation(format!(
            "{field} must be at most {max_len} characters."
        )));
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("<script")
        || lower.contains("javascript:")
        || lower.contains("data:text/html")
        || lower.contains("http://")
        || lower.contains("https://")
    {
        return Err(AppError::Validation(format!(
            "{field} contains disallowed script or remote URL content."
        )));
    }
    Ok(trimmed.to_string())
}

pub fn validate_optional_theme_text(
    raw: Option<&str>,
    field: &str,
    max_len: usize,
) -> AppResult<Option<String>> {
    match raw {
        None => Ok(None),
        Some(val) => {
            let trimmed = val.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(validate_theme_text(trimmed, field, max_len)?))
            }
        }
    }
}

pub fn validate_appearance_snapshot(
    snapshot: &AppearanceSnapshot,
) -> AppResult<AppearanceSnapshot> {
    if !snapshot.opacity.is_finite() || snapshot.opacity < 0.25 || snapshot.opacity > 1.0 {
        return Err(AppError::Validation(
            "Appearance opacity must be between 0.25 and 1.0.".into(),
        ));
    }
    let custom_hex = match snapshot.custom_accent_hex.as_deref() {
        None => None,
        Some(raw) if raw.trim().is_empty() => None,
        Some(raw) => {
            let t = raw.trim().to_ascii_uppercase();
            if t.len() != 7 || !t.starts_with('#') || !t[1..].chars().all(|c| c.is_ascii_hexdigit())
            {
                return Err(AppError::Validation(format!(
                    "Invalid custom accent HEX color: {raw}"
                )));
            }
            Some(t)
        }
    };
    let bg = validate_background_config(&snapshot.background_config)?;
    Ok(AppearanceSnapshot {
        theme: snapshot.theme,
        accent_color: snapshot.accent_color,
        custom_accent_hex: custom_hex,
        opacity: snapshot.opacity,
        background_config: bg,
    })
}
