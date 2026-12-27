use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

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
    #[serde(default)]
    pub pending_retry: bool,
    pub has_restored_draft: bool,
    pub error: Option<String>,
}

type CleanupCallback = Arc<dyn Fn(u64) + Send + Sync>;

#[derive(Default)]
struct LifecycleInner {
    generation: u64,
    is_visible: bool,
    is_busy: bool,
    draft: Option<QuickCaptureDraftSnapshot>,
    pending_deadline: Option<Instant>,
    pending_generation: u64,
    worker_started: bool,
    shutdown: bool,
    on_expire: Option<CleanupCallback>,
}

impl std::fmt::Debug for LifecycleInner {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LifecycleInner")
            .field("generation", &self.generation)
            .field("is_visible", &self.is_visible)
            .field("is_busy", &self.is_busy)
            .field("draft", &self.draft)
            .field("pending_deadline", &self.pending_deadline)
            .field("pending_generation", &self.pending_generation)
            .field("worker_started", &self.worker_started)
            .field("shutdown", &self.shutdown)
            .finish()
    }
}

impl LifecycleInner {
    fn has_pending_retry(&self) -> bool {
        self.draft.as_ref().is_some_and(|d| {
            d.pending_submission_id.is_some() && (d.pending_retry || d.error.is_some())
        })
    }

    fn can_destroy_locked(&self, expected_generation: u64) -> bool {
        self.generation == expected_generation
            && !self.is_visible
            && !self.is_busy
            && !self.has_pending_retry()
    }
}

/// In-memory lifecycle coordinator and draft holder for the Quick Capture window.
/// Unsaved drafts live strictly in process memory and are never persisted to disk.
#[derive(Debug, Default)]
pub struct QuickCaptureLifecycleState {
    inner: Arc<(Mutex<LifecycleInner>, Condvar)>,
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
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = true;
        guard.generation = guard.generation.saturating_add(1);
        guard.pending_deadline = None;
        self.inner.1.notify_all();
        guard.generation
    }

    /// Marks Quick Capture as hidden and returns the generation token for the cleanup timer.
    pub fn mark_hidden(&self) -> u64 {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = false;
        guard.generation = guard.generation.saturating_add(1);
        guard.generation
    }

    pub fn mark_destroyed(&self) {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = false;
        guard.is_busy = false;
        guard.pending_deadline = None;
        self.inner.1.notify_all();
    }

    pub fn set_busy(&self, busy: bool) {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_busy = busy;
    }

    pub fn is_busy_or_retry(&self) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_busy || guard.has_pending_retry()
    }

    pub fn set_draft(&self, draft: Option<QuickCaptureDraftSnapshot>) {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.draft = draft;
    }

    pub fn get_draft(&self) -> Option<QuickCaptureDraftSnapshot> {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.draft.clone()
    }

    /// Returns true only if the timer's generation still matches, the window is hidden,
    /// and no save, database operation, or pending retry is active.
    pub fn can_destroy(&self, expected_generation: u64) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.can_destroy_locked(expected_generation)
    }

    /// Schedules (or replaces) the single bounded cleanup deadline for Quick Capture.
    /// At most one `dewdrop-qc-cleanup` worker thread is ever spawned per lifecycle instance.
    pub fn schedule_cleanup<F>(
        &self,
        expected_generation: u64,
        delay: Duration,
        on_expire: F,
    ) -> bool
    where
        F: Fn(u64) + Send + Sync + 'static,
    {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        if guard.shutdown || guard.generation != expected_generation || guard.is_visible {
            return false;
        }
        guard.on_expire = Some(Arc::new(on_expire));
        guard.pending_deadline = Some(Instant::now() + delay);
        guard.pending_generation = expected_generation;

        if !guard.worker_started {
            guard.worker_started = true;
            let shared = Arc::clone(&self.inner);
            let spawn_res = std::thread::Builder::new()
                .name("dewdrop-qc-cleanup".into())
                .spawn(move || Self::cleanup_worker_loop(shared));
            if let Err(err) = spawn_res {
                eprintln!("Dewdrop Quick Capture cleanup worker failed to start: {err}");
                guard.worker_started = false;
                guard.pending_deadline = None;
                return false;
            }
        }

        self.inner.1.notify_all();
        true
    }

    fn cleanup_worker_loop(shared: Arc<(Mutex<LifecycleInner>, Condvar)>) {
        let (lock, cv) = &*shared;
        loop {
            let mut guard = lock.lock().unwrap_or_else(|e| e.into_inner());
            if guard.shutdown {
                guard.worker_started = false;
                break;
            }
            let Some(deadline) = guard.pending_deadline else {
                guard = cv.wait(guard).unwrap_or_else(|e| e.into_inner());
                drop(guard);
                continue;
            };
            let now = Instant::now();
            if now < deadline {
                let wait_dur = deadline.saturating_duration_since(now);
                let (next_guard, _) = cv
                    .wait_timeout(guard, wait_dur)
                    .unwrap_or_else(|e| e.into_inner());
                drop(next_guard);
                continue;
            }
            let target_gen = guard.pending_generation;
            guard.pending_deadline = None;
            let callback = if guard.can_destroy_locked(target_gen) {
                guard.on_expire.clone()
            } else {
                None
            };
            drop(guard);
            if let Some(cb) = callback {
                cb(target_gen);
            }
        }
    }

    pub fn shutdown(&self) {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.shutdown = true;
        guard.pending_deadline = None;
        guard.on_expire = None;
        self.inner.1.notify_all();
    }

    #[cfg(test)]
    pub(crate) fn is_worker_started(&self) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.worker_started
    }

    #[cfg(test)]
    pub(crate) fn has_pending_deadline(&self) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.pending_deadline.is_some()
    }
}

