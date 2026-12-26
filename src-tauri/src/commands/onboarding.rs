use tauri::{AppHandle, Manager, State};

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::onboarding::{CompleteOnboardingInput, OnboardingState};
use crate::services::onboarding_service;

#[tauri::command]
pub fn get_onboarding_state(db: State<'_, Database>) -> AppResult<OnboardingState> {
    onboarding_service::get_onboarding_state(&db)
}

#[tauri::command]
pub fn complete_onboarding(
    app: AppHandle,
    db: State<'_, Database>,
    input: CompleteOnboardingInput,
) -> AppResult<OnboardingState> {
    let replay = input.replay;
    let (state, updated_prefs) = onboarding_service::complete_onboarding(&db, input)?;
    if let Some(prefs) = updated_prefs {
        if let Some(main_win) = app.get_webview_window(crate::models::widget::MAIN_WIDGET_LABEL) {
            crate::apply_native_backdrop(&main_win, prefs.background_material);
        }
        for (label, win) in app.webview_windows() {
            if label.starts_with("widget-") {
                crate::apply_native_backdrop(&win, prefs.background_material);
            }
        }
        crate::emit_data_changed(&app, "preferences");
    }
    crate::finish_onboarding_window(&app, replay);
    Ok(state)
}

#[tauri::command]
pub fn skip_onboarding(
    app: AppHandle,
    db: State<'_, Database>,
    replay: Option<bool>,
) -> AppResult<OnboardingState> {
    let is_replay = replay.unwrap_or(false);
    let state = onboarding_service::skip_onboarding(&db, is_replay)?;
    crate::finish_onboarding_window(&app, is_replay);
    Ok(state)
}

#[tauri::command]
pub async fn open_onboarding_window(app: AppHandle, replay: Option<bool>) -> AppResult<()> {
    crate::open_onboarding_window(&app, replay.unwrap_or(true))
}
