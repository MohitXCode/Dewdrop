import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  File as FileIcon,
  FileArchive,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Link2,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { isTauriRuntime } from "@/services/dewdropService";
import { useAppStore } from "@/stores/useAppStore";
import type { TaskAttachment } from "@/types/attachment";

function renderAttachmentIcon(item: TaskAttachment) {
  if (item.kind === "url") return <Globe className="h-3.5 w-3.5" aria-hidden="true" />;
  if (item.kind === "folder") return <Folder className="h-3.5 w-3.5" aria-hidden="true" />;
  const lower = item.target.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|bmp|ico)$/.test(lower)) {
    return <FileImage className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (/\.(pdf|docx?|txt|md|rtf)$/.test(lower)) {
    return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (/\.(xlsx?|csv|ods)$/.test(lower)) {
    return <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (/\.(zip|7z|rar|tar|gz)$/.test(lower)) {
    return <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (/\.(ts|tsx|js|jsx|rs|py|json|toml|ya?ml|html|css|sql)$/.test(lower)) {
    return <FileCode className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  return <FileIcon className="h-3.5 w-3.5" aria-hidden="true" />;
}

function formatAttachmentError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  if (
    err &&
    typeof err === "object" &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return "An unexpected error occurred.";
}

export function TaskAttachmentsPanel() {
  const taskId = useAppStore((s) => s.attachmentsTaskId);
  const task = useAppStore((s) => s.tasks.find((t) => t.id === taskId) ?? null);
  const closeAttachments = useAppStore((s) => s.closeAttachments);
  const refreshAttachmentCounts = useAppStore((s) => s.refreshAttachmentCounts);

  const [items, setItems] = useState<TaskAttachment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAddLink, setShowAddLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(
    async (showSpinner = false) => {
      if (!taskId || !isTauriRuntime()) return;
      if (showSpinner) setIsLoading(true);
      try {
        const data = await invoke<TaskAttachment[]>("list_attachments", { taskId });
        setItems(data);
        setError(null);
      } catch (err) {
        setError(formatAttachmentError(err));
      } finally {
        if (showSpinner) setIsLoading(false);
      }
    },
    [taskId],
  );

  useEffect(() => {
    if (taskId && !task) {
      closeAttachments();
    }
  }, [taskId, task, closeAttachments]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(true), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen<{ scope: string }>("dewdrop://data-changed", (event) => {
      if (event.payload.scope.includes("attachments") || event.payload.scope.includes("backup")) {
        void load(false);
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (openMenuId !== null) {
        event.preventDefault();
        setOpenMenuId(null);
      } else if (editingId !== null) {
        event.preventDefault();
        setEditingId(null);
      } else if (showAddLink) {
        event.preventDefault();
        setShowAddLink(false);
      } else {
        event.preventDefault();
        closeAttachments();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openMenuId, editingId, showAddLink, closeAttachments]);

  useEffect(() => {
    if (openMenuId === null) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [openMenuId]);

  const handleAddLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskId || !linkUrl.trim() || !isTauriRuntime() || isBusy) return;
    setIsBusy(true);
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
      setError(null);
      await load(false);
      await refreshAttachmentCounts();
    } catch (err) {
      setError(formatAttachmentError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handlePickLocal = async (kind: "file" | "folder") => {
    if (!taskId || !isTauriRuntime() || isBusy) return;
    setIsBusy(true);
    try {
      const picked = await invoke<string | null>(
        kind === "file" ? "pick_attachment_file" : "pick_attachment_folder",
      );
      if (!picked) return;
      await invoke("create_attachment", {
        input: { taskId, kind, title: null, target: picked },
      });
      setError(null);
      await load(false);
      await refreshAttachmentCounts();
    } catch (err) {
      setError(formatAttachmentError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleRelink = async (item: TaskAttachment) => {
    if (!isTauriRuntime() || item.kind === "url" || isBusy) return;
    setOpenMenuId(null);
    setIsBusy(true);
    try {
      const picked = await invoke<string | null>(
        item.kind === "file" ? "pick_attachment_file" : "pick_attachment_folder",
      );
      if (!picked) return;
      await invoke("update_attachment", { input: { id: item.id, target: picked } });
      setError(null);
      await load(false);
    } catch (err) {
      setError(formatAttachmentError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const commitRename = async (id: string) => {
    setEditingId(null);
    if (!isTauriRuntime()) return;
    try {
      await invoke("update_attachment", { input: { id, title: editTitle.trim() } });
      setError(null);
      await load(false);
    } catch (err) {
      setError(formatAttachmentError(err));
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    if (!taskId || !isTauriRuntime() || isBusy) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    setOpenMenuId(null);
    const reordered = [...items];
    const current = reordered[index];
    const swap = reordered[targetIdx];
    if (!current || !swap) return;
    reordered[index] = swap;
    reordered[targetIdx] = current;
    setIsBusy(true);
    try {
      const saved = await invoke<TaskAttachment[]>("reorder_attachments", {
        input: { taskId, orderedIds: reordered.map((i) => i.id) },
      });
      setItems(saved);
      setError(null);
    } catch (err) {
      setError(formatAttachmentError(err));
      await load(false);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (!isTauriRuntime() || isBusy) return;
    setOpenMenuId(null);
    setIsBusy(true);
    try {
      await invoke("delete_attachment", { id });
      setError(null);
      await load(false);
      await refreshAttachmentCounts();
    } catch (err) {
      setError(formatAttachmentError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopy = async (item: TaskAttachment) => {
    try {
      await navigator.clipboard.writeText(item.target);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1600);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  const handleOpen = (item: TaskAttachment) => {
    void invoke("open_attachment", { id: item.id }).catch((err) =>
      setError(formatAttachmentError(err)),
    );
  };

  const handleReveal = (item: TaskAttachment) => {
    setOpenMenuId(null);
    void invoke("reveal_attachment", { id: item.id }).catch((err) =>
      setError(formatAttachmentError(err)),
    );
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
          className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
              {task?.title ?? "Links & Files"}
            </h2>
            <span
              aria-label={`${items.length} attachment${items.length === 1 ? "" : "s"}`}
              className="inline-flex shrink-0 items-center rounded-full bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[var(--text-secondary)]"
            >
              {items.length}
            </span>
          </div>
          <p className="text-[10.5px] text-[var(--text-muted)]">
            Reference only · originals are never moved
          </p>
        </div>
        {isBusy && (
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-primary)]"
            aria-label="Working"
          />
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setShowAddLink((v) => !v);
            setError(null);
          }}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Link2 className="h-3 w-3" aria-hidden="true" />
          Add link
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handlePickLocal("file")}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <FileIcon className="h-3 w-3" aria-hidden="true" />
          Attach file
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handlePickLocal("folder")}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <Folder className="h-3 w-3" aria-hidden="true" />
          Attach folder
        </button>
      </div>

      {showAddLink && (
        <form onSubmit={(e) => void handleAddLink(e)} className="dewdrop-surface space-y-1.5 p-2.5">
          <input
            type="text"
            inputMode="url"
            autoFocus
            aria-label="Website URL"
            placeholder="https://example.com"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            required
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
          />
          <input
            type="text"
            aria-label="Optional label"
            placeholder="Optional label"
            maxLength={120}
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              disabled={isBusy}
              className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Save link
            </button>
            <button
              type="button"
              onClick={() => setShowAddLink(false)}
              className="dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2 py-1.5 text-[11px] text-[var(--danger-text)]"
        >
          <span className="min-w-0 flex-1 break-words leading-snug">{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="dewdrop-focus shrink-0 rounded p-0.5 hover:bg-black/10"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {!isTauriRuntime() ? (
        <p className="dewdrop-surface p-3 text-[11.5px] text-[var(--text-muted)]">
          Links and file attachments are available in the native Dewdrop Windows app.
        </p>
      ) : isLoading ? (
        <div className="dewdrop-surface flex items-center justify-center gap-2 p-5 text-[11.5px] text-[var(--text-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Loading attachments…
        </div>
      ) : items.length === 0 ? (
        <div className="dewdrop-surface flex flex-col items-center gap-1.5 px-4 py-6 text-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-hover)] text-[var(--text-muted)]">
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-[12px] font-medium text-[var(--text-primary)]">No attachments yet</p>
          <p className="max-w-[230px] text-[11px] leading-relaxed text-[var(--text-muted)]">
            Attach web links, local files, or folders. Original files are never copied, moved, or
            deleted.
          </p>
        </div>
      ) : (
        <div className="dewdrop-scroll space-y-1.5 overflow-y-auto pr-0.5">
          {items.map((item, idx) => {
            const isCopied = copiedId === item.id;
            const isMenuOpen = openMenuId === item.id;
            return (
              <div
                key={item.id}
                className={`dewdrop-surface relative flex items-start gap-2 p-2 transition-colors hover:bg-[var(--surface-hover)]/40 ${
                  !item.exists ? "ring-1 ring-[var(--danger-text)]/35" : ""
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] ${
                    !item.exists
                      ? "bg-[var(--danger-soft)] text-[var(--danger-text)]"
                      : "bg-[var(--surface-hover)] text-[var(--accent-primary)]"
                  }`}
                >
                  {renderAttachmentIcon(item)}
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
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setEditingId(null);
                          }
                        }}
                        className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--accent-primary)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[11.5px] text-[var(--text-primary)]"
                      />
                    </form>
                  ) : (
                    <p
                      onDoubleClick={() => {
                        setEditTitle(item.title);
                        setEditingId(item.id);
                      }}
                      title={item.title}
                      className="truncate text-[12px] font-medium leading-tight text-[var(--text-primary)]"
                    >
                      {item.title}
                    </p>
                  )}

                  <p
                    className="mt-0.5 truncate text-[10.5px] leading-tight text-[var(--text-muted)]"
                    title={item.target}
                  >
                    {item.target}
                  </p>

                  {!item.exists && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger-text)]">
                      <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                      Missing — Relink
                    </span>
                  )}

                  {item.unsafeToOpen && item.exists && (
                    <span className="mt-1 inline-flex items-center rounded bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                      Reveals in Explorer for safety
                    </span>
                  )}
                </div>

                <div
                  ref={isMenuOpen ? menuContainerRef : undefined}
                  className="flex shrink-0 items-center gap-0.5"
                >
                  {item.kind !== "url" && !item.exists ? (
                    <button
                      type="button"
                      title="Relink missing resource"
                      aria-label={`Relink ${item.title}`}
                      onClick={() => void handleRelink(item)}
                      className="dewdrop-focus rounded-[var(--radius-sm)] p-1 text-[var(--accent-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      title={item.unsafeToOpen ? "Reveal in Explorer" : "Open"}
                      aria-label={`Open ${item.title}`}
                      onClick={() => handleOpen(item)}
                      className="dewdrop-focus rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    title={isCopied ? "Copied!" : "Copy link or path"}
                    aria-label={isCopied ? `Copied ${item.title}` : `Copy ${item.title}`}
                    onClick={() => void handleCopy(item)}
                    className={`dewdrop-focus rounded-[var(--radius-sm)] p-1 transition-colors hover:bg-[var(--surface-hover)] ${
                      isCopied
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    title="More actions"
                    aria-label={`More actions for ${item.title}`}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    onClick={() => setOpenMenuId(isMenuOpen ? null : item.id)}
                    className="dewdrop-focus rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {isMenuOpen && (
                    <div
                      role="menu"
                      aria-label={`Actions for ${item.title}`}
                      className="dewdrop-panel-enter absolute top-8 right-2 z-30 w-40 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] p-1 text-[11px] text-[var(--text-toast)] shadow-xl backdrop-blur-md"
                    >
                      {item.kind !== "url" && item.exists && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleReveal(item)}
                          className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left hover:bg-white/10"
                        >
                          <FolderOpen className="h-3 w-3 opacity-80" aria-hidden="true" />
                          Reveal in Explorer
                        </button>
                      )}
                      {item.kind !== "url" && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleRelink(item)}
                          className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left hover:bg-white/10"
                        >
                          <RefreshCw className="h-3 w-3 opacity-80" aria-hidden="true" />
                          Relink
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          setEditTitle(item.title);
                          setEditingId(item.id);
                        }}
                        className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left hover:bg-white/10"
                      >
                        <Pencil className="h-3 w-3 opacity-80" aria-hidden="true" />
                        Rename
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleMove(idx, -1)}
                          className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left hover:bg-white/10"
                        >
                          <ArrowUp className="h-3 w-3 opacity-80" aria-hidden="true" />
                          Move up
                        </button>
                      )}
                      {idx < items.length - 1 && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleMove(idx, 1)}
                          className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left hover:bg-white/10"
                        >
                          <ArrowDown className="h-3 w-3 opacity-80" aria-hidden="true" />
                          Move down
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleRemove(item.id)}
                        className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Remove reference
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
