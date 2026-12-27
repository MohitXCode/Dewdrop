use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

/// Default inactivity delay (ms) after hiding the main widget to tray before
/// requesting WebView2 `TrySuspend`. Immediate `SetMemoryUsageTargetLevel(LOW)`
/// and `Controller::SetIsVisible(false)` still apply right when hidden.
pub const MAIN_WINDOW_SUSPEND_DELAY_DEFAULT_MS: u64 = 60_000;

type SuspendCallback = Arc<dyn Fn(u64) + Send + Sync>;

struct MainLifecycleInner {
    generation: u64,
    is_visible: bool,
    is_suspending: bool,
    is_suspended: bool,
    pending_deadline: Option<Instant>,
    pending_generation: u64,
    worker_started: bool,
    shutdown: bool,
    on_suspend_due: Option<SuspendCallback>,
}

impl Default for MainLifecycleInner {
    fn default() -> Self {
        Self {
            generation: 0,
            is_visible: true,
            is_suspending: false,
            is_suspended: false,
            pending_deadline: None,
            pending_generation: 0,
            worker_started: false,
            shutdown: false,
            on_suspend_due: None,
        }
    }
}

/// Generation-aware, bounded-scheduler lifecycle coordinator for the main widget window.
/// Uses a single lazily-started `Condvar` worker thread so rapid hide/restore transitions
/// never spawn sleeping OS threads per event and never trigger stale suspensions.
pub struct MainWindowLifecycleState {
    inner: Arc<(Mutex<MainLifecycleInner>, Condvar)>,
}

impl Default for MainWindowLifecycleState {
    fn default() -> Self {
        Self {
            inner: Arc::new((Mutex::new(MainLifecycleInner::default()), Condvar::new())),
        }
    }
}