impl Drop for QuickCaptureLifecycleState {
    fn drop(&mut self) {
        self.shutdown();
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
            pending_retry: false,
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

    #[test]
    fn bounded_cleanup_scheduling_reuses_single_worker_across_100_cycles() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let state = QuickCaptureLifecycleState::new();
        let fired = Arc::new(AtomicUsize::new(0));

        for _ in 0..100 {
            state.mark_open_started();
            let last_gen = state.mark_hidden();
            let fired_clone = Arc::clone(&fired);
            let scheduled =
                state.schedule_cleanup(last_gen, Duration::from_millis(35), move |_| {
                    fired_clone.fetch_add(1, Ordering::SeqCst);
                });
            assert!(scheduled);
            assert!(state.is_worker_started());
        }

        // Wait past the final 35ms deadline; only the final generation should fire once.
        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(fired.load(Ordering::SeqCst), 1);
        assert!(!state.has_pending_deadline());

        state.shutdown();
        std::thread::sleep(Duration::from_millis(20));
        assert!(!state.is_worker_started());
    }

    #[test]
    fn stale_cleanup_cancellation_and_reopen_during_pending_cleanup() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let state = QuickCaptureLifecycleState::new();
        let fired = Arc::new(AtomicUsize::new(0));

        state.mark_open_started();
        let g1 = state.mark_hidden();
        let fired_clone = Arc::clone(&fired);
        assert!(
            state.schedule_cleanup(g1, Duration::from_millis(45), move |_| {
                fired_clone.fetch_add(1, Ordering::SeqCst);
            })
        );
        assert!(state.has_pending_deadline());

        // Reopen before the 45ms deadline expires -> must cancel immediately.
        std::thread::sleep(Duration::from_millis(15));
        state.mark_open_started();
        assert!(!state.has_pending_deadline());
        assert!(!state.can_destroy(g1));

        // Even after waiting past the original deadline, callback must not fire.
        std::thread::sleep(Duration::from_millis(60));
        assert_eq!(fired.load(Ordering::SeqCst), 0);

        // Hide again -> schedules a fresh cleanup that does fire.
        let g2 = state.mark_hidden();
        let fired_clone2 = Arc::clone(&fired);
        assert!(
            state.schedule_cleanup(g2, Duration::from_millis(25), move |_| {
                fired_clone2.fetch_add(1, Ordering::SeqCst);
            })
        );
        std::thread::sleep(Duration::from_millis(80));
        assert_eq!(fired.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn widget_shutdown_cancels_pending_cleanup_and_exits_worker() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let state = QuickCaptureLifecycleState::new();
        let fired = Arc::new(AtomicUsize::new(0));

        state.mark_open_started();
        let g1 = state.mark_hidden();
        let fired_clone = Arc::clone(&fired);
        assert!(
            state.schedule_cleanup(g1, Duration::from_secs(5), move |_| {
                fired_clone.fetch_add(1, Ordering::SeqCst);
            })
        );
        assert!(state.is_worker_started());
        assert!(state.has_pending_deadline());

        state.shutdown();
        std::thread::sleep(Duration::from_millis(30));
        assert!(!state.has_pending_deadline());
        assert!(!state.is_worker_started());
        assert_eq!(fired.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn pending_retry_flag_protects_draft_even_without_error_string() {
        let state = QuickCaptureLifecycleState::new();
        state.mark_open_started();
        let hide_gen = state.mark_hidden();

        let mut retry_draft = sample_draft("Retry me");
        retry_draft.pending_submission_id = Some("req-retry-flag".to_string());
        retry_draft.pending_retry = true;
        retry_draft.error = None;
        state.set_draft(Some(retry_draft));

        assert!(state.is_busy_or_retry());
        assert!(!state.can_destroy(hide_gen));
    }
}
