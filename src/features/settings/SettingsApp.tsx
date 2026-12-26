import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Bell,
  Clock,
  Database,
  Image as ImageIcon,
  Info,
  Keyboard,
  LayoutGrid,
  ListChecks,
  Palette,
  Search,
  Sliders,
  StickyNote,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { BackgroundSettingsSection } from "@/features/appearance/BackgroundSettingsSection";
import { PersonalizationLibrarySubpage } from "@/features/appearance/PersonalizationLibrarySubpage";
import { KeyboardShortcutsPanel } from "@/features/help/KeyboardShortcutsPanel";
import { LiveWidgetPreview } from "@/features/settings/LiveWidgetPreview";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import {
  SETTINGS_CATEGORIES,
  SETTINGS_NAV_GROUPS,
  searchSettings,
} from "@/features/settings/settingsRegistry";
import { isTauriRuntime } from "@/services/dewdropService";
import { appStore, useAppStore, type SettingsSection } from "@/stores/useAppStore";
import type { GlobalShortcutStatus } from "@/types/preferences";
import type { DesktopWidget } from "@/types/widget";
import { applyVisualPreferences } from "@/utils/theme";

const SECTION_ICONS: Record<SettingsSection, typeof Sliders> = {
  general: Sliders,
  appearance: Palette,
  backgrounds: ImageIcon,
  widgets: LayoutGrid,
  notes: StickyNote,
  tasks: ListChecks,
  focus: Clock,
  time: Clock,
  reminders: Bell,
  shortcuts: Keyboard,
  data: Database,
  about: Info,
};

function getInitialSectionFromUrl(): SettingsSection {
  if (typeof window === "undefined") return "appearance";
  const param = new URLSearchParams(window.location.search).get("section")?.trim();
  const valid = SETTINGS_CATEGORIES.some((c) => c.id === param);
  return valid ? (param as SettingsSection) : "appearance";
}

