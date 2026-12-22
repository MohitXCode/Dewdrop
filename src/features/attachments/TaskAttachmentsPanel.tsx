import { useCallback, useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  ExternalLink,
  File as FileIcon,
  Folder,
  FolderOpen,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { isTauriRuntime } from "@/services/dewdropService";
import { useAppStore } from "@/stores/useAppStore";
import type { TaskAttachment } from "@/types/attachment";

export function TaskAttachmentsPanel() {
  const taskId = useAppStore((s) => s.attachmentsTaskId);
  const task = useAppStore((s) => s.tasks.find((t) => t.id === taskId) ?? null);
  const closeAttachments = useAppStore((s) => s.closeAttachments);
  const refreshAttachmentCounts = useAppStore((s) => s.refreshAttachmentCounts);

  const [items, setItems] = useState<TaskAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAddLink, setShowAddLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const load = useCallback(async () => {
    if (!taskId || !isTauriRuntime()) return;
    try {
      const data = await invoke<TaskAttachment[]>("list_attachments", { taskId });
      setItems(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [taskId]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen<{ scope: string }>("dewdrop://data-changed", (event) => {
      if (event.payload.scope.includes("attachments") || event.payload.scope.includes("backup")) {
        void load();
      }
    }).then((fn) => {
      if (!active) fn();
      else unlisten = fn;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [load]);

  const handleAddLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskId || !linkUrl.trim() || !isTauriRuntime()) return;
    try {
      await invoke("create_attachment", {
        input: {
          taskId,
          kind: "url",
          title: linkTitle.trim() || null,
          target: linkUrl.trim(),
        },
      });
      setLinkUrl("");
      setLinkTitle("");
      setShowAddLink(false);
      await load();
      await refreshAttachmentCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickLocal = async (kind: "file" | "folder") => {
    if (!taskId || !isTauriRuntime()) return;
    try {
      const picked = await invoke<string | null>(
        kind === "file" ? "pick_attachment_file" : "pick_attachment_folder",
      );
      if (!picked) return;
      await invoke("create_attachment", {
        input: { taskId, kind, title: null, target: picked },
      });
      await load();
      await refreshAttachmentCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRelink = async (item: TaskAttachment) => {
    if (!isTauriRuntime() || item.kind === "url") return;
    try {
      const picked = await invoke<string | null>(
        item.kind === "file" ? "pick_attachment_file" : "pick_attachment_folder",
      );
      if (!picked) return;
      await invoke("update_attachment", { input: { id: item.id, target: picked } });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const commitRename = async (id: string) => {
    setEditingId(null);
    if (!isTauriRuntime()) return;
    try {
      await invoke("update_attachment", { input: { id, title: editTitle.trim() } });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    if (!taskId || !isTauriRuntime()) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const reordered = [...items];
    const current = reordered[index];
    const swap = reordered[targetIdx];
    if (!current || !swap) return;
    reordered[index] = swap;
    reordered[targetIdx] = current;
    try {
      const saved = await invoke<TaskAttachment[]>("reorder_attachments", {
        input: { taskId, orderedIds: reordered.map((i) => i.id) },
      });
      setItems(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRemove = async (id: string) => {
    if (!isTauriRuntime()) return;
    try {
      await invoke("delete_attachment", { id });
      await load();
      await refreshAttachmentCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopy = async (item: TaskAttachment) => {
    try {
      await navigator.clipboard.writeText(item.target);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  return (
    <section
      aria-label="Task links and attachments"
      className="dewdrop-panel-enter flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3"
    >
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={closeAttachments}
          aria-label="Back to tasks"
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
            {task?.title ?? "Links & Files"}
          </h2>
          <p className="text-[10.5px] text-[var(--text-muted)]">
            {items.length} attachment{items.length === 1 ? "" : "s"} · reference only
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setShowAddLink((v) => !v)}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
        >
          <Link2 className="h-3 w-3" aria-hidden="true" />
          Add link
        </button>
        <button
          type="button"
          onClick={() => void handlePickLocal("file")}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <FileIcon className="h-3 w-3" aria-hidden="true" />
          Attach file
        </button>
        <button
          type="button"
          onClick={() => void handlePickLocal("folder")}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Folder className="h-3 w-3" aria-hidden="true" />
          Attach folder
        </button>
      </div>

      {showAddLink && (
        <form onSubmit={(e) => void handleAddLink(e)} className="dewdrop-surface space-y-1.5 p-2.5">
          <input
            type="url"
            aria-label="Website URL"
            placeholder="https://example.com"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            required
            className="dewdrop-focus w-full rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
          />
          <input
            type="text"
            aria-label="Optional label"
            placeholder="Optional label"
            maxLength={120}
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            className="dewdrop-focus w-full rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
          />
          <div className="flex gap-1.5">
            <button
              type="submit"
              className="dewdrop-focus inline-flex items-center gap-1 rounded bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Save link
            </button>
            <button
              type="button"
              onClick={() => setShowAddLink(false)}
              className="rounded px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-[11px] text-[var(--danger-text)]">
          {error}
        </p>
      )}

      {!isTauriRuntime() ? (
        <p className="dewdrop-surface p-3 text-[11.5px] text-[var(--text-muted)]">
          Links and file attachments are available in the native Dewdrop Windows app.
        </p>
      ) : items.length === 0 ? (
        <div className="dewdrop-surface flex flex-col items-center gap-1.5 p-5 text-center">
          <Paperclip className="h-5 w-5 text-[var(--text-muted)] opacity-60" aria-hidden="true" />
          <p className="text-[12px] font-medium text-[var(--text-primary)]">No attachments yet</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Add web links, files, or folders. Original files are never copied or deleted.
          </p>
        </div>
      ) : (
        <div className="dewdrop-scroll space-y-1.5 overflow-y-auto">
          {items.map((item, idx) => (
            <div key={item.id} className="dewdrop-surface space-y-1 p-2">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0 text-[var(--accent-primary)]">
                  {item.kind === "url" ? (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : item.kind === "folder" ? (
                    <Folder className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <FileIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  {editingId === item.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void commitRename(item.id);
                      }}
                    >
                      <input
                        type="text"
                        autoFocus
                        maxLength={120}
                        aria-label="Rename attachment"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onBlur={() => void commitRename(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="w-full rounded border border-[var(--accent-primary)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[11.5px] outline-none"
                      />
                    </form>
                  ) : (
                    <p className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {item.title}
                    </p>
                  )}
                  <p
                    className="truncate text-[10.5px] text-[var(--text-muted)]"
                    title={item.target}
                  >
                    {item.target}
                  </p>
                  {!item.exists && (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] text-[var(--danger-text)]">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Missing — use Relink
                    </span>
                  )}
                  {item.unsafeToOpen && item.exists && (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                      Opens in Explorer for safety
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-0.5 pt-0.5">
                <button
                  type="button"
                  title={item.unsafeToOpen ? "Reveal in Explorer" : "Open"}
                  aria-label={`Open ${item.title}`}
                  onClick={() =>
                    void invoke("open_attachment", { id: item.id }).catch((err) =>
                      setError(err instanceof Error ? err.message : String(err)),
                    )
                  }
                  className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {item.kind !== "url" && item.exists && (
                  <button
                    type="button"
                    title="Reveal in Explorer"
                    aria-label={`Reveal ${item.title}`}
                    onClick={() =>
                      void invoke("reveal_attachment", { id: item.id }).catch((err) =>
                        setError(err instanceof Error ? err.message : String(err)),
                      )
                    }
                    className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {item.kind !== "url" && !item.exists && (
                  <button
                    type="button"
                    title="Relink missing resource"
                    aria-label={`Relink ${item.title}`}
                    onClick={() => void handleRelink(item)}
                    className="dewdrop-focus rounded p-1 text-[var(--accent-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  title={copiedId === item.id ? "Copied" : "Copy link or path"}
                  aria-label={`Copy ${item.title}`}
                  onClick={() => void handleCopy(item)}
                  className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Rename"
                  aria-label={`Rename ${item.title}`}
                  onClick={() => {
                    setEditTitle(item.title);
                    setEditingId(item.id);
                  }}
                  className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {idx > 0 && (
                  <button
                    type="button"
                    title="Move up"
                    aria-label={`Move ${item.title} up`}
                    onClick={() => void handleMove(idx, -1)}
                    className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                {idx < items.length - 1 && (
                  <button
                    type="button"
                    title="Move down"
                    aria-label={`Move ${item.title} down`}
                    onClick={() => void handleMove(idx, 1)}
                    className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  title="Remove reference (keeps original file)"
                  aria-label={`Remove ${item.title}`}
                  onClick={() => void handleRemove(item.id)}
                  className="dewdrop-focus ml-auto rounded p-1 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
