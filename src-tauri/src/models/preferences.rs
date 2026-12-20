use serde::{Deserialize, Serialize};

pub const MIN_WINDOW_WIDTH: u32 = 280;
pub const MIN_WINDOW_HEIGHT: u32 = 340;
pub const DEFAULT_WINDOW_WIDTH: u32 = 320;
pub const DEFAULT_WINDOW_HEIGHT: u32 = 420;
pub const MIN_OPACITY: f64 = 0.45;
pub const MAX_OPACITY: f64 = 1.0;
pub const DEFAULT_OPACITY: f64 = 0.86;
pub const DEFAULT_LIST_TITLE: &str = "Today";
pub const DEFAULT_LIST_ID: &str = "default";
pub const MAX_LIST_TITLE_CHARS: usize = 40;
pub const DEFAULT_GLOBAL_SHORTCUT: &str = "Ctrl+Shift+Space";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ThemeMode {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum AccentColor {
    #[default]
    Sage,
    Sky,
    Sand,
    Slate,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppPreferences {
    pub theme: ThemeMode,
    pub accent_color: AccentColor,
    pub opacity: f64,
    pub always_on_top: bool,
    pub launch_at_startup: bool,
    pub remember_position: bool,
    pub remember_size: bool,
    pub show_completed: bool,
    pub move_completed_to_bottom: bool,
    pub sort_by_priority: bool,
    pub selected_list_id: String,
    pub global_shortcut_enabled: bool,
    pub global_shortcut: String,
    pub list_title: String,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
    pub window_width: u32,
    pub window_height: u32,
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            theme: ThemeMode::System,
            accent_color: AccentColor::Sage,
            opacity: DEFAULT_OPACITY,
            always_on_top: false,
            launch_at_startup: false,
            remember_position: true,
            remember_size: true,
            show_completed: true,
            move_completed_to_bottom: true,
            sort_by_priority: false,
            selected_list_id: DEFAULT_LIST_ID.to_string(),
            global_shortcut_enabled: true,
            global_shortcut: DEFAULT_GLOBAL_SHORTCUT.to_string(),
            list_title: DEFAULT_LIST_TITLE.to_string(),
            window_x: None,
            window_y: None,
            window_width: DEFAULT_WINDOW_WIDTH,
            window_height: DEFAULT_WINDOW_HEIGHT,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePreferencesInput {
    pub theme: Option<ThemeMode>,
    pub accent_color: Option<AccentColor>,
    pub opacity: Option<f64>,
    pub always_on_top: Option<bool>,
    pub launch_at_startup: Option<bool>,
    pub remember_position: Option<bool>,
    pub remember_size: Option<bool>,
    pub show_completed: Option<bool>,
    pub move_completed_to_bottom: Option<bool>,
    pub sort_by_priority: Option<bool>,
    pub selected_list_id: Option<String>,
    pub global_shortcut_enabled: Option<bool>,
    pub global_shortcut: Option<String>,
    pub list_title: Option<String>,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
    pub window_width: Option<u32>,
    pub window_height: Option<u32>,
}
