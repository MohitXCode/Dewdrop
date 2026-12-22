use serde::{Deserialize, Serialize};

use crate::models::background::BackgroundConfig;
use crate::models::window_mode::WindowMode;

pub const MAIN_WIDGET_ID: &str = "main";
pub const MAIN_WIDGET_LABEL: &str = "main";
pub const DEFAULT_WIDGET_WIDTH: u32 = 320;
pub const DEFAULT_WIDGET_HEIGHT: u32 = 420;
pub const MIN_WIDGET_WIDTH: u32 = 280;
pub const MIN_WIDGET_HEIGHT: u32 = 340;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWidget {
    pub id: String,
    pub window_label: String,
    pub name: String,
    pub list_id: Option<String>,
    pub pos_x: Option<i32>,
    pub pos_y: Option<i32>,
    pub logical_width: u32,
    pub logical_height: u32,
    pub always_on_top: bool,
    #[serde(default)]
    pub window_mode: WindowMode,
    #[serde(default)]
    pub click_through: bool,
    pub visible: bool,
    pub restore_on_startup: bool,
    pub theme_override: Option<String>,
    pub accent_override: Option<String>,
    pub opacity_override: Option<f64>,
    #[serde(default)]
    pub background_config: Option<BackgroundConfig>,
    pub show_completed: bool,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CreateWidgetInput {
    pub name: String,
    pub list_id: Option<String>,
    pub accent_override: Option<String>,
    pub theme_override: Option<String>,
    pub opacity_override: Option<f64>,
    pub background_config: Option<BackgroundConfig>,
    pub always_on_top: Option<bool>,
    pub window_mode: Option<WindowMode>,
    pub click_through: Option<bool>,
    pub visible: Option<bool>,
    pub restore_on_startup: Option<bool>,
    pub pos_x: Option<i32>,
    pub pos_y: Option<i32>,
    pub logical_width: Option<u32>,
    pub logical_height: Option<u32>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWidgetInput {
    pub id: String,
    pub name: Option<String>,
    pub list_id: Option<String>,
    pub pos_x: Option<i32>,
    pub pos_y: Option<i32>,
    pub clear_position: Option<bool>,
    pub logical_width: Option<u32>,
    pub logical_height: Option<u32>,
    pub always_on_top: Option<bool>,
    pub window_mode: Option<WindowMode>,
    pub click_through: Option<bool>,
    pub visible: Option<bool>,
    pub restore_on_startup: Option<bool>,
    pub theme_override: Option<String>,
    pub clear_theme_override: Option<bool>,
    pub accent_override: Option<String>,
    pub clear_accent_override: Option<bool>,
    pub opacity_override: Option<f64>,
    pub clear_opacity_override: Option<bool>,
    pub background_config: Option<BackgroundConfig>,
    pub clear_background_config: Option<bool>,
    pub show_completed: Option<bool>,
}
