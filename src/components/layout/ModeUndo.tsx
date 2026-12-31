import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MonitorDown, MousePointerClick, Undo2 } from "lucide-react";

export function ModeUndo() {
  const click = new URLSearchParams(window.location.search).get("kind") === "click";
  const Icon = click ? MousePointerClick : MonitorDown;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (busy) return;
    const timer = window.setTimeout(() => {
      void invoke("finish_mode_undo", { undo: false });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [busy]);
  return (
    <main className="relative flex h-full items-center gap-3 overflow-hidden rounded-2xl bg-[#193b34] px-4 text-white">
      <Icon size={19} className="shrink-0 text-[#ade5ce]" aria-hidden />
      <div role="status" className="flex-1">
        <p className="text-[13px] font-semibold">
          {click ? "Click-through on" : "Desktop Mode on"}
        </p>
        <p className="mt-0.5 text-[11px] text-[#d4ece4]">Tray → Restore all widgets</p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void invoke("finish_mode_undo", { undo: true }).catch(() => setBusy(false));
        }}
        className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#193b34] hover:bg-[#d4ece4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <Undo2 size={14} aria-hidden />
        Undo
      </button>
      <span
        className="mode-undo-progress absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[#ade5ce]"
        aria-hidden
      />
    </main>
  );
}
