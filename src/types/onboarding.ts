import type { UpdatePreferencesInput } from "@/types/preferences";

export type OnboardingStatus = "pending" | "completed" | "skipped";

export interface OnboardingState {
  status: OnboardingStatus;
  version: number;
  completedAt: number | null;
  updatedAt: number;
}

export interface CompleteOnboardingInput {
  preferences?: UpdatePreferencesInput;
  applyPreferences: boolean;
  replay: boolean;
}
