use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskCompletionEvent {
    pub id: String,
    pub task_id: Option<String>,
    pub task_title_snapshot: String,
    pub list_id: Option<String>,
    pub list_name_snapshot: Option<String>,
    pub recurrence_series_id: Option<String>,
    pub source: String, // "manual" | "auto"
    pub completed_at: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InsightsQuery {
    pub start_ms: i64,
    pub end_ms: i64,
    pub prev_start_ms: Option<i64>,
    pub prev_end_ms: Option<i64>,
    /// Optional fixed timezone offset in minutes east of UTC (primarily for deterministic tests).
    /// When omitted (`None`), Dewdrop uses the host OS timezone with historical DST offsets via `chrono::Local`.
    #[serde(default)]
    pub tz_offset_minutes: Option<i32>,
    /// "day" | "week" | "month"
    #[serde(default = "default_group_by")]
    pub group_by: String,
}

fn default_group_by() -> String {
    "day".into()
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InsightsOverview {
    pub tasks_completed: u64,
    pub prev_tasks_completed: Option<u64>,
    pub total_productive_ms: i64,
    pub prev_total_productive_ms: Option<i64>,
    pub stopwatch_ms: i64,
    pub manual_ms: i64,
    pub task_focus_ms: i64,
    pub standalone_focus_ms: i64,
    pub completed_focus_sessions: u64,
    pub prev_completed_focus_sessions: Option<u64>,
    pub interrupted_focus_sessions: u64,
    pub partial_focus_ms: i64,
    pub avg_completed_focus_ms: i64,
    pub short_break_count: u64,
    pub long_break_count: u64,
    pub daily_avg_ms: i64,
    pub most_productive_day: Option<String>,
    pub most_productive_day_ms: i64,
    pub current_streak: u32,
    pub longest_streak: u32,
    pub active_days: u32,
    pub most_active_weekday: Option<String>,
    pub legacy_completed_without_event: u64,
    pub include_focus_in_totals: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TimeBucket {
    pub key: String,
    pub label: String,
    pub stopwatch_ms: i64,
    pub manual_ms: i64,
    pub task_focus_ms: i64,
    pub standalone_focus_ms: i64,
    pub total_ms: i64,
    pub tasks_completed: u64,
    pub focus_sessions_completed: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BreakdownItem {
    pub id: String,
    pub label: String,
    pub duration_ms: i64,
    pub secondary_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EstimateTaskItem {
    pub task_id: String,
    pub title: String,
    pub estimated_ms: i64,
    pub actual_ms: i64,
    pub difference_ms: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EstimateAccuracySummary {
    pub evaluated_count: u64,
    pub within_estimate_count: u64,
    pub exceeded_estimate_count: u64,
    pub total_estimated_ms: i64,
    pub total_actual_ms: i64,
    pub avg_variance_ms: i64,
    pub insight_message: String,
    pub tasks: Vec<EstimateTaskItem>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HeatmapDay {
    pub date: String,
    pub tasks_completed: u64,
    pub productive_ms: i64,
    pub focus_sessions: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusHourBucket {
    pub hour: u32,
    pub duration_ms: i64,
    pub sessions: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InsightsReport {
    pub overview: InsightsOverview,
    pub buckets: Vec<TimeBucket>,
    pub focus_hours: Vec<FocusHourBucket>,
    pub by_task: Vec<BreakdownItem>,
    pub by_list: Vec<BreakdownItem>,
    pub by_tag: Vec<BreakdownItem>,
    pub by_source: Vec<BreakdownItem>,
    pub focus_by_task: Vec<BreakdownItem>,
    pub estimates: EstimateAccuracySummary,
    pub heatmap: Vec<HeatmapDay>,
}
