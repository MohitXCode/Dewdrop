use std::sync::Mutex;

use serde::{Deserialize, Serialize};

pub const QUICK_CAPTURE_IDLE_DESTROY_DEFAULT_MS: u64 = 120_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct QuickCaptureDraftSnapshot {
    pub text: String,
    pub selected_list_id: String,
    pub manual_priority: Option<String>,
    pub keep_original: bool,
    pub dismissed_due: bool,
    pub dismissed_reminder: bool,
    pub dismissed_recurrence: bool,
    pub dismissed_priority: bool,
    pub dismissed_tags: Vec<String>,
    pub pending_submission_id: Option<String>,
    pub has_restored_draft: bool,
    pub error: Option<String>,
}

#[derive(Debug, Default)]
struct LifecycleInner {
    generation: u64,
    is_visible: bool,
    is_busy: bool,
    draft: Option<QuickCaptureDraftSnapshot>,
}

impl LifecycleInner {
    fn has_pending_retry(&self) -> bool {
        self.draft
            .as_ref()
            .is_some_and(|d| d.pending_submission_id.is_some() && d.error.is_some())
    }
}

/// In-memory lifecycle coordinator and draft holder for the Quick Capture window.
/// Unsaved drafts live strictly in process memory and are never persisted to disk.
#[derive(Debug, Default)]
pub struct QuickCaptureLifecycleState {
    inner: Mutex<LifecycleInner>,
}

impl QuickCaptureLifecycleState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn idle_destroy_delay_ms() -> u64 {
        std::env::var("DEWDROP_QC_IDLE_DESTROY_MS")
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .filter(|&ms| ms >= 100)
            .unwrap_or(QUICK_CAPTURE_IDLE_DESTROY_DEFAULT_MS)
    }

    /// Marks Quick Capture as opening/visible and advances generation to cancel any stale timer.
    pub fn mark_open_started(&self) -> u64 {
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = true;
        guard.generation = guard.generation.saturating_add(1);
        guard.generation
    }

    /// Marks Quick Capture as hidden and returns the generation token for the cleanup timer.
    pub fn mark_hidden(&self) -> u64 {
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = false;
        guard.generation = guard.generation.saturating_add(1);
        guard.generation
    }

    pub fn mark_destroyed(&self) {
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = false;
        guard.is_busy = false;
    }

    pub fn set_busy(&self, busy: bool) {
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_busy = busy;
    }

    pub fn is_busy_or_retry(&self) -> bool {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_busy || guard.has_pending_retry()
    }

    pub fn set_draft(&self, draft: Option<QuickCaptureDraftSnapshot>) {
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.draft = draft;
    }

    pub fn get_draft(&self) -> Option<QuickCaptureDraftSnapshot> {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.draft.clone()
    }

    /// Returns true only if the timer's generation still matches, the window is hidden,
    /// and no save, database operation, or pending retry is active.
    pub fn can_destroy(&self, expected_generation: u64) -> bool {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.generation == expected_generation
            && !guard.is_visible
            && !guard.is_busy
            && !guard.has_pending_retry()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_draft(text: &str) -> QuickCaptureDraftSnapshot {
        QuickCaptureDraftSnapshot {
            text: text.to_string(),
            selected_list_id: "inbox".to_string(),
            manual_priority: Some("high".to_string()),
            keep_original: false,
            dismissed_due: false,
            dismissed_reminder: false,
            dismissed_recurrence: false,
            dismissed_priority: false,
            dismissed_tags: vec!["ignored".to_string()],
            pending_submission_id: None,
            has_restored_draft: true,
            error: None,
        }
    }

    #[test]
    fn cancels_stale_timer_on_reopen_and_rapid_cycles() {
        let state = QuickCaptureLifecycleState::new();
        let g1 = state.mark_open_started();
        assert!(!state.can_destroy(g1));

        let hide_gen = state.mark_hidden();
        assert!(state.can_destroy(hide_gen));

        // Reopening advances generation and invalidates the previous hide timer.
        let reopen_gen = state.mark_open_started();
        assert_ne!(hide_gen, reopen_gen);
        assert!(!state.can_destroy(hide_gen));
        assert!(!state.can_destroy(reopen_gen));

        // Re-hiding produces a fresh token; old tokens remain invalid.
        let hide_gen_2 = state.mark_hidden();
        assert!(!state.can_destroy(hide_gen));
        assert!(state.can_destroy(hide_gen_2));
    }

    #[test]
    fn blocks_destruction_during_active_save_or_pending_retry() {
        let state = QuickCaptureLifecycleState::new();
        state.mark_open_started();
        state.set_busy(true);
        let hide_gen = state.mark_hidden();
        assert!(!state.can_destroy(hide_gen));
        assert!(state.is_busy_or_retry());

        state.set_busy(false);
        assert!(state.can_destroy(hide_gen));

        // Pending failed-save retry must also block destruction.
        let mut retry_draft = sample_draft("Pay rent tomorrow !high #finance");
        retry_draft.pending_submission_id = Some("req-123".to_string());
        retry_draft.error = Some("Database locked".to_string());
        state.set_draft(Some(retry_draft));
        assert!(!state.can_destroy(hide_gen));
        assert!(state.is_busy_or_retry());

        // Once retry succeeds and draft is cleared, destruction is allowed.
        state.set_draft(None);
        assert!(state.can_destroy(hide_gen));
    }

    #[test]
    fn preserves_and_clears_draft_in_memory_only() {
        let state = QuickCaptureLifecycleState::new();
        let draft = sample_draft("Review PR\nLine 2 日本語 🚀");
        state.set_draft(Some(draft.clone()));
        assert_eq!(state.get_draft(), Some(draft));

        state.set_draft(None);
        assert_eq!(state.get_draft(), None);
    }
}
