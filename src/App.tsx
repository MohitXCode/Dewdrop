import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { TitleBar } from "@/components/layout/TitleBar";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import { SearchBar } from "@/features/tasks/SearchBar";
import { TaskComposer } from "@/features/tasks/TaskComposer";
import { TaskList } from "@/features/tasks/TaskList";
import { isTauriRuntime } from "@/services/dewdropService";
import { appStore, useAppStore } from "@/stores/useAppStore";
import { applyVisualPreferences } from "@/utils/theme";

export function App() {
  const initialize = useAppStore((state) => state.initialize);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const toggleSettings = useAppStore((state) => state.toggleSettings);
  const preferences = useAppStore((state) => state.preferences);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (preferences.theme !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () =>
      applyVisualPreferences("system", preferences.opacity, preferences.accentColor);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [preferences.theme, preferences.opacity, preferences.accentColor]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === ",") {
        event.preventDefault();
        toggleSettings();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSettings]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | undefined;
    void listen("dewdrop://focus-composer", () => {
      if (appStore.getState().isSettingsOpen) {
        appStore.setState({ isSettingsOpen: false });
      }
      window.setTimeout(() => {
        document.getElementById("new-task-input")?.focus();
      }, 20);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  return (
    <main className="dewdrop-shell flex h-full w-full flex-col overflow-hidden">
      <TitleBar />
      {isSettingsOpen ? (
        <SettingsPanel />
      ) : (
        <>
          <SearchBar />
          <TaskComposer />
          <TaskList />
        </>
      )}
    </main>
  );
}

export default App;
