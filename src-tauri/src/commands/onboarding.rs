use tauri::{AppHandle, Emitter, State};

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
    let (state, updated_prefs) = onboarding_service::complete_onboarding(&db, input)?;
    if let Some(prefs) = updated_prefs {
        let _ = app.emit("dewdrop://preferences-updated", &prefs);
    }
    crate::finish_onboarding_window(&app);
    Ok(state)
}

#[tauri::command]
pub fn skip_onboarding(
    app: AppHandle,
    db: State<'_, Database>,
    replay: Option<bool>,
) -> AppResult<OnboardingState> {
    let state = onboarding_service::skip_onboarding(&db, replay.unwrap_or(false))?;
    crate::finish_onboarding_window(&app);
    Ok(state)
}

#[tauri::command]
pub async fn open_onboarding_window(app: AppHandle, replay: Option<bool>) -> AppResult<()> {
    crate::open_onboarding_window(&app, replay.unwrap_or(true))
}
