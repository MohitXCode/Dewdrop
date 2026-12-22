export type AutosaveStatus = "saved" | "dirty" | "saving" | "error";

export interface AutosaveController<T> {
  markDirty: (snapshot: T) => void;
  flush: () => Promise<boolean>;
  cancelTimer: () => void;
  isDirty: () => boolean;
  getStatus: () => AutosaveStatus;
  getEditGeneration: () => number;
}

export interface CreateAutosaveOptions<T> {
  debounceMs?: number;
  save: (snapshot: T, generation: number) => Promise<void>;
  onStatus?: (status: AutosaveStatus, error: string | null) => void;
  isComposing?: () => boolean;
}

/**
 * Serialized autosave queue guaranteeing at most one save in flight.
 * Never marks a note "saved" until the latest edit generation is persisted.
 */
export function createNoteAutosaveController<T>(
  options: CreateAutosaveOptions<T>,
): AutosaveController<T> {
  const debounceMs = options.debounceMs ?? 350;
  let editGen = 0;
  let savedGen = 0;
  let latestSnapshot: T | null = null;
  let status: AutosaveStatus = "saved";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<boolean> | null = null;

  const setStatus = (next: AutosaveStatus, err: string | null = null) => {
    status = next;
    options.onStatus?.(next, err);
  };

  const cancelTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const runLoop = async (): Promise<boolean> => {
    while (savedGen < editGen) {
      if (options.isComposing?.()) {
        setStatus("dirty", null);
        return false;
      }
      const targetGen = editGen;
      const snapshot = latestSnapshot;
      if (snapshot === null) {
        savedGen = targetGen;
        break;
      }
      setStatus("saving", null);
      try {
        await options.save(snapshot, targetGen);
        savedGen = targetGen;
        if (savedGen < editGen) {
          // Newer edits arrived while this save was in flight: keep dirty and loop immediately.
          setStatus("dirty", null);
          continue;
        }
        setStatus("saved", null);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setStatus("error", msg);
        return false;
      }
    }
    setStatus("saved", null);
    return true;
  };

  const flush = (): Promise<boolean> => {
    cancelTimer();
    if (inFlight) {
      return inFlight.then((ok) => {
        if (savedGen < editGen && !options.isComposing?.() && ok) {
          return flush();
        }
        return ok && savedGen === editGen;
      });
    }
    if (savedGen >= editGen) {
      return Promise.resolve(true);
    }
    const promise = runLoop().finally(() => {
      inFlight = null;
    });
    inFlight = promise;
    return promise;
  };

  const markDirty = (snapshot: T) => {
    editGen += 1;
    latestSnapshot = snapshot;
    if (!inFlight) {
      setStatus("dirty", null);
    }
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, debounceMs);
  };

  return {
    markDirty,
    flush,
    cancelTimer,
    isDirty: () => savedGen < editGen,
    getStatus: () => status,
    getEditGeneration: () => editGen,
  };
}