impl MainWindowLifecycleState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn suspend_delay_ms() -> u64 {
        std::env::var("DEWDROP_MAIN_SUSPEND_DELAY_MS")
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .filter(|&ms| ms >= 100)
            .unwrap_or(MAIN_WINDOW_SUSPEND_DELAY_DEFAULT_MS)
    }

    pub fn is_suspend_disabled() -> bool {
        std::env::var("DEWDROP_DISABLE_MAIN_SUSPEND").is_ok_and(|v| v == "1")
    }

    /// Marks the main window as hidden and advances generation to cancel any prior timer.
    pub fn mark_hidden(&self) -> u64 {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = false;
        guard.generation = guard.generation.saturating_add(1);
        guard.pending_deadline = None;
        self.inner.1.notify_all();
        guard.generation
    }

    /// Marks the main window as shown/restoring, cancelling any pending suspension and
    /// returning `(generation, was_suspended_or_suspending)`.
    pub fn mark_shown(&self) -> (u64, bool) {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible = true;
        guard.generation = guard.generation.saturating_add(1);
        guard.pending_deadline = None;
        let was_suspended = guard.is_suspended || guard.is_suspending;
        guard.is_suspended = false;
        guard.is_suspending = false;
        self.inner.1.notify_all();
        (guard.generation, was_suspended)
    }

    #[cfg(test)]
    pub fn can_suspend(&self, expected_generation: u64) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        !guard.shutdown
            && guard.generation == expected_generation
            && !guard.is_visible
            && !guard.is_suspended
            && !guard.is_suspending
    }

    /// Atomically transitions to `is_suspending = true` if `expected_generation` is still current
    /// and the window is still hidden and not already suspended/suspending.
    pub fn mark_suspend_started(&self, expected_generation: u64) -> bool {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        if guard.shutdown
            || guard.generation != expected_generation
            || guard.is_visible
            || guard.is_suspended
            || guard.is_suspending
        {
            return false;
        }
        guard.is_suspending = true;
        true
    }

    /// Records completion of `TrySuspend`. Returns `true` if the window is still hidden at
    /// `expected_generation` and suspension succeeded; returns `false` if the window was
    /// restored in the meantime (caller should immediately resume).
    pub fn mark_suspend_finished(&self, expected_generation: u64, succeeded: bool) -> bool {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_suspending = false;
        if !guard.shutdown && guard.generation == expected_generation && !guard.is_visible {
            guard.is_suspended = succeeded;
            succeeded
        } else {
            guard.is_suspended = false;
            false
        }
    }

    #[cfg(test)]
    pub fn is_visible(&self) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_visible
    }

    #[cfg(test)]
    pub fn is_suspended(&self) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.is_suspended
    }

    #[cfg(test)]
    pub fn has_pending_suspend(&self) -> bool {
        let guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.pending_deadline.is_some()
    }

    /// Schedules a bounded suspension check after `delay` for `expected_generation`.
    pub fn schedule_suspend<F>(&self, expected_generation: u64, delay: Duration, on_due: F)
    where
        F: Fn(u64) + Send + Sync + 'static,
    {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        if guard.shutdown || guard.generation != expected_generation || guard.is_visible {
            return;
        }
        guard.pending_deadline = Some(Instant::now() + delay);
        guard.pending_generation = expected_generation;
        guard.on_suspend_due = Some(Arc::new(on_due));

        if !guard.worker_started {
            guard.worker_started = true;
            let shared = Arc::clone(&self.inner);
            let _ = std::thread::Builder::new()
                .name("dewdrop-main-suspend-worker".into())
                .spawn(move || {
                    let (lock, cvar) = &*shared;
                    loop {
                        let mut g = lock.lock().unwrap_or_else(|e| e.into_inner());
                        if g.shutdown {
                            g.worker_started = false;
                            break;
                        }
                        let Some(deadline) = g.pending_deadline else {
                            g = cvar.wait(g).unwrap_or_else(|e| e.into_inner());
                            if g.shutdown {
                                g.worker_started = false;
                                break;
                            }
                            continue;
                        };
                        let now = Instant::now();
                        if now < deadline {
                            let (next_g, _) = cvar
                                .wait_timeout(g, deadline - now)
                                .unwrap_or_else(|e| e.into_inner());
                            g = next_g;
                            continue;
                        }
                        let target_gen = g.pending_generation;
                        g.pending_deadline = None;
                        let cb = if !g.shutdown
                            && g.generation == target_gen
                            && !g.is_visible
                            && !g.is_suspended
                            && !g.is_suspending
                        {
                            g.on_suspend_due.clone()
                        } else {
                            None
                        };
                        drop(g);
                        if let Some(callback) = cb {
                            callback(target_gen);
                        }
                    }
                });
        }
        self.inner.1.notify_all();
    }

    pub fn shutdown(&self) {
        let mut guard = self.inner.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.shutdown = true;
        guard.pending_deadline = None;
        guard.on_suspend_due = None;
        self.inner.1.notify_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn rapid_hide_restore_cancels_stale_suspension() {
        let state = MainWindowLifecycleState::new();
        let fired = Arc::new(AtomicUsize::new(0));
        let fired_clone = Arc::clone(&fired);

        let gen1 = state.mark_hidden();
        state.schedule_suspend(gen1, Duration::from_millis(60), move |_| {
            fired_clone.fetch_add(1, Ordering::SeqCst);
        });
        assert!(state.has_pending_suspend());

        // Restore before timer expires
        let (_gen2, was_suspended) = state.mark_shown();
        assert!(!was_suspended);
        assert!(!state.has_pending_suspend());
        assert!(!state.can_suspend(gen1));

        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(fired.load(Ordering::SeqCst), 0);
        state.shutdown();
    }

    #[test]
    fn prevents_duplicate_suspend_and_handles_restore_during_inflight_suspend() {
        let state = MainWindowLifecycleState::new();
        let g = state.mark_hidden();

        assert!(state.mark_suspend_started(g));
        // Second attempt while in-flight must be rejected
        assert!(!state.mark_suspend_started(g));

        // Simulate user restoring while TrySuspend is in-flight
        let (_g2, was_suspended) = state.mark_shown();
        assert!(was_suspended);

        // When in-flight TrySuspend finishes, mark_suspend_finished must return false
        assert!(!state.mark_suspend_finished(g, true));
        assert!(!state.is_suspended());
        state.shutdown();
    }

    #[test]
    fn normal_suspend_and_restore_cycle_tracks_was_suspended() {
        let state = MainWindowLifecycleState::new();
        let g = state.mark_hidden();
        assert!(state.mark_suspend_started(g));
        assert!(state.mark_suspend_finished(g, true));
        assert!(state.is_suspended());

        let (_g2, was_suspended) = state.mark_shown();
        assert!(was_suspended);
        assert!(!state.is_suspended());
        assert!(state.is_visible());
        state.shutdown();
    }

    #[test]
    fn hundred_rapid_transitions_stay_consistent() {
        let state = MainWindowLifecycleState::new();
        let fired = Arc::new(AtomicUsize::new(0));
        for _ in 0..100 {
            let g = state.mark_hidden();
            let f = Arc::clone(&fired);
            state.schedule_suspend(g, Duration::from_millis(50), move |_| {
                f.fetch_add(1, Ordering::SeqCst);
            });
            let (_g2, _) = state.mark_shown();
        }
        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(fired.load(Ordering::SeqCst), 0);
        assert!(state.is_visible());
        state.shutdown();
    }

    #[test]
    fn failed_try_suspend_keeps_state_unsuspended_and_recovers() {
        let state = MainWindowLifecycleState::new();
        let g = state.mark_hidden();
        assert!(state.mark_suspend_started(g));
        // Simulate unsupported API or TrySuspend returning false
        assert!(!state.mark_suspend_finished(g, false));
        assert!(!state.is_suspended());
        // Restoring after fallback reports was_suspended = false
        let (_g2, was_suspended) = state.mark_shown();
        assert!(!was_suspended);
        state.shutdown();
    }

    #[test]
    fn shutdown_cancels_pending_suspension() {
        let state = MainWindowLifecycleState::new();
        let fired = Arc::new(AtomicUsize::new(0));
        let f = Arc::clone(&fired);
        let g = state.mark_hidden();
        state.schedule_suspend(g, Duration::from_millis(80), move |_| {
            f.fetch_add(1, Ordering::SeqCst);
        });
        state.shutdown();
        std::thread::sleep(Duration::from_millis(130));
        assert_eq!(fired.load(Ordering::SeqCst), 0);
    }
}
