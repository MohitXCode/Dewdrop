import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import { appStore } from "@/stores/useAppStore";
import type { NotificationDiagnostics } from "@/services/dewdropService";

describe("SettingsPanel notification diagnostics", () => {
  beforeEach(() => {
    appStore.setState({
      settingsSection: "reminders",
      preferences: {
        ...appStore.getState().preferences,
        remindersEnabled: true,
      },
    });
  });

  it("shows warning and Open Windows Settings when Windows notifications are disabled", async () => {
    const diag: NotificationDiagnostics = {
      status: "disabled",
      permissionState: "granted",
      windowsGlobalEnabled: false,
      windowsAppEnabled: null,
      restrictionReason: "global_disabled",
      canOpenSystemSettings: true,
    };
    const openSettings = vi.fn().mockResolvedValue(undefined);
    const getDiag = vi.fn().mockResolvedValue(diag);

    appStore.setState({
      getNotificationPermissionState: vi.fn().mockResolvedValue("granted"),
      getNotificationDiagnostics: getDiag,
      openSystemNotificationSettings: openSettings,
      sendTestNotification: vi.fn().mockResolvedValue(undefined),
    });

    render(<SettingsPanel />);

    expect(await screen.findByText("Windows notifications are disabled")).toBeInTheDocument();
    expect(
      screen.getByText(/Reminders and Focus alerts may not appear until you enable/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Open Windows Settings/i }));
    await waitFor(() => expect(openSettings).toHaveBeenCalledTimes(1));

    // Returning focus refreshes diagnostics without polling
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(getDiag).toHaveBeenCalledTimes(2));
  });

  it("shows unobtrusive available status and accurate test feedback", async () => {
    const diag: NotificationDiagnostics = {
      status: "available",
      permissionState: "granted",
      windowsGlobalEnabled: true,
      windowsAppEnabled: null,
      restrictionReason: null,
      canOpenSystemSettings: true,
    };
    const sendTest = vi.fn().mockResolvedValue(undefined);

    appStore.setState({
      getNotificationPermissionState: vi.fn().mockResolvedValue("granted"),
      getNotificationDiagnostics: vi.fn().mockResolvedValue(diag),
      openSystemNotificationSettings: vi.fn().mockResolvedValue(undefined),
      sendTestNotification: sendTest,
    });

    render(<SettingsPanel />);

    expect(await screen.findByText("Available")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Send Test Notification/i }));
    await waitFor(() => expect(sendTest).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(
        /Test notification sent to Windows \(delivery depends on Focus Assist\)/i,
      ),
    ).toBeInTheDocument();
  });

  it("handles unknown/unsupported status gracefully", async () => {
    const diag: NotificationDiagnostics = {
      status: "unknown",
      permissionState: "unsupported",
      windowsGlobalEnabled: null,
      windowsAppEnabled: null,
      restrictionReason: null,
      canOpenSystemSettings: false,
    };

    appStore.setState({
      getNotificationPermissionState: vi.fn().mockResolvedValue("unsupported"),
      getNotificationDiagnostics: vi.fn().mockResolvedValue(diag),
    });

    render(<SettingsPanel />);

    expect(await screen.findByText("Status unavailable")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open Windows Settings/i }),
    ).not.toBeInTheDocument();
  });
});
