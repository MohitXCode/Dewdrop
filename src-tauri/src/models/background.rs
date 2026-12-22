use serde::{Deserialize, Serialize};

use crate::models::error::{AppError, AppResult};

pub const BACKGROUND_CONFIG_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BackgroundMode {
    Default,
    Solid,
    Gradient,
    Glass,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GradientKind {
    Linear,
    Radial,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GradientStop {
    pub color: String,
    pub position: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundConfig {
    pub version: u32,
    pub mode: BackgroundMode,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solid_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gradient_kind: Option<GradientKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gradient_angle: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gradient_stops: Option<Vec<GradientStop>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glass_tint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glass_blur_px: Option<u8>,
    pub opacity: f64,
    #[serde(default)]
    pub readability_overlay: f64,
}

pub fn normalize_hex_color(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.len() != 7
        || !trimmed.starts_with('#')
        || !trimmed[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        return Err(AppError::Validation(format!(
            "Invalid hex color '{raw}'. Expected #RRGGBB."
        )));
    }
    Ok(trimmed.to_ascii_uppercase())
}

pub fn validate_background_config(config: &BackgroundConfig) -> AppResult<BackgroundConfig> {
    if config.version != BACKGROUND_CONFIG_VERSION {
        return Err(AppError::Validation(format!(
            "Unsupported background config version: {}.",
            config.version
        )));
    }
    if !config.opacity.is_finite() || !(0.25..=1.0).contains(&config.opacity) {
        return Err(AppError::Validation(
            "Background opacity must be between 0.25 and 1.0.".into(),
        ));
    }
    if !config.readability_overlay.is_finite()
        || !(0.0..=0.65).contains(&config.readability_overlay)
    {
        return Err(AppError::Validation(
            "Readability overlay must be between 0.0 and 0.65.".into(),
        ));
    }

    let preset_id = match config.preset_id.as_deref() {
        Some(raw) if !raw.trim().is_empty() => {
            let trimmed = raw.trim();
            if trimmed.len() > 48
                || !trimmed
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            {
                return Err(AppError::Validation("Invalid presetId.".into()));
            }
            Some(trimmed.to_string())
        }
        _ => None,
    };

    let solid_color = match config.solid_color.as_deref() {
        Some(c) => Some(normalize_hex_color(c)?),
        None => None,
    };

    let glass_tint = match config.glass_tint.as_deref() {
        Some(c) => Some(normalize_hex_color(c)?),
        None => None,
    };

    let glass_blur_px = config.glass_blur_px.map(|b| b.min(24));
    let gradient_angle = config.gradient_angle.map(|a| a % 360);

    let gradient_stops = match config.gradient_stops.as_ref() {
        Some(stops) => {
            if !(2..=3).contains(&stops.len()) {
                return Err(AppError::Validation(
                    "Gradients must have 2 or 3 color stops.".into(),
                ));
            }
            let mut normalized = Vec::with_capacity(stops.len());
            for stop in stops {
                if stop.position > 100 {
                    return Err(AppError::Validation(
                        "Gradient stop position must be between 0 and 100.".into(),
                    ));
                }
                normalized.push(GradientStop {
                    color: normalize_hex_color(&stop.color)?,
                    position: stop.position,
                });
            }
            Some(normalized)
        }
        None => None,
    };

    match config.mode {
        BackgroundMode::Solid if solid_color.is_none() => {
            return Err(AppError::Validation(
                "Solid background requires a solidColor.".into(),
            ));
        }
        BackgroundMode::Gradient if gradient_stops.is_none() => {
            return Err(AppError::Validation(
                "Gradient background requires 2 or 3 gradientStops.".into(),
            ));
        }
        _ => {}
    }

    Ok(BackgroundConfig {
        version: BACKGROUND_CONFIG_VERSION,
        mode: config.mode,
        preset_id,
        solid_color,
        gradient_kind: config.gradient_kind,
        gradient_angle,
        gradient_stops,
        glass_tint,
        glass_blur_px,
        opacity: (config.opacity * 100.0).round() / 100.0,
        readability_overlay: (config.readability_overlay * 100.0).round() / 100.0,
    })
}

pub fn serialize_background_config(config: &BackgroundConfig) -> AppResult<String> {
    let validated = validate_background_config(config)?;
    Ok(serde_json::to_string(&validated)?)
}

pub fn parse_background_config_opt(raw: Option<String>) -> Option<BackgroundConfig> {
    let raw = raw?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let parsed: BackgroundConfig = serde_json::from_str(trimmed).ok()?;
    validate_background_config(&parsed).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_solid_gradient_and_rejects_invalid_configs() {
        let valid_solid = BackgroundConfig {
            version: 1,
            mode: BackgroundMode::Solid,
            preset_id: Some("warm-sand".into()),
            solid_color: Some("#fbf7f0".into()),
            gradient_kind: None,
            gradient_angle: None,
            gradient_stops: None,
            glass_tint: None,
            glass_blur_px: None,
            opacity: 0.94,
            readability_overlay: 0.0,
        };
        let norm = validate_background_config(&valid_solid).unwrap();
        assert_eq!(norm.solid_color.as_deref(), Some("#FBF7F0"));

        let valid_grad = BackgroundConfig {
            version: 1,
            mode: BackgroundMode::Gradient,
            preset_id: Some("midnight-sky".into()),
            solid_color: None,
            gradient_kind: Some(GradientKind::Linear),
            gradient_angle: Some(135),
            gradient_stops: Some(vec![
                GradientStop {
                    color: "#0f1624".into(),
                    position: 0,
                },
                GradientStop {
                    color: "#1b2740".into(),
                    position: 100,
                },
            ]),
            glass_tint: None,
            glass_blur_px: None,
            opacity: 1.0,
            readability_overlay: 0.1,
        };
        assert!(validate_background_config(&valid_grad).is_ok());

        // Reject bad hex, bad opacity, and 1-stop gradient
        let bad_hex = BackgroundConfig {
            solid_color: Some("red".into()),
            ..valid_solid.clone()
        };
        assert!(validate_background_config(&bad_hex).is_err());

        let bad_opacity = BackgroundConfig {
            opacity: 0.05,
            ..valid_solid.clone()
        };
        assert!(validate_background_config(&bad_opacity).is_err());

        let bad_stops = BackgroundConfig {
            gradient_stops: Some(vec![GradientStop {
                color: "#000000".into(),
                position: 0,
            }]),
            ..valid_grad
        };
        assert!(validate_background_config(&bad_stops).is_err());

        // Corrupted JSON falls back cleanly to None
        assert!(parse_background_config_opt(Some("{invalid".into())).is_none());
    }
}
