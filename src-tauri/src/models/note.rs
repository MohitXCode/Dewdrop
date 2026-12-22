use serde::{Deserialize, Serialize};

use crate::models::background::BackgroundConfig;
use crate::models::window_mode::WindowMode;

pub const DEFAULT_NOTE_WIDTH: u32 = 280;
pub const DEFAULT_NOTE_HEIGHT: u32 = 300;
pub const MIN_NOTE_WIDTH: u32 = 220;
pub const MIN_NOTE_HEIGHT: u32 = 200;
pub const NOTE_CONTENT_FORMAT_VERSION: i64 = 1;
pub const MAX_NOTE_CONTENT_BYTES: usize = 256 * 1024;
pub const MAX_NOTE_TITLE_CHARS: usize = 120;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StickyNote {
    pub id: String,
    pub window_label: String,
    pub title: String,
    pub content_json: String,
    pub content_text: String,
    pub content_format_version: i64,
    pub color_preset: String,
    pub theme_override: Option<String>,
    pub font_size: String,
    pub opacity: f64,
    #[serde(default)]
    pub background_config: Option<BackgroundConfig>,
    pub always_on_top: bool,
    #[serde(default)]
    pub window_mode: WindowMode,
    #[serde(default)]
    pub click_through: bool,
    pub pos_x: Option<i32>,
    pub pos_y: Option<i32>,
    pub logical_width: u32,
    pub logical_height: u32,
    pub visible: bool,
    pub restore_on_startup: bool,
    pub archived: bool,
    pub deleted_at: Option<i64>,
    pub revision: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Lightweight summary returned by Notes Manager queries so full JSON documents are not loaded unnecessarily.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StickyNoteSummary {
    pub id: String,
    pub window_label: String,
    pub title: String,
    pub preview: String,
    pub color_preset: String,
    pub theme_override: Option<String>,
    pub always_on_top: bool,
    #[serde(default)]
    pub window_mode: WindowMode,
    #[serde(default)]
    pub click_through: bool,
    pub visible: bool,
    pub restore_on_startup: bool,
    pub archived: bool,
    pub deleted_at: Option<i64>,
    pub revision: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CreateNoteInput {
    pub title: Option<String>,
    pub content_json: Option<String>,
    pub content_text: Option<String>,
    pub color_preset: Option<String>,
    pub theme_override: Option<String>,
    pub font_size: Option<String>,
    pub opacity: Option<f64>,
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
pub struct SaveNoteContentInput {
    pub id: String,
    pub title: Option<String>,
    pub content_json: String,
    pub content_text: String,
    pub content_format_version: Option<i64>,
    pub expected_revision: Option<i64>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: String,
    pub title: Option<String>,
    pub color_preset: Option<String>,
    pub theme_override: Option<String>,
    pub clear_theme_override: Option<bool>,
    pub font_size: Option<String>,
    pub opacity: Option<f64>,
    pub background_config: Option<BackgroundConfig>,
    pub clear_background_config: Option<bool>,
    pub always_on_top: Option<bool>,
    pub window_mode: Option<WindowMode>,
    pub click_through: Option<bool>,
    pub pos_x: Option<i32>,
    pub pos_y: Option<i32>,
    pub clear_position: Option<bool>,
    pub logical_width: Option<u32>,
    pub logical_height: Option<u32>,
    pub visible: Option<bool>,
    pub restore_on_startup: Option<bool>,
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ListNotesQuery {
    pub filter: Option<String>, // "all" | "open" | "pinned" | "archived" | "deleted"
    pub search: Option<String>,
    pub sort: Option<String>, // "updated" | "created" | "title"
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ListNotesPage {
    pub items: Vec<StickyNoteSummary>,
    pub total_count: u64,
    pub has_more: bool,
}
