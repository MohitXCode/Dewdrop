import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/global.css";

const isQuickCapture = window.location.search.includes("view=quick-capture");
if (isQuickCapture) {
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
}
const App = lazy(() => import("@/App"));
const QuickCaptureApp = lazy(() => import("@/features/quick-capture/QuickCaptureApp"));

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <Suspense fallback={null}>{isQuickCapture ? <QuickCaptureApp /> : <App />}</Suspense>
  </StrictMode>,
);
