import type { TaskListModel } from "@/types/list";
import type { AppPreferences } from "@/types/preferences";

import { getDefaultInboxListId } from "@/utils/taskCreation";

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
  ];
  for (const id of candidates) {
    if (id && lists.some((l) => l.id === id)) {
      return id;
    }
  }
  return getDefaultInboxListId(lists);
}
