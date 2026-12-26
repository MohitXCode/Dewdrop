import { lazy } from "react";

export const App = lazy(() => import("@/App"));
export const QuickCaptureApp = lazy(() => import("@/features/quick-capture/QuickCaptureApp"));
export const InsightsApp = lazy(() => import("@/features/insights/InsightsApp"));
export const StickyNoteApp = lazy(() => import("@/features/notes/StickyNoteApp"));
export const SettingsApp = lazy(() => import("@/features/settings/SettingsApp"));
export const OnboardingApp = lazy(() => import("@/features/onboarding/OnboardingApp"));