export function SettingsApp() {
  const initialize = useAppStore((s) => s.initialize);
  const settingsSection = useAppStore((s) => s.settingsSection);
  const setSettingsSection = useAppStore((s) => s.setSettingsSection);
  const settingsHighlightId = useAppStore((s) => s.settingsHighlightId);
  const setSettingsHighlightId = useAppStore((s) => s.setSettingsHighlightId);
  const preferences = useAppStore((s) => s.preferences);
  const activeWidget = useAppStore((s) => s.activeWidget);
  const setActiveWidgetContext = useAppStore((s) => s.setActiveWidgetContext);
  const [widgets, setWidgets] = useState<DesktopWidget[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const [backgroundsTab, setBackgroundsTab] = useState<"backgrounds" | "library">("backgrounds");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const initialSection = getInitialSectionFromUrl();
    setSettingsSection(initialSection);
    void initialize();
    if (isTauriRuntime()) {
      void invoke<DesktopWidget[]>("list_widgets")
        .then((list) => setWidgets(list))
        .catch(() => {});
    }
  }, [initialize, setSettingsSection]);

  useEffect(() => {
    if (preferences.theme !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyVisualPreferences(preferences);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [preferences]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    const unlisteners: (() => void)[] = [];
    const track = (promise: Promise<() => void>) => {
      void promise.then((unlisten) => {
        if (cancelled) unlisten();
        else unlisteners.push(unlisten);
      });
    };

    track(
      listen<{ scope: string }>("dewdrop://data-changed", (event) => {
        if (!cancelled) {
          void appStore.getState().refreshFromExternalEvent(event.payload.scope);
        }
      }),
    );
    track(
      listen("dewdrop://widgets-changed", () => {
        if (!cancelled) {
          void appStore.getState().refreshActiveWidget();
          void invoke<DesktopWidget[]>("list_widgets")
            .then((list) => {
              if (cancelled) return;
              setWidgets(list);
              const currId = appStore.getState().activeWidget?.id;
              if (currId && !list.some((w) => w.id === currId)) {
                const fallback = list.find((w) => w.id === "main") ?? list[0];
                if (fallback) {
                  appStore.getState().setActiveWidgetContext(fallback);
                }
              }
            })
            .catch(() => {});
        }
      }),
    );
    track(
      listen<{ widgetId?: string; section?: string }>("dewdrop://settings-context", (event) => {
        if (cancelled) return;
        const { widgetId, section } = event.payload ?? {};
        if (widgetId) {
          void invoke<DesktopWidget[]>("list_widgets")
            .then((list) => {
              if (cancelled) return;
              setWidgets(list);
              const target = list.find((w) => w.id === widgetId);
              if (target) appStore.getState().setActiveWidgetContext(target);
            })
            .catch(() => {});
        }
        if (section && SETTINGS_CATEGORIES.some((c) => c.id === section)) {
          appStore.getState().setSettingsSection(section as SettingsSection);
        }
      }),
    );
    track(
      listen<GlobalShortcutStatus>("dewdrop://shortcut-status", (event) => {
        if (!cancelled) appStore.setState({ shortcutStatus: event.payload });
      }),
    );
    track(
      listen<GlobalShortcutStatus>("dewdrop://quick-capture-shortcut-status", (event) => {
        if (!cancelled) appStore.setState({ quickCaptureShortcutStatus: event.payload });
      }),
    );
    track(
      listen<GlobalShortcutStatus>("dewdrop://click-through-shortcut-status", (event) => {
        if (!cancelled) appStore.setState({ clickThroughShortcutStatus: event.payload });
      }),
    );

    return () => {
      cancelled = true;
      for (const unlisten of unlisteners) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!settingsHighlightId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(settingsHighlightId);
      if (el) {
        el.scrollIntoView?.({ behavior: "smooth", block: "center" });
        el.setAttribute("data-highlighted", "true");
        window.setTimeout(() => el.removeAttribute("data-highlighted"), 1800);
      }
      setSettingsHighlightId(null);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [settingsHighlightId, settingsSection, setSettingsHighlightId]);

  const searchResults = useMemo(() => searchSettings(searchQuery), [searchQuery]);
  const isSearching = searchQuery.trim().length > 0;

  const activeCategory = SETTINGS_CATEGORIES.find((c) => c.id === settingsSection) ?? {
    id: "appearance" as SettingsSection,
    group: "general" as const,
    label: "Appearance",
    description: "Theme mode, presets, accent colors, opacity, typography, and density",
  };

  const navigateToResult = (section: SettingsSection, anchorId: string) => {
    if (section === "backgrounds") {
      if (anchorId === "setting-personalization-library") {
        setBackgroundsTab("library");
      } else {
        setBackgroundsTab("backgrounds");
      }
    }
    setSettingsSection(section);
    setSettingsHighlightId(anchorId);
    setSearchQuery("");
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setSearchQuery("");
      return;
    }
    if (!isSearching || searchResults.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveResultIndex((prev) => (prev + 1) % searchResults.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveResultIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = searchResults[activeResultIndex];
      if (target) {
        navigateToResult(target.section, target.anchorId);
      }
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[rgb(var(--surface-canvas-rgb))] text-[var(--text-primary)]">
      {/* Sidebar */}
      <aside
        aria-label="Settings navigation"
        className="flex w-[188px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-elevated)]/70 min-[820px]:w-[224px]"
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-3">
          <BrandMark size={18} />
          <div className="min-w-0">
            <h1 className="truncate text-[13px] font-semibold">Dewdrop Settings</h1>
            <p className="truncate text-[10.5px] text-[var(--text-muted)]">
              {activeWidget ? `Widget: ${activeWidget.name}` : "Global preferences"}
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="relative p-2.5">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              role="searchbox"
              aria-label="Search settings"
              placeholder="Search settings (Ctrl+K)"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveResultIndex(0);
              }}
              onKeyDown={handleSearchKeyDown}
              className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[rgb(var(--surface-canvas-rgb))] py-1.5 pr-7 pl-8 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {isSearching && (
              <button
                type="button"
                aria-label="Clear settings search"
                onClick={() => setSearchQuery("")}
                className="dewdrop-focus absolute right-1.5 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Search Results or Grouped Navigation */}
        <nav className="dewdrop-scroll flex-1 overflow-y-auto px-2 pb-3">
          {isSearching ? (
            <div role="listbox" aria-label="Settings search results" className="space-y-1">
              {searchResults.length === 0 ? (
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[rgb(var(--surface-canvas-rgb))] p-3 text-center text-[11.5px] text-[var(--text-muted)]">
                  No settings match &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              ) : (
                searchResults.map((item, index) => {
                  const active = index === activeResultIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => navigateToResult(item.section, item.anchorId)}
                      className={`dewdrop-focus flex w-full flex-col rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left transition-colors ${
                        active
                          ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                          : "hover:bg-[var(--surface-hover)]"
                      }`}
                    >
                      <span className="text-[12px] font-medium">{item.title}</span>
                      <span className="line-clamp-1 text-[10.5px] text-[var(--text-muted)]">
                        {item.description}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {SETTINGS_NAV_GROUPS.map((group) => {
                const items = SETTINGS_CATEGORIES.filter((c) => c.group === group.id);
                return (
                  <div key={group.id}>
                    <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {group.label}
                    </div>
                    <div className="space-y-0.5">
                      {items.map((item) => {
                        const Icon = SECTION_ICONS[item.id];
                        const active = settingsSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-current={active ? "page" : undefined}
                            onClick={() => setSettingsSection(item.id)}
                            className={`dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors ${
                              active
                                ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                                : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/40 px-6 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold">{activeCategory.label}</h2>
            <p className="text-[12px] text-[var(--text-muted)]">{activeCategory.description}</p>
          </div>
          {widgets.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--text-muted)]">Context:</span>
              <select
                aria-label="Originating widget context"
                value={activeWidget?.id ?? "main"}
                onChange={(e) => {
                  const chosen = widgets.find((w) => w.id === e.target.value);
                  if (chosen) setActiveWidgetContext(chosen);
                }}
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[rgb(var(--surface-canvas-rgb))] px-2 py-1 text-[11.5px]"
              >
                {widgets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>

        <div ref={contentScrollRef} className="dewdrop-scroll flex-1 overflow-y-auto px-6 py-4">
          {settingsSection === "appearance" ? (
            <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5 min-[760px]:grid-cols-[1fr_250px]">
              <div className="min-w-0">
                <SettingsPanel embedded />
              </div>
              <div>
                <LiveWidgetPreview />
              </div>
            </div>
          ) : settingsSection === "backgrounds" ? (
            <div className="mx-auto max-w-3xl space-y-4">
              <div
                role="tablist"
                aria-label="Backgrounds and theme library"
                className="flex gap-1.5 border-b border-[var(--border-subtle)] pb-2"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={backgroundsTab === "backgrounds"}
                  onClick={() => setBackgroundsTab("backgrounds")}
                  className={`dewdrop-focus rounded-full px-3 py-1 text-[12px] font-medium ${
                    backgroundsTab === "backgrounds"
                      ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                      : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                  }`}
                >
                  Backgrounds &amp; Image Studio
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={backgroundsTab === "library"}
                  onClick={() => setBackgroundsTab("library")}
                  className={`dewdrop-focus rounded-full px-3 py-1 text-[12px] font-medium ${
                    backgroundsTab === "library"
                      ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                      : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                  }`}
                >
                  Personalization Library &amp; .dewtheme
                </button>
              </div>
              {backgroundsTab === "backgrounds" ? (
                <div id="setting-backgrounds-main">
                  <BackgroundSettingsSection onOpenLibrary={() => setBackgroundsTab("library")} />
                </div>
              ) : (
                <div id="setting-personalization-library">
                  <PersonalizationLibrarySubpage
                    onBack={() => setBackgroundsTab("backgrounds")}
                    onOpenBackgroundEditor={() => setBackgroundsTab("backgrounds")}
                  />
                </div>
              )}
            </div>
          ) : settingsSection === "shortcuts" ? (
            <div id="setting-shortcuts-reference" className="mx-auto max-w-3xl space-y-4">
              <KeyboardShortcutsPanel />
            </div>
          ) : (
            <div className="mx-auto max-w-3xl">
              <SettingsPanel embedded />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default SettingsApp;
