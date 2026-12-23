use serde::{Deserialize, Serialize};

use crate::models::error::{AppError, AppResult};

pub const BACKGROUND_CONFIG_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BackgroundMode {
    #[default]
    Default,
    Solid,
    Gradient,
    Glass,
    Image,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GradientKind {
    Linear,
    Radial,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImageFitMode {
    Cover,
    Contain,
    Stretch,
    Tile,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_asset_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_fit: Option<ImageFitMode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_pos_x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_pos_y: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_zoom: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_blur_px: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_brightness: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_contrast: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_saturation: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_tint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_tint_opacity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auto_readability: Option<bool>,
    pub opacity: f64,
    #[serde(default)]
    pub readability_overlay: f64,
}

impl Default for BackgroundConfig {
    fn default() -> Self {
        Self {
            version: BACKGROUND_CONFIG_VERSION,
            mode: BackgroundMode::Default,
            preset_id: None,
            solid_color: None,
            gradient_kind: None,
            gradient_angle: None,
            gradient_stops: None,
            glass_tint: None,
            glass_blur_px: None,
            image_asset_id: None,
            image_fit: None,
            image_pos_x: None,
            image_pos_y: None,
            image_zoom: None,
            image_blur_px: None,
            image_brightness: None,
            image_contrast: None,
            image_saturation: None,
            image_tint: None,
            image_tint_opacity: None,
            auto_readability: None,
            opacity: 0.92,
            readability_overlay: 0.0,
        }
    }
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

fn validate_finite_range(
    val: Option<f64>,
    min: f64,
    max: f64,
    name: &str,
) -> AppResult<Option<f64>> {
    match val {
        Some(v) => {
            if !v.is_finite() || !(min..=max).contains(&v) {
                return Err(AppError::Validation(format!(
                    "{name} must be between {min} and {max}."
                )));
            }
            Ok(Some((v * 100.0).round() / 100.0))
        }
        None => Ok(None),
    }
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
        || !(0.0..=0.75).contains(&config.readability_overlay)
    {
        return Err(AppError::Validation(
            "Readability overlay must be between 0.0 and 0.75.".into(),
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

    let image_tint = match config.image_tint.as_deref() {
        Some(c) if !c.trim().is_empty() => Some(normalize_hex_color(c)?),
        _ => None,
    };

    let image_asset_id = match config.image_asset_id.as_deref() {
        Some(id) if !id.trim().is_empty() => {
            Some(crate::services::background_asset_service::validate_asset_id(id)?)
        }
        _ => None,
    };

    let glass_blur_px = config.glass_blur_px.map(|b| b.min(24));
    let image_blur_px = config.image_blur_px.map(|b| b.min(24));
    let gradient_angle = config.gradient_angle.map(|a| a % 360);

    let image_pos_x = validate_finite_range(config.image_pos_x, 0.0, 100.0, "imagePosX")?;
    let image_pos_y = validate_finite_range(config.image_pos_y, 0.0, 100.0, "imagePosY")?;
    let image_zoom = validate_finite_range(config.image_zoom, 1.0, 2.5, "imageZoom")?;
    let image_brightness =
        validate_finite_range(config.image_brightness, 0.5, 1.5, "imageBrightness")?;
    let image_contrast = validate_finite_range(config.image_contrast, 0.5, 1.5, "imageContrast")?;
    let image_saturation =
        validate_finite_range(config.image_saturation, 0.0, 1.5, "imageSaturation")?;
    let image_tint_opacity =
        validate_finite_range(config.image_tint_opacity, 0.0, 0.65, "imageTintOpacity")?;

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
        BackgroundMode::Image if image_asset_id.is_none() => {
            return Err(AppError::Validation(
                "Image background requires an imageAssetId.".into(),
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
        image_asset_id,
        image_fit: config.image_fit,
        image_pos_x,
        image_pos_y,
        image_zoom,
        image_blur_px,
        image_brightness,
        image_contrast,
        image_saturation,
        image_tint,
        image_tint_opacity,
        auto_readability: config.auto_readability,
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
    fn validates_solid_gradient_image_and_rejects_invalid_configs() {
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
            image_asset_id: None,
            image_fit: None,
            image_pos_x: None,
            image_pos_y: None,
            image_zoom: None,
            image_blur_px: None,
            image_brightness: None,
            image_contrast: None,
            image_saturation: None,
            image_tint: None,
            image_tint_opacity: None,
            auto_readability: None,
            opacity: 0.94,
            readability_overlay: 0.0,
        };
        let norm = validate_background_config(&valid_solid).unwrap();
        assert_eq!(norm.solid_color.as_deref(), Some("#FBF7F0"));

        let valid_image = BackgroundConfig {
            version: 1,
            mode: BackgroundMode::Image,
            preset_id: None,
            solid_color: None,
            gradient_kind: None,
            gradient_angle: None,
            gradient_stops: None,
            glass_tint: None,
            glass_blur_px: None,
            image_asset_id: Some("asset-123".into()),
            image_fit: Some(ImageFitMode::Cover),
            image_pos_x: Some(50.0),
            image_pos_y: Some(40.0),
            image_zoom: Some(1.25),
            image_blur_px: Some(8),
            image_brightness: Some(1.0),
            image_contrast: Some(1.05),
            image_saturation: Some(0.95),
            image_tint: Some("#1e322c".into()),
            image_tint_opacity: Some(0.25),
            auto_readability: Some(true),
            opacity: 1.0,
            readability_overlay: 0.35,
        };
        assert!(validate_background_config(&valid_image).is_ok());

        // Reject missing assetId on Image mode & path traversal assetId
        let missing_asset = BackgroundConfig {
            image_asset_id: None,
            ..valid_image.clone()
        };
        assert!(validate_background_config(&missing_asset).is_err());

        let bad_asset = BackgroundConfig {
            image_asset_id: Some("../secret".into()),
            ..valid_image
        };
        assert!(validate_background_config(&bad_asset).is_err());

        assert!(parse_background_config_opt(Some("{invalid".into())).is_none());
    }
}
