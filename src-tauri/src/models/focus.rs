use serde::{Deserialize, Serialize};

pub const DEFAULT_FOCUS_DURATION_MINUTES: u32 = 25;
pub const DEFAULT_SHORT_BREAK_MINUTES: u32 = 5;
pub const DEFAULT_LONG_BREAK_MINUTES: u32 = 15;
pub const DEFAULT_SESSIONS_BEFORE_LONG_BREAK: u32 = 4;

pub const MIN_FOCUS_DURATION_MINUTES: u32 = 1;
pub const MAX_FOCUS_DURATION_MINUTES: u32 = 180;
pub const MIN_SHORT_BREAK_MINUTES: u32 = 1;
pub const MAX_SHORT_BREAK_MINUTES: u32 = 60;
pub const MIN_LONG_BREAK_MINUTES: u32 = 1;
pub const MAX_LONG_BREAK_MINUTES: u32 = 90;
pub const MIN_SESSIONS_BEFORE_LONG_BREAK: u32 = 1;
pub const MAX_SESSIONS_BEFORE_LONG_BREAK: u32 = 12;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum FocusSessionType {
    #[default]
    Focus,
    ShortBreak,
    LongBreak,
}

impl FocusSessionType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Focus => "focus",
            Self::ShortBreak => "shortBreak",
            Self::LongBreak => "longBreak",
        }
    }

    pub fn from_db(raw: &str) -> Self {
        match raw {
            "shortBreak" => Self::ShortBreak,
            "longBreak" => Self::LongBreak,
            _ => Self::Focus,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Focus => "Focus",
            Self::ShortBreak => "Short Break",
            Self::LongBreak => "Long Break",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum FocusSessionStatus {
    #[default]
    Idle,
    Running,
    Paused,
    Completed,
    Cancelled,
}

impl FocusSessionStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Running => "running",
            Self::Paused => "paused",
            Self::Completed => "completed",
            Self::Cancelled => "cancelled",
        }
    }

    pub fn from_db(raw: &str) -> Self {
        match raw {
            "running" => Self::Running,
            "paused" => Self::Paused,
            "completed" => Self::Completed,
            "cancelled" => Self::Cancelled,
            _ => Self::Idle,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusSession {
    pub id: String,
    pub task_id: Option<String>,
    pub task_title_snapshot: Option<String>,
    pub session_type: FocusSessionType,
    pub planned_duration_ms: i64,
    pub actual_focused_ms: i64,
    pub paused_duration_ms: i64,
    pub cycle_position: u32,
    pub status: FocusSessionStatus,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub last_state_change_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusTimerSnapshot {
    pub active_session_id: Option<String>,
    pub task_id: Option<String>,
    pub task_title: Option<String>,
    pub session_type: FocusSessionType,
    pub status: FocusSessionStatus,
    pub planned_duration_ms: i64,
    pub remaining_ms: i64,
    pub elapsed_ms: i64,
    pub paused_duration_ms: i64,
    pub cycle_position: u32,
    pub completed_focus_count: u32,
    pub sessions_before_long_break: u32,
    pub server_time_ms: i64,
    pub last_completed_type: Option<FocusSessionType>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StartFocusInput {
    pub task_id: Option<String>,
    pub task_title: Option<String>,
    pub session_type: Option<FocusSessionType>,
}
