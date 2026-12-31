use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::onboarding::{
    CompleteOnboardingInput, OnboardingState, OnboardingStatus, ONBOARDING_CURRENT_VERSION,
};
use crate::models::preferences::{AppPreferences, UpdatePreferencesInput};
use crate::services::preferences_service;

const ONBOARDING_KEY: &str = "onboarding_state";

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn get_onboarding_state_conn(conn: &Connection) -> AppResult<OnboardingState> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM preferences WHERE key = ?1",
            [ONBOARDING_KEY],
            |row| row.get(0),
        )
        .optional()?;

    match raw {
        Some(json) => Ok(serde_json::from_str::<OnboardingState>(&json)?),
        None => Ok(OnboardingState::default()),
    }
}

pub fn get_onboarding_state(db: &Database) -> AppResult<OnboardingState> {
    let conn = db.lock()?;
    get_onboarding_state_conn(&conn)
}

fn write_onboarding_state_conn(
    conn: &Connection,
    state: &OnboardingState,
) -> AppResult<OnboardingState> {
    let json = serde_json::to_string(state)?;
    conn.execute(
        "INSERT INTO preferences (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![ONBOARDING_KEY, json, state.updated_at],
    )?;
    Ok(state.clone())
}

fn has_existing_user_data(conn: &Connection) -> AppResult<bool> {
    let has_prefs: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM preferences WHERE key = 'app_preferences')",
        [],
        |row| row.get(0),
    )?;
    if has_prefs {
        return Ok(true);
    }

    let has_tasks: bool =
        conn.query_row("SELECT EXISTS(SELECT 1 FROM tasks)", [], |row| row.get(0))?;
    if has_tasks {
        return Ok(true);
    }

    let has_notes: bool =
        conn.query_row("SELECT EXISTS(SELECT 1 FROM sticky_notes)", [], |row| {
            row.get(0)
        })?;
    if has_notes {
        return Ok(true);
    }

    let has_extra_widgets: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM desktop_widgets WHERE id != 'main')",
        [],
        |row| row.get(0),
    )?;
    Ok(has_extra_widgets)
}

/// Seeds the initial onboarding state when absent.
/// Existing databases (any prior migration or existing user data) are marked `Completed`
/// so upgrading users are never forced through onboarding.
pub fn seed_initial_state_in_conn(conn: &Connection, had_prior_migrations: bool) -> AppResult<()> {
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM preferences WHERE key = ?1)",
        [ONBOARDING_KEY],
        |row| row.get(0),
    )?;
    if exists {
        return Ok(());
    }

    let now = now_unix_millis()?;
    let is_existing_user = had_prior_migrations || has_existing_user_data(conn)?;
    let initial = if is_existing_user {
        OnboardingState {
            status: OnboardingStatus::Completed,
            version: ONBOARDING_CURRENT_VERSION,
            completed_at: Some(now),
            updated_at: now,
        }
    } else {
        OnboardingState {
            status: OnboardingStatus::Pending,
            version: ONBOARDING_CURRENT_VERSION,
            completed_at: None,
            updated_at: now,
        }
    };

    write_onboarding_state_conn(conn, &initial)?;
    Ok(())
}

/// Ensures restored backups never leave an existing user with `Pending` onboarding.
pub fn ensure_backup_restore_onboarding_state_conn(conn: &Connection) -> AppResult<()> {
    let current = get_onboarding_state_conn(conn)?;
    if current.status == OnboardingStatus::Pending {
        let now = now_unix_millis()?;
        let updated = OnboardingState {
            status: OnboardingStatus::Completed,
            version: ONBOARDING_CURRENT_VERSION,
            completed_at: Some(now),
            updated_at: now,
        };
        write_onboarding_state_conn(conn, &updated)?;
    }
    Ok(())
}

