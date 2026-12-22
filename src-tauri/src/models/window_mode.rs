use serde::{Deserialize, Serialize};

use crate::models::error::{AppError, AppResult};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum WindowMode {
    #[default]
    Normal,
    AlwaysOnTop,
    Desktop,
}

impl WindowMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Normal => "normal",
            Self::AlwaysOnTop => "always_on_top",
            Self::Desktop => "desktop",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "normal" => Some(Self::Normal),
            "always_on_top" | "alwaysontop" => Some(Self::AlwaysOnTop),
            "desktop" => Some(Self::Desktop),
            _ => None,
        }
    }

    pub fn validate(raw: &str) -> AppResult<Self> {
        Self::parse(raw).ok_or_else(|| {
            AppError::Validation(format!(
                "Invalid window mode '{raw}'. Expected 'normal', 'always_on_top', or 'desktop'."
            ))
        })
    }

    pub fn from_legacy_pin(always_on_top: bool) -> Self {
        if always_on_top {
            Self::AlwaysOnTop
        } else {
            Self::Normal
        }
    }

    pub fn is_always_on_top(self) -> bool {
        matches!(self, Self::AlwaysOnTop)
    }

    pub fn is_desktop(self) -> bool {
        matches!(self, Self::Desktop)
    }

    /// Resolves effective mode when both an optional explicit mode and legacy boolean may be supplied.
    pub fn resolve(explicit: Option<Self>, legacy_pin: Option<bool>, fallback: Self) -> Self {
        if let Some(mode) = explicit {
            return mode;
        }
        if let Some(pin) = legacy_pin {
            return Self::from_legacy_pin(pin);
        }
        fallback
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_modes_and_rejects_invalid_values() {
        assert_eq!(WindowMode::parse("normal"), Some(WindowMode::Normal));
        assert_eq!(
            WindowMode::parse("always_on_top"),
            Some(WindowMode::AlwaysOnTop)
        );
        assert_eq!(WindowMode::parse("desktop"), Some(WindowMode::Desktop));
        assert_eq!(WindowMode::parse("DESKTOP"), Some(WindowMode::Desktop));
        assert_eq!(WindowMode::parse("floating"), None);
        assert!(WindowMode::validate("invalid").is_err());
    }

    #[test]
    fn keeps_legacy_pin_mapping_mutually_exclusive() {
        assert_eq!(WindowMode::from_legacy_pin(true), WindowMode::AlwaysOnTop);
        assert_eq!(WindowMode::from_legacy_pin(false), WindowMode::Normal);
        assert!(WindowMode::AlwaysOnTop.is_always_on_top());
        assert!(!WindowMode::Desktop.is_always_on_top());
        assert!(!WindowMode::Normal.is_always_on_top());
        assert_eq!(
            WindowMode::resolve(Some(WindowMode::Desktop), Some(true), WindowMode::Normal),
            WindowMode::Desktop
        );
    }
}
