import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import { appStore } from "@/stores/useAppStore";

describe("SettingsPanel Data tab error visibility", () => {
  beforeEach(() => {
    appStore.setState({
      settingsSection: "data",
      error: null,
    });
  });

  it("displays store errors visibly in the Data tab and clears them on new actions", async () => {
    const pickAndPreviewBackup = vi.fn().mockImplementation(async () => {
      appStore.setState({ error: "Backup file is not valid Dewdrop JSON." });
      return null;
    });
    const exportBackupJson = vi.fn().mockResolvedValue("C:\\temp\\backup.json");

    appStore.setState({
      pickAndPreviewBackup,
      exportBackupJson,
    });

    render(<SettingsPanel />);

    fireEvent.click(screen.getByRole("button", { name: /Import Backup/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Backup file is not valid Dewdrop JSON.",
    );

    fireEvent.click(screen.getByRole("button", { name: /Export JSON/i }));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