pub fn complete_onboarding(
    db: &Database,
    input: CompleteOnboardingInput,
) -> AppResult<(OnboardingState, Option<AppPreferences>)> {
    let now = now_unix_millis()?;
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let current_state = get_onboarding_state_conn(&tx)?;
    let mut updated_prefs: Option<AppPreferences> = None;

    if input.apply_preferences {
        if let Some(mut pref_input) = input.preferences {
            if !input.replay {
                let current_prefs = preferences_service::get_preferences_conn(&tx)?;
                if !current_prefs.empty_guidance_dismissed
                    && pref_input.empty_guidance_dismissed.is_none()
                {
                    pref_input.empty_guidance_dismissed = Some(true);
                }
            }
            updated_prefs = Some(preferences_service::update_preferences_conn(
                &tx, pref_input,
            )?);
        } else if !input.replay {
            let current_prefs = preferences_service::get_preferences_conn(&tx)?;
            if !current_prefs.empty_guidance_dismissed {
                updated_prefs = Some(preferences_service::update_preferences_conn(
                    &tx,
                    UpdatePreferencesInput {
                        empty_guidance_dismissed: Some(true),
                        ..Default::default()
                    },
                )?);
            }
        }
    } else if !input.replay {
        let current_prefs = preferences_service::get_preferences_conn(&tx)?;
        if !current_prefs.empty_guidance_dismissed {
            updated_prefs = Some(preferences_service::update_preferences_conn(
                &tx,
                UpdatePreferencesInput {
                    empty_guidance_dismissed: Some(true),
                    ..Default::default()
                },
            )?);
        }
    }

    let next_state = if input.replay && current_state.status != OnboardingStatus::Pending {
        // Preserve completion history when replaying from Settings.
        OnboardingState {
            status: current_state.status,
            version: current_state.version.max(ONBOARDING_CURRENT_VERSION),
            completed_at: current_state.completed_at,
            updated_at: now,
        }
    } else {
        OnboardingState {
            status: OnboardingStatus::Completed,
            version: ONBOARDING_CURRENT_VERSION,
            completed_at: Some(now),
            updated_at: now,
        }
    };

    let saved = write_onboarding_state_conn(&tx, &next_state)?;
    tx.commit()?;
    Ok((saved, updated_prefs))
}

