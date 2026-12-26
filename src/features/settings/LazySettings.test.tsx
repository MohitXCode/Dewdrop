import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "@/App";
import { appStore } from "@/stores/useAppStore";

describe("Optimization A lazy-loaded panels", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defers SettingsPanel on widget startup and loads it on demand", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByPlaceholderText("Add a task...")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Settings" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(await screen.findByRole("button", { name: "Open Full Settings" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    await waitFor(() => {
      expect(appStore.getState().isSettingsOpen).toBe(true);
    });
  });
});
