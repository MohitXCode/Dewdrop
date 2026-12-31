use tauri::{AppHandle, Emitter, Manager, State};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::note::{
    CreateNoteInput, ListNotesPage, ListNotesQuery, SaveNoteContentInput, StickyNote,
    StickyNoteSummary, UpdateNoteInput,
};
use crate::services::{note_service, preferences_service};

pub(super) fn notify_notes_changed(app: &AppHandle) {
    crate::rebuild_tray_notes_menu(app);
    let _ = app.emit("dewdrop://notes-changed", ());
}

#[tauri::command]
pub fn list_notes(
    db: State<'_, Database>,
    query: Option<ListNotesQuery>,
) -> AppResult<Vec<StickyNoteSummary>> {
    note_service::list_notes(&db, query.unwrap_or_default())
}

#[tauri::command]
pub fn list_notes_page(
    db: State<'_, Database>,
    query: Option<ListNotesQuery>,
) -> AppResult<ListNotesPage> {
    note_service::list_notes_page(&db, query.unwrap_or_default())
}

#[tauri::command]
pub fn get_note(db: State<'_, Database>, id_or_label: String) -> AppResult<Option<StickyNote>> {
    note_service::get_note(&db, &id_or_label)
}

#[tauri::command]
pub async fn create_note(
    app: AppHandle,
    db: State<'_, Database>,
    mut input: CreateNoteInput,
) -> AppResult<StickyNote> {
    if let Ok(prefs) = preferences_service::get_preferences(&db) {
        input = note_service::apply_default_note_prefs(input, &prefs);
    }
    let open_now = input.visible.unwrap_or(true);
    let note = note_service::create_note(&db, input)?;
    if open_now {
        if let Err(err) = crate::open_note_window(&app, &note) {
            let _ = note_service::delete_note_permanently(&db, &note.id);
            return Err(err);
        }
    }
    notify_notes_changed(&app);
    Ok(note)
}

fn sync_note_window_title(app: &AppHandle, note: &StickyNote) {
    if let Some(window) = app.get_webview_window(&note.window_label) {
        let subject = if note.title.trim().is_empty() {
            "Dewdrop Note"
        } else {
            note.title.trim()
        };
        let title = crate::platform::window_title::format_window_title(app, Some(subject));
        let _ = window.set_title(&title);
    }
}

#[tauri::command]
pub fn save_note_content(
    app: AppHandle,
    db: State<'_, Database>,
    input: SaveNoteContentInput,
) -> AppResult<StickyNote> {
    let prev_title = note_service::get_note(&db, &input.id)?.map(|n| n.title);
    let saved = note_service::save_note_content(&db, input)?;
    if prev_title.as_deref() != Some(saved.title.as_str()) {
        sync_note_window_title(&app, &saved);
    }
    notify_notes_changed(&app);
    Ok(saved)
}

