import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/global.css";

const isQuickCapture = window.location.search.includes("view=quick-capture");
const isInsights = window.location.search.includes("view=insights");
const isNote = window.location.search.includes("view=note");
if (isQuickCapture || isNote) {
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
}
const App = lazy(() => import("@/App"));
const QuickCaptureApp = lazy(() => import("@/features/quick-capture/QuickCaptureApp"));
// eslint-disable-next-line react-refresh/only-export-components -- entry point lazy route
const InsightsApp = lazy(() => import("@/features/insights/InsightsApp"));
// eslint-disable-next-line react-refresh/only-export-components -- entry point lazy route
const StickyNoteApp = lazy(() => import("@/features/notes/StickyNoteApp"));

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <Suspense fallback={null}>
      {isQuickCapture ? (
        <QuickCaptureApp />
      ) : isInsights ? (
        <InsightsApp />
      ) : isNote ? (
        <StickyNoteApp />
      ) : (
        <App />
      )}
    </Suspense>
  </StrictMode>,
);
