import type { TaskListModel } from "@/types/list";
import type { AppPreferences } from "@/types/preferences";

export function resolveDestinationListId(
  lists: TaskListModel[],
  prefs: Pick<
    AppPreferences,
    | "quickCaptureDefaultListId"
    | "quickCaptureRememberLastList"
    | "quickCaptureLastListId"
    | "selectedListId"
  >,
): string {
  const candidates = [
    prefs.quickCaptureRememberLastList ? prefs.quickCaptureLastListId : null,
    prefs.quickCaptureDefaultListId,
    prefs.selectedListId,
  ];
  for (const id of candidates) {
    if (id && lists.some((l) => l.id === id)) {
      return id;
    }
  }
  return lists[0]?.id ?? "default";
}
