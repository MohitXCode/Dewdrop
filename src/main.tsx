import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  App,
  InsightsApp,
  OnboardingApp,
  QuickCaptureApp,
  SettingsApp,
  StickyNoteApp,
} from "@/appRoutes";
import { ModeUndo } from "@/components/layout/ModeUndo";
import "@/styles/global.css";

const isQuickCapture = window.location.search.includes("view=quick-capture");
const isInsights = window.location.search.includes("view=insights");
const isNote = window.location.search.includes("view=note");
const isSettings = window.location.search.includes("view=settings");
const isOnboarding = window.location.search.includes("view=onboarding");
if (isQuickCapture || isNote) {
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
}

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <Suspense fallback={null}>
      {new URLSearchParams(window.location.search).get("view") === "mode-undo" ? (
        <ModeUndo />
      ) : isQuickCapture ? (
        <QuickCaptureApp />
      ) : isInsights ? (
        <InsightsApp />
      ) : isNote ? (
        <StickyNoteApp />
      ) : isSettings ? (
        <SettingsApp />
      ) : isOnboarding ? (
        <OnboardingApp />
      ) : (
        <App />
      )}
    </Suspense>
  </StrictMode>,
);
