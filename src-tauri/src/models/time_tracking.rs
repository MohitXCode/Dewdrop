use serde::{Deserialize, Serialize};

pub const MAX_TIME_ENTRY_NOTES_CHARS: usize = 500;
pub const MAX_DURATION_MS: i64 = 99 * 3_600_000;
pub const MIN_ESTIMATE_MS: i64 = 60_000;
pub const MAX_ESTIMATE_MS: i64 = 99 * 3_600_000;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum TimeEntrySource {
    #[default]
    Stopwatch,
    Manual,
}

impl TimeEntrySource {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stopwatch => "stopwatch",
            Self::Manual => "manual",
        }
    }

    pub fn from_db(raw: &str) -> Self {
        match raw {
            "manual" => Self::Manual,
            _ => Self::Stopwatch,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum TimeEntryStatus {
    #[default]
    Running,
    Paused,
    Completed,
}

impl TimeEntryStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Paused => "paused",
            Self::Completed => "completed",
        }
    }

    pub fn from_db(raw: &str) -> Self {
        match raw {
            "paused" => Self::Paused,
            "completed" => Self::Completed,
            _ => Self::Running,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TimeEntry {
    pub id: String,
    pub task_id: Option<String>,
    pub task_title_snapshot: Option<String>,
    pub source: TimeEntrySource,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub duration_ms: i64,
    pub paused_duration_ms: i64,
    pub status: TimeEntryStatus,
    pub notes: Option<String>,
    pub last_state_change_at: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveStopwatchSnapshot {
    pub active_entry_id: Option<String>,
    pub task_id: Option<String>,
    pub task_title: Option<String>,
    pub status: String, // "idle" | "running" | "paused"
    pub elapsed_ms: i64,
    pub paused_duration_ms: i64,
    pub started_at: Option<i64>,
    pub uncertain_gap_ms: Option<i64>,
    pub server_time_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskTimeTotal {
    pub task_id: String,
    pub stopwatch_ms: i64,
    pub manual_ms: i64,
    pub focus_ms: i64,
    pub total_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: String,
    pub source: String, // "stopwatch" | "manual" | "focus"
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub duration_ms: i64,
    pub paused_duration_ms: i64,
    pub status: String,
    pub notes: Option<String>,
    pub editable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskTimeHistory {
    pub task_id: String,
    pub estimated_duration_ms: Option<i64>,
    pub stopwatch_ms: i64,
    pub manual_ms: i64,
    pub focus_ms: i64,
    pub total_ms: i64,
    pub entries: Vec<HistoryItem>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StartStopwatchInput {
    pub task_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddManualTimeInput {
    pub task_id: String,
    pub duration_ms: i64,
    pub started_at: Option<i64>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTimeEntryInput {
    pub id: String,
    pub duration_ms: Option<i64>,
    pub started_at: Option<i64>,
    pub notes: Option<String>,
    pub clear_notes: Option<bool>,
}
