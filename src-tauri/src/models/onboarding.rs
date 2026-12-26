use serde::{Deserialize, Serialize};

use crate::models::preferences::UpdatePreferencesInput;

pub const ONBOARDING_CURRENT_VERSION: u32 = 1;
pub const ONBOARDING_DEFAULT_WIDTH: u32 = 720;
pub const ONBOARDING_DEFAULT_HEIGHT: u32 = 520;
pub const ONBOARDING_MIN_WIDTH: u32 = 640;
pub const ONBOARDING_MIN_HEIGHT: u32 = 480;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum OnboardingStatus {
    #[default]
    Pending,
    Completed,
    Skipped,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OnboardingState {
    pub status: OnboardingStatus,
    pub version: u32,
    pub completed_at: Option<i64>,
    pub updated_at: i64,
}

impl Default for OnboardingState {
    fn default() -> Self {
        Self {
            status: OnboardingStatus::Pending,
            version: ONBOARDING_CURRENT_VERSION,
            completed_at: None,
            updated_at: 0,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct CompleteOnboardingInput {
    pub preferences: Option<UpdatePreferencesInput>,
    pub apply_preferences: bool,
    pub replay: bool,
}
