use serde::{Deserialize, Serialize};

use crate::models::background::BackgroundConfig;

pub const MIN_WINDOW_WIDTH: u32 = 280;
pub const MIN_WINDOW_HEIGHT: u32 = 340;
pub const DEFAULT_WINDOW_WIDTH: u32 = 320;
pub const DEFAULT_WINDOW_HEIGHT: u32 = 420;
pub const SETTINGS_MIN_WIDTH: u32 = 680;
pub const SETTINGS_MIN_HEIGHT: u32 = 480;
pub const SETTINGS_DEFAULT_WIDTH: u32 = 960;
pub const SETTINGS_DEFAULT_HEIGHT: u32 = 680;
pub const WINDOW_BOUNDS_FORMAT_LOGICAL: u32 = 1;
pub const MIN_OPACITY: f64 = 0.45;
pub const MAX_OPACITY: f64 = 1.0;
pub const DEFAULT_OPACITY: f64 = 0.86;
pub const DEFAULT_LIST_TITLE: &str = "Inbox";
pub const DEFAULT_LIST_ID: &str = "default";
pub const MAX_LIST_TITLE_CHARS: usize = 40;
pub const DEFAULT_GLOBAL_SHORTCUT: &str = "Ctrl+Shift+Space";
pub const DEFAULT_QUICK_CAPTURE_SHORTCUT: &str = "Ctrl+Shift+A";
pub const DEFAULT_NEW_NOTE_SHORTCUT: &str = "Ctrl+Shift+N";
pub const DEFAULT_CLICK_THROUGH_RECOVERY_SHORTCUT: &str = "Ctrl+Shift+L";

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
pub enum ThemePreset {
    #[default]
    Dewdrop,
    Midnight,
    Lavender,
    Ocean,
    Forest,
    Rose,
    Sand,
    Graphite,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum BackgroundMaterial {
    #[default]
    Frosted,
    Solid,
    Translucent,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum CornerRadiusPreset {
    Sharp,
    #[default]
    Rounded,
    Pill,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum FontFamilyPreset {
    #[default]
    System,
    SegoeUi,
    SegoeUiVariable,
    Inter,
    Georgia,
    Verdana,
    Mono,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum FontSizePreset {
    Small,
    #[default]
    Default,
    Large,
    ExtraLarge,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum TaskDensity {
    Compact,
    #[default]
    Comfortable,
    Spacious,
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

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum MissedReminderBehavior {
    #[default]
    NotifyOnce,
    Skip,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GlobalShortcutStatus {
    pub enabled: bool,
    pub shortcut: String,
    pub registered: bool,
    pub conflict: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppPreferences {
    pub theme: ThemeMode,
    pub theme_preset: ThemePreset,
    pub accent_color: AccentColor,
    pub custom_accent_color: Option<String>,
    pub opacity: f64,
    pub background_material: BackgroundMaterial,
    pub corner_radius: CornerRadiusPreset,
    pub font_family: FontFamilyPreset,
    pub font_size: FontSizePreset,
    pub task_density: TaskDensity,
    pub reduce_motion: bool,
    pub always_on_top: bool,
    pub launch_at_startup: bool,
    pub remember_position: bool,
    pub remember_size: bool,
    pub lock_position: bool,
    pub lock_size: bool,
    pub auto_focus_composer: bool,
    pub show_task_count: bool,
    pub show_completed: bool,
    pub move_completed_to_bottom: bool,
    pub sort_by_priority: bool,
    pub selected_list_id: String,
    pub global_shortcut_enabled: bool,
    pub global_shortcut: String,
    #[serde(default = "default_true_flag")]
    pub quick_capture_enabled: bool,
    #[serde(default = "default_quick_capture_shortcut")]
    pub quick_capture_shortcut: String,
    #[serde(default)]
    pub quick_capture_default_list_id: Option<String>,
    #[serde(default = "default_true_flag")]
    pub quick_capture_remember_last_list: bool,
    #[serde(default)]
    pub quick_capture_last_list_id: Option<String>,
    #[serde(default)]
    pub quick_capture_keep_open: bool,
    #[serde(default = "default_true_flag")]
    pub quick_capture_preserve_draft: bool,
    #[serde(default = "default_focus_duration")]
    pub focus_duration_minutes: u32,
    #[serde(default = "default_short_break")]
    pub short_break_minutes: u32,
    #[serde(default = "default_long_break")]
    pub long_break_minutes: u32,
    #[serde(default = "default_sessions_before_long_break")]
    pub sessions_before_long_break: u32,
    #[serde(default)]
    pub focus_auto_start_breaks: bool,
    #[serde(default)]
    pub focus_auto_start_next: bool,
    #[serde(default = "default_true_flag")]
    pub focus_notifications_enabled: bool,
    #[serde(default = "default_true_flag")]
    pub focus_sound_enabled: bool,
    #[serde(default = "default_true_flag")]
    pub show_tracked_time_on_tasks: bool,
    #[serde(default = "default_true_flag")]
    pub show_task_estimates: bool,
    #[serde(default = "default_true_flag")]
    pub show_estimate_progress: bool,
    #[serde(default = "default_true_flag")]
    pub include_focus_in_time_totals: bool,
    #[serde(default = "default_true_flag")]
    pub confirm_timer_switch: bool,
    pub list_title: String,
    pub reminders_enabled: bool,
    pub default_reminder_time: String,
    pub reminder_sound_enabled: bool,
    pub quiet_hours_enabled: bool,
    pub quiet_hours_start: String,
    pub quiet_hours_end: String,
    pub missed_reminder_behavior: MissedReminderBehavior,
    pub show_task_title_in_notifications: bool,
    pub smart_parsing_enabled: bool,
    #[serde(default = "default_true_flag")]
    pub smart_hashtags_enabled: bool,
    #[serde(default = "default_true_flag")]
    pub show_tags_on_tasks: bool,
    #[serde(default)]
    pub auto_complete_parent_on_subtasks: bool,
    #[serde(default = "default_show_subtask_progress")]
    pub show_subtask_progress: bool,
    #[serde(default)]
    pub expanded_task_ids: Vec<String>,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
    pub window_width: u32,
    pub window_height: u32,
    #[serde(default)]
    pub window_bounds_version: u32,
    #[serde(default)]
    pub settings_window_x: Option<i32>,
    #[serde(default)]
    pub settings_window_y: Option<i32>,
    #[serde(default = "default_settings_window_width")]
    pub settings_window_width: u32,
    #[serde(default = "default_settings_window_height")]
    pub settings_window_height: u32,
    #[serde(default = "default_note_color")]
    pub default_note_color: String,
    #[serde(default = "default_note_theme")]
    pub default_note_theme: String,
    #[serde(default = "default_note_font_size")]
    pub default_note_font_size: String,
    #[serde(default = "default_note_width")]
    pub default_note_width: u32,
    #[serde(default = "default_note_height")]
    pub default_note_height: u32,
    #[serde(default = "default_note_opacity")]
    pub default_note_opacity: f64,
    #[serde(default)]
    pub default_note_always_on_top: bool,
    #[serde(default = "default_true_flag")]
    pub restore_open_notes_on_startup: bool,
    #[serde(default)]
    pub show_note_titles_in_tray: bool,
    #[serde(default)]
    pub new_note_shortcut_enabled: bool,
    #[serde(default = "default_new_note_shortcut")]
    pub new_note_shortcut: String,
    #[serde(default)]
    pub restore_click_through_on_startup: bool,
    #[serde(default)]
    pub click_through_recovery_shortcut_enabled: bool,
    #[serde(default = "default_click_through_recovery_shortcut")]
    pub click_through_recovery_shortcut: String,
    #[serde(default)]
    pub background_config: Option<BackgroundConfig>,
    #[serde(default)]
    pub empty_guidance_dismissed: bool,
    #[serde(default)]
    pub tray_close_explained: bool,
}

fn default_click_through_recovery_shortcut() -> String {
    DEFAULT_CLICK_THROUGH_RECOVERY_SHORTCUT.to_string()
}

fn default_settings_window_width() -> u32 {
    SETTINGS_DEFAULT_WIDTH
}

fn default_settings_window_height() -> u32 {
    SETTINGS_DEFAULT_HEIGHT
}

fn default_note_color() -> String {
    "sage".to_string()
}

fn default_note_theme() -> String {
    "system".to_string()
}

fn default_note_font_size() -> String {
    "md".to_string()
}

fn default_note_width() -> u32 {
    crate::models::note::DEFAULT_NOTE_WIDTH
}

fn default_note_height() -> u32 {
    crate::models::note::DEFAULT_NOTE_HEIGHT
}

fn default_note_opacity() -> f64 {
    0.96
}

fn default_new_note_shortcut() -> String {
    DEFAULT_NEW_NOTE_SHORTCUT.to_string()
}

fn default_true_flag() -> bool {
    true
}

fn default_quick_capture_shortcut() -> String {
    DEFAULT_QUICK_CAPTURE_SHORTCUT.to_string()
}

fn default_show_subtask_progress() -> bool {
    true
}

fn default_focus_duration() -> u32 {
    crate::models::focus::DEFAULT_FOCUS_DURATION_MINUTES
}

fn default_short_break() -> u32 {
    crate::models::focus::DEFAULT_SHORT_BREAK_MINUTES
}

fn default_long_break() -> u32 {
    crate::models::focus::DEFAULT_LONG_BREAK_MINUTES
}

fn default_sessions_before_long_break() -> u32 {
    crate::models::focus::DEFAULT_SESSIONS_BEFORE_LONG_BREAK
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            theme: ThemeMode::System,
            theme_preset: ThemePreset::Dewdrop,
            accent_color: AccentColor::Sage,
            custom_accent_color: None,
            opacity: DEFAULT_OPACITY,
            background_material: BackgroundMaterial::Frosted,
            corner_radius: CornerRadiusPreset::Rounded,
            font_family: FontFamilyPreset::System,
            font_size: FontSizePreset::Default,
            task_density: TaskDensity::Comfortable,
            reduce_motion: false,
            always_on_top: false,
            launch_at_startup: false,
            remember_position: true,
            remember_size: true,
            lock_position: false,
            lock_size: false,
            auto_focus_composer: true,
            show_task_count: true,
            show_completed: true,
            move_completed_to_bottom: true,
            sort_by_priority: false,
            selected_list_id: DEFAULT_LIST_ID.to_string(),
            global_shortcut_enabled: true,
            global_shortcut: DEFAULT_GLOBAL_SHORTCUT.to_string(),
            quick_capture_enabled: true,
            quick_capture_shortcut: DEFAULT_QUICK_CAPTURE_SHORTCUT.to_string(),
            quick_capture_default_list_id: None,
            quick_capture_remember_last_list: true,
            quick_capture_last_list_id: None,
            quick_capture_keep_open: false,
            quick_capture_preserve_draft: true,
            focus_duration_minutes: crate::models::focus::DEFAULT_FOCUS_DURATION_MINUTES,
            short_break_minutes: crate::models::focus::DEFAULT_SHORT_BREAK_MINUTES,
            long_break_minutes: crate::models::focus::DEFAULT_LONG_BREAK_MINUTES,
            sessions_before_long_break: crate::models::focus::DEFAULT_SESSIONS_BEFORE_LONG_BREAK,
            focus_auto_start_breaks: false,
            focus_auto_start_next: false,
            focus_notifications_enabled: true,
            focus_sound_enabled: true,
            show_tracked_time_on_tasks: true,
            show_task_estimates: true,
            show_estimate_progress: true,
            include_focus_in_time_totals: true,
            confirm_timer_switch: true,
            list_title: DEFAULT_LIST_TITLE.to_string(),
            reminders_enabled: true,
            default_reminder_time: "09:00".to_string(),
            reminder_sound_enabled: true,
            quiet_hours_enabled: false,
            quiet_hours_start: "22:00".to_string(),
            quiet_hours_end: "08:00".to_string(),
            missed_reminder_behavior: MissedReminderBehavior::NotifyOnce,
            show_task_title_in_notifications: true,
            smart_parsing_enabled: true,
            smart_hashtags_enabled: true,
            show_tags_on_tasks: true,
            auto_complete_parent_on_subtasks: false,
            show_subtask_progress: true,
            expanded_task_ids: Vec::new(),
            window_x: None,
            window_y: None,
            window_width: DEFAULT_WINDOW_WIDTH,
            window_height: DEFAULT_WINDOW_HEIGHT,
            window_bounds_version: WINDOW_BOUNDS_FORMAT_LOGICAL,
            settings_window_x: None,
            settings_window_y: None,
            settings_window_width: SETTINGS_DEFAULT_WIDTH,
            settings_window_height: SETTINGS_DEFAULT_HEIGHT,
            default_note_color: default_note_color(),
            default_note_theme: default_note_theme(),
            default_note_font_size: default_note_font_size(),
            default_note_width: default_note_width(),
            default_note_height: default_note_height(),
            default_note_opacity: default_note_opacity(),
            default_note_always_on_top: false,
            restore_open_notes_on_startup: true,
            show_note_titles_in_tray: false,
            new_note_shortcut_enabled: false,
            new_note_shortcut: default_new_note_shortcut(),
            restore_click_through_on_startup: false,
            click_through_recovery_shortcut_enabled: false,
            click_through_recovery_shortcut: default_click_through_recovery_shortcut(),
            background_config: None,
            empty_guidance_dismissed: false,
            tray_close_explained: false,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePreferencesInput {
    pub theme: Option<ThemeMode>,
    pub theme_preset: Option<ThemePreset>,
    pub accent_color: Option<AccentColor>,
    pub custom_accent_color: Option<String>,
    pub clear_custom_accent_color: Option<bool>,
    pub opacity: Option<f64>,
    pub background_material: Option<BackgroundMaterial>,
    pub corner_radius: Option<CornerRadiusPreset>,
    pub font_family: Option<FontFamilyPreset>,
    pub font_size: Option<FontSizePreset>,
    pub task_density: Option<TaskDensity>,
    pub reduce_motion: Option<bool>,
    pub always_on_top: Option<bool>,
    pub launch_at_startup: Option<bool>,
    pub remember_position: Option<bool>,
    pub remember_size: Option<bool>,
    pub lock_position: Option<bool>,
    pub lock_size: Option<bool>,
    pub auto_focus_composer: Option<bool>,
    pub show_task_count: Option<bool>,
    pub show_completed: Option<bool>,
    pub move_completed_to_bottom: Option<bool>,
    pub sort_by_priority: Option<bool>,
    pub selected_list_id: Option<String>,
    pub global_shortcut_enabled: Option<bool>,
    pub global_shortcut: Option<String>,
    pub quick_capture_enabled: Option<bool>,
    pub quick_capture_shortcut: Option<String>,
    pub quick_capture_default_list_id: Option<String>,
    pub clear_quick_capture_default_list_id: Option<bool>,
    pub quick_capture_remember_last_list: Option<bool>,
    pub quick_capture_last_list_id: Option<String>,
    pub quick_capture_keep_open: Option<bool>,
    pub quick_capture_preserve_draft: Option<bool>,
    pub focus_duration_minutes: Option<u32>,
    pub short_break_minutes: Option<u32>,
    pub long_break_minutes: Option<u32>,
    pub sessions_before_long_break: Option<u32>,
    pub focus_auto_start_breaks: Option<bool>,
    pub focus_auto_start_next: Option<bool>,
    pub focus_notifications_enabled: Option<bool>,
    pub focus_sound_enabled: Option<bool>,
    pub show_tracked_time_on_tasks: Option<bool>,
    pub show_task_estimates: Option<bool>,
    pub show_estimate_progress: Option<bool>,
    pub include_focus_in_time_totals: Option<bool>,
    pub confirm_timer_switch: Option<bool>,
    pub list_title: Option<String>,
    pub reminders_enabled: Option<bool>,
    pub default_reminder_time: Option<String>,
    pub reminder_sound_enabled: Option<bool>,
    pub quiet_hours_enabled: Option<bool>,
    pub quiet_hours_start: Option<String>,
    pub quiet_hours_end: Option<String>,
    pub missed_reminder_behavior: Option<MissedReminderBehavior>,
    pub show_task_title_in_notifications: Option<bool>,
    pub smart_parsing_enabled: Option<bool>,
    pub smart_hashtags_enabled: Option<bool>,
    pub show_tags_on_tasks: Option<bool>,
    pub auto_complete_parent_on_subtasks: Option<bool>,
    pub show_subtask_progress: Option<bool>,
    pub expanded_task_ids: Option<Vec<String>>,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
    pub window_width: Option<u32>,
    pub window_height: Option<u32>,
    pub window_bounds_version: Option<u32>,
    pub settings_window_x: Option<i32>,
    pub settings_window_y: Option<i32>,
    pub settings_window_width: Option<u32>,
    pub settings_window_height: Option<u32>,
    pub default_note_color: Option<String>,
    pub default_note_theme: Option<String>,
    pub default_note_font_size: Option<String>,
    pub default_note_width: Option<u32>,
    pub default_note_height: Option<u32>,
    pub default_note_opacity: Option<f64>,
    pub default_note_always_on_top: Option<bool>,
    pub restore_open_notes_on_startup: Option<bool>,
    pub show_note_titles_in_tray: Option<bool>,
    pub new_note_shortcut_enabled: Option<bool>,
    pub new_note_shortcut: Option<String>,
    pub restore_click_through_on_startup: Option<bool>,
    pub click_through_recovery_shortcut_enabled: Option<bool>,
    pub click_through_recovery_shortcut: Option<String>,
    pub background_config: Option<BackgroundConfig>,
    pub clear_background_config: Option<bool>,
    pub empty_guidance_dismissed: Option<bool>,
    pub tray_close_explained: Option<bool>,
}