#[tauri::command]
pub async fn update_note(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateNoteInput,
) -> AppResult<StickyNote> {
    let previous = note_service::get_note(&db, &input.id)?;
    let prev_mode = previous.as_ref().map(|p| p.window_mode);
    let prev_ct = previous.as_ref().map(|p| p.click_through);
    let updated = note_service::update_note(&db, input)?;
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        if prev_mode != Some(updated.window_mode) {
            if let Err(err) = crate::platform::window_mode::apply_window_mode_checked(
                &app,
                &updated.window_label,
                updated.window_mode,
            ) {
                // Native fallback forces Normal; persist Normal so native, DB, and UI agree.
                let _ = note_service::update_note(
                    &db,
                    UpdateNoteInput {
                        id: updated.id.clone(),
                        window_mode: Some(crate::models::window_mode::WindowMode::Normal),
                        always_on_top: Some(false),
                        ..Default::default()
                    },
                );
                notify_notes_changed(&app);
                return Err(err);
            }
        }
        if prev_ct != Some(updated.click_through) {
            if let Err(err) = crate::platform::window_mode::apply_click_through_checked(
                &app,
                &updated.window_label,
                updated.click_through,
            ) {
                // Roll back DB in BOTH directions so DB, native window, and frontend always agree.
                let _ = note_service::update_note(
                    &db,
                    UpdateNoteInput {
                        id: updated.id.clone(),
                        click_through: Some(prev_ct.unwrap_or(false)),
                        ..Default::default()
                    },
                );
                notify_notes_changed(&app);
                return Err(err);
            }
        }
        sync_note_window_title(&app, &updated);
        if updated.visible && updated.deleted_at.is_none() && !updated.archived {
            let _ = window.show();
        } else {
            let _ = window.hide();
        }
    } else if updated.visible && updated.deleted_at.is_none() && !updated.archived {
        let _ = crate::open_note_window(&app, &updated);
    }
    if let Some(previous) = previous {
        super::recovery::changed(
            &app,
            &updated.window_label,
            super::recovery::Modes(previous.window_mode, previous.click_through),
            super::recovery::Modes(updated.window_mode, updated.click_through),
        );
    }
    notify_notes_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn duplicate_note(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<StickyNote> {
    if let Some(existing) = note_service::get_note(&db, &id)? {
        if app.get_webview_window(&existing.window_label).is_some() {
            crate::flush_note_window_before_action(&app, &existing.window_label).await?;
        }
    }
    let note = note_service::duplicate_note(&db, &id)?;
    if let Err(err) = crate::open_note_window(&app, &note) {
        let _ = note_service::delete_note_permanently(&db, &note.id);
        return Err(err);
    }
    notify_notes_changed(&app);
    Ok(note)
}

#[tauri::command]
pub async fn show_note(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<StickyNote> {
    let updated = note_service::update_note(
        &db,
        UpdateNoteInput {
            id,
            visible: Some(true),
            ..Default::default()
        },
    )?;
    if updated.deleted_at.is_some() || updated.archived {
        return Err(AppError::Validation(
            "Restore this note before opening it.".into(),
        ));
    }
    crate::open_note_window(&app, &updated)?;
    notify_notes_changed(&app);
    Ok(updated)
}

/// Shared async hide operation used by both UI commands and system tray actions.
pub async fn hide_note_by_id(app: &AppHandle, id: &str) -> AppResult<StickyNote> {
    let db = app.state::<Database>();
    if let Some(existing) = note_service::get_note(&db, id)? {
        if app.get_webview_window(&existing.window_label).is_some() {
            crate::flush_note_window_before_action(app, &existing.window_label).await?;
        }
    }
    let updated = note_service::update_note(
        &db,
        UpdateNoteInput {
            id: id.to_string(),
            visible: Some(false),
            ..Default::default()
        },
    )?;
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        if let Some(debouncer) = app.try_state::<std::sync::Arc<crate::WindowBoundsDebouncer>>() {
            debouncer.cancel_note(&updated.window_label);
        }
        // Destroy inactive note WebView after persistence so hidden notes consume zero renderer RAM.
        let _ = window.destroy();
    }
    notify_notes_changed(app);
    Ok(updated)
}

#[tauri::command]
pub async fn hide_note(app: AppHandle, id: String) -> AppResult<StickyNote> {
    hide_note_by_id(&app, &id).await
}

#[tauri::command]
pub async fn show_all_notes(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    let notes = note_service::list_notes(
        &db,
        ListNotesQuery {
            filter: Some("all".into()),
            limit: Some(25),
            ..Default::default()
        },
    )?;
    for n in notes {
        if let Ok(updated) = note_service::update_note(
            &db,
            UpdateNoteInput {
                id: n.id,
                visible: Some(true),
                ..Default::default()
            },
        ) {
            let _ = crate::open_note_window(&app, &updated);
        }
    }
    notify_notes_changed(&app);
    Ok(())
}

/// Shared async bulk-hide operation (no arbitrary record limit) used by UI and system tray.
pub async fn hide_all_notes_impl(app: &AppHandle) -> AppResult<()> {
    let notes = {
        let db = app.state::<Database>();
        note_service::list_all_open_notes(&db)?
    };
    for n in &notes {
        if app.get_webview_window(&n.window_label).is_some() {
            crate::flush_note_window_before_action(app, &n.window_label).await?;
        }
    }
    let db = app.state::<Database>();
    for n in notes {
        note_service::update_note(
            &db,
            UpdateNoteInput {
                id: n.id,
                visible: Some(false),
                ..Default::default()
            },
        )?;
        if let Some(window) = app.get_webview_window(&n.window_label) {
            if let Some(debouncer) = app.try_state::<std::sync::Arc<crate::WindowBoundsDebouncer>>()
            {
                debouncer.cancel_note(&n.window_label);
            }
            let _ = window.destroy();
        }
    }
    notify_notes_changed(app);
    Ok(())
}

#[tauri::command]
pub async fn hide_all_notes(app: AppHandle) -> AppResult<()> {
    hide_all_notes_impl(&app).await
}

#[tauri::command]
pub async fn soft_delete_note(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<StickyNote> {
    if let Some(existing) = note_service::get_note(&db, &id)? {
        if app.get_webview_window(&existing.window_label).is_some() {
            crate::flush_note_window_before_action(&app, &existing.window_label).await?;
        }
    }
    let target = note_service::soft_delete_note(&db, &id)?;
    if let Some(debouncer) = app.try_state::<std::sync::Arc<crate::WindowBoundsDebouncer>>() {
        debouncer.cancel_note(&target.window_label);
    }
    if let Some(window) = app.get_webview_window(&target.window_label) {
        let _ = window.destroy();
    }
    notify_notes_changed(&app);
    Ok(target)
}

#[tauri::command]
pub async fn restore_note(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<StickyNote> {
    let restored = note_service::restore_note(&db, &id)?;
    let _ = crate::open_note_window(&app, &restored);
    notify_notes_changed(&app);
    Ok(restored)
}

#[tauri::command]
pub async fn delete_note_permanently(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<()> {
    let target = note_service::get_note(&db, &id)?;
    if let Some(ref n) = target {
        if let Some(debouncer) = app.try_state::<std::sync::Arc<crate::WindowBoundsDebouncer>>() {
            debouncer.cancel_note(&n.window_label);
        }
    }
    note_service::delete_note_permanently(&db, &id)?;
    if let Some(n) = target {
        if let Some(window) = app.get_webview_window(&n.window_label) {
            let _ = window.destroy();
        }
    }
    notify_notes_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn acknowledge_note_flush(
    app: AppHandle,
    window: tauri::WebviewWindow,
    request_id: String,
    ok: bool,
) -> AppResult<()> {
    // Use the native calling window identity so one window cannot forge another's flush ack.
    crate::handle_note_flush_ack(&app, &request_id, window.label(), ok);
    Ok(())
}