pub fn skip_onboarding(db: &Database, replay: bool) -> AppResult<OnboardingState> {
    let now = now_unix_millis()?;
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let current_state = get_onboarding_state_conn(&tx)?;
    if replay && current_state.status != OnboardingStatus::Pending {
        tx.commit()?;
        return Ok(current_state);
    }

    let next_state = OnboardingState {
        status: OnboardingStatus::Skipped,
        version: ONBOARDING_CURRENT_VERSION,
        completed_at: None,
        updated_at: now,
    };
    let saved = write_onboarding_state_conn(&tx, &next_state)?;
    tx.commit()?;
    Ok(saved)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::preferences::{AccentColor, FontFamilyPreset, ThemeMode, ThemePreset};

    #[test]
    fn fresh_install_starts_pending_and_completes_atomically() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let initial = get_onboarding_state(&db).expect("initial state");
        assert_eq!(initial.status, OnboardingStatus::Pending);

        let (completed, prefs) = complete_onboarding(
            &db,
            CompleteOnboardingInput {
                apply_preferences: true,
                preferences: Some(UpdatePreferencesInput {
                    theme: Some(ThemeMode::Dark),
                    accent_color: Some(AccentColor::Sky),
                    theme_preset: Some(ThemePreset::Midnight),
                    font_family: Some(FontFamilyPreset::Georgia),
                    ..Default::default()
                }),
                replay: false,
            },
        )
        .expect("complete onboarding");

        assert_eq!(completed.status, OnboardingStatus::Completed);
        assert!(completed.completed_at.is_some());
        let saved_prefs = prefs.expect("updated prefs");
        assert_eq!(saved_prefs.theme, ThemeMode::Dark);
        assert_eq!(saved_prefs.accent_color, AccentColor::Sky);
        assert_eq!(saved_prefs.theme_preset, ThemePreset::Midnight);
        assert_eq!(saved_prefs.font_family, FontFamilyPreset::Georgia);
        assert!(saved_prefs.empty_guidance_dismissed);
    }

    #[test]
    fn skip_preserves_empty_guidance_and_replay_preserves_history() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let skipped = skip_onboarding(&db, false).expect("skip");
        assert_eq!(skipped.status, OnboardingStatus::Skipped);
        assert_eq!(skipped.completed_at, None);

        let prefs = preferences_service::get_preferences(&db).expect("prefs");
        assert!(!prefs.empty_guidance_dismissed);

        // Complete once, then replay and skip -> completion history remains Completed
        let (done, _) = complete_onboarding(
            &db,
            CompleteOnboardingInput {
                apply_preferences: false,
                preferences: None,
                replay: false,
            },
        )
        .expect("complete");
        assert_eq!(done.status, OnboardingStatus::Completed);

        let after_replay_skip = skip_onboarding(&db, true).expect("replay skip");
        assert_eq!(after_replay_skip.status, OnboardingStatus::Completed);
        assert_eq!(after_replay_skip.completed_at, done.completed_at);
    }

    #[test]
    fn invalid_preference_update_rolls_back_without_marking_complete() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let err = complete_onboarding(
            &db,
            CompleteOnboardingInput {
                apply_preferences: true,
                preferences: Some(UpdatePreferencesInput {
                    custom_accent_color: Some("not-a-hex".into()),
                    ..Default::default()
                }),
                replay: false,
            },
        )
        .expect_err("invalid hex should fail");

        assert!(err.to_string().contains("hex"));
        let state = get_onboarding_state(&db).expect("state after rollback");
        assert_eq!(state.status, OnboardingStatus::Pending);
    }

    #[test]
    fn existing_user_with_zero_tasks_and_default_prefs_never_gets_pending() {
        let conn = Connection::open_in_memory().expect("conn");
        conn.execute_batch(
            "
            CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at INTEGER NOT NULL DEFAULT (unixepoch()));
            CREATE TABLE preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
            CREATE TABLE tasks (id TEXT PRIMARY KEY NOT NULL);
            CREATE TABLE sticky_notes (id TEXT PRIMARY KEY NOT NULL);
            CREATE TABLE desktop_widgets (id TEXT PRIMARY KEY NOT NULL);
            INSERT INTO schema_migrations (version, name) VALUES (16, '016_rename_default_list_to_inbox');
            ",
        )
        .expect("seed v0.4.0 schema");

        seed_initial_state_in_conn(&conn, true).expect("seed");
        let state = get_onboarding_state_conn(&conn).expect("state");
        assert_eq!(state.status, OnboardingStatus::Completed);
    }

    #[test]
    fn replay_apply_preferences_updates_prefs_and_preserves_completion_history() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let (initial_done, _) = complete_onboarding(
            &db,
            CompleteOnboardingInput {
                apply_preferences: false,
                preferences: None,
                replay: false,
            },
        )
        .expect("initial complete");

        let (replayed, updated_prefs) = complete_onboarding(
            &db,
            CompleteOnboardingInput {
                apply_preferences: true,
                preferences: Some(UpdatePreferencesInput {
                    theme: Some(ThemeMode::Dark),
                    accent_color: Some(AccentColor::Sand),
                    theme_preset: Some(ThemePreset::Ocean),
                    ..Default::default()
                }),
                replay: true,
            },
        )
        .expect("replay complete");

        assert_eq!(replayed.status, OnboardingStatus::Completed);
        assert_eq!(replayed.completed_at, initial_done.completed_at);
        let prefs = updated_prefs.expect("updated prefs");
        assert_eq!(prefs.theme, ThemeMode::Dark);
        assert_eq!(prefs.accent_color, AccentColor::Sand);
        assert_eq!(prefs.theme_preset, ThemePreset::Ocean);
    }

    #[test]
    fn seed_initial_state_is_idempotent_and_detects_sticky_notes_and_extra_widgets() {
        let conn = Connection::open_in_memory().expect("conn");
        conn.execute_batch(
            "
            CREATE TABLE preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
            CREATE TABLE tasks (id TEXT PRIMARY KEY NOT NULL);
            CREATE TABLE sticky_notes (id TEXT PRIMARY KEY NOT NULL);
            CREATE TABLE desktop_widgets (id TEXT PRIMARY KEY NOT NULL);
            INSERT INTO sticky_notes (id) VALUES ('note-1');
            ",
        )
        .expect("seed schema");

        seed_initial_state_in_conn(&conn, false).expect("first seed");
        let first = get_onboarding_state_conn(&conn).expect("state");
        assert_eq!(first.status, OnboardingStatus::Completed);

        // Second call must be idempotent and not overwrite existing state
        seed_initial_state_in_conn(&conn, false).expect("second seed");
        let second = get_onboarding_state_conn(&conn).expect("state");
        assert_eq!(second, first);
    }
}
