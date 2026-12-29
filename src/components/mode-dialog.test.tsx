import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import type { AgentMode, AgentModeSelection, LiveModelConfig } from "@/lib/agent";

import { ModeDialog } from "./mode-dialog";

interface ModeDialogHarnessProps {
  initialMode?: AgentMode;
  initialConfig?: LiveModelConfig | null;
  onApply?: (selection: AgentModeSelection) => void;
}

function ModeDialogHarness({
  initialMode = "demo",
  initialConfig = null,
  onApply,
}: ModeDialogHarnessProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AgentMode>(initialMode);
  const [config, setConfig] = useState<LiveModelConfig | null>(initialConfig);

  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open agent settings</Button>
      <output data-testid="applied-mode">{mode}</output>
      <output data-testid="applied-base-url">{config ? config.baseUrl : "none"}</output>
      <output data-testid="applied-model">{config ? config.model : "none"}</output>
      <ModeDialog
        open={open}
        currentMode={mode}
        currentLiveConfig={config}
        onClose={() => setOpen(false)}
        onApply={(selection) => {
          onApply?.(selection);
          setMode(selection.mode);
          setConfig(selection.mode === "live" ? selection.config : null);
          setOpen(false);
        }}
      />
    </div>
  );
}

const VALID_CONFIG: LiveModelConfig = {
  baseUrl: "https://api.example.com/v1",
  model: "demo-model",
  apiKey: "sk-dialog-secret-key",
};

describe("ModeDialog basics and focus management", () => {
  it("renders nothing while closed", () => {
    render(
      <ModeDialog
        open={false}
        currentMode="demo"
        currentLiveConfig={null}
        onClose={() => {}}
        onApply={() => {}}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("sk-dialog-secret-key");
  });

  it("opens focused on the close button, traps Tab, and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<ModeDialogHarness />);

    const trigger = screen.getByRole("button", { name: "Open agent settings" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Agent mode" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(/scripted Demo mode/i);
    expect(screen.getByRole("radio", { name: "Demo mode" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Live model" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Demo mode" })).toHaveAccessibleDescription(
      /scripted responses\. works offline/i,
    );

    const closeIconButton = screen.getByRole("button", { name: "Close agent mode dialog" });
    expect(closeIconButton).toHaveFocus();

    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getByRole("button", { name: "Use Demo mode" })).toHaveFocus();

    for (let index = 0; index < 10; index += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes from Cancel and from the icon button, restoring focus", async () => {
    const user = userEvent.setup();
    render(<ModeDialogHarness />);

    const trigger = screen.getByRole("button", { name: "Open agent settings" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Close agent mode dialog" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("applies Demo mode from the form", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ModeDialogHarness onApply={onApply} />);

    await user.click(screen.getByRole("button", { name: "Open agent settings" }));
    await user.click(screen.getByRole("button", { name: "Use Demo mode" }));

    expect(onApply).toHaveBeenCalledWith({ mode: "demo" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("applied-mode")).toHaveTextContent("demo");
  });
});

describe("ModeDialog live configuration", () => {
  async function openLiveForm(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: "Open agent settings" }));
    await user.click(screen.getByRole("radio", { name: /Live model/i }));
  }

  it("shows live fields, password masking with a show/hide toggle, and required warnings", async () => {
    const user = userEvent.setup();
    render(<ModeDialogHarness />);
    await openLiveForm(user);

    const baseUrl = screen.getByLabelText("Base URL");
    const model = screen.getByLabelText("Model");
    const apiKey = screen.getByLabelText("API key");
    expect(baseUrl).toHaveAttribute("autocomplete", "off");
    expect(model).toHaveAttribute("autocomplete", "off");
    expect(apiKey).toHaveAttribute("type", "password");
    expect(apiKey).toHaveAttribute("autocomplete", "off");
    expect(apiKey).toHaveAccessibleDescription(/memory only/i);

    const dialog = screen.getByRole("dialog", { name: "Agent mode" });
    expect(dialog).toHaveTextContent(/stays in this tab’s memory only|stays in this tab's memory only/i);
    expect(dialog).toHaveTextContent(/sent directly to the endpoint you enter/i);
    expect(dialog).toHaveTextContent(/never stored by this app/i);
    expect(dialog).toHaveTextContent(/reloading returns to demo mode/i);
    expect(dialog).toHaveTextContent(/browser CORS/i);
    expect(dialog).toHaveTextContent(/SSE streaming/i);
    expect(dialog).toHaveTextContent(/function tool calling with a named tool_choice/i);
    expect(screen.getByRole("button", { name: "Connect live model" })).toBeInTheDocument();

    await user.type(apiKey, VALID_CONFIG.apiKey);
    const showButton = screen.getByRole("button", { name: "Show API key" });
    expect(showButton).toHaveAttribute("aria-pressed", "false");
    await user.click(showButton);
    expect(screen.getByLabelText("API key")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("API key")).toHaveValue(VALID_CONFIG.apiKey);
    const hideButton = screen.getByRole("button", { name: "Hide API key" });
    expect(hideButton).toHaveAttribute("aria-pressed", "true");
    await user.click(hideButton);
    expect(screen.getByLabelText("API key")).toHaveAttribute("type", "password");

    expect(document.body.textContent ?? "").not.toContain(VALID_CONFIG.apiKey);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain(VALID_CONFIG.apiKey);
  });

  it("validates fields inline, focuses the first invalid field, and clears errors on edit", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ModeDialogHarness onApply={onApply} />);
    await openLiveForm(user);

    await user.click(screen.getByRole("button", { name: "Connect live model" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      /check the highlighted fields before connecting/i,
    );
    const baseUrl = screen.getByLabelText("Base URL");
    const model = screen.getByLabelText("Model");
    const apiKey = screen.getByLabelText("API key");
    expect(baseUrl).toHaveAttribute("aria-invalid", "true");
    expect(baseUrl).toHaveAccessibleDescription(/enter the base url/i);
    expect(model).toHaveAttribute("aria-invalid", "true");
    expect(apiKey).toHaveAttribute("aria-invalid", "true");
    expect(baseUrl).toHaveFocus();
    expect(onApply).not.toHaveBeenCalled();

    await user.type(baseUrl, "http://api.example.com/v1");
    expect(screen.queryByText(/base url for your openai-compatible endpoint/i)).not.toBeInTheDocument();
    await user.type(model, "demo-model");
    await user.type(apiKey, "sk-test");
    await user.click(screen.getByRole("button", { name: "Connect live model" }));
    expect(baseUrl).toHaveAttribute("aria-invalid", "true");
    expect(baseUrl).toHaveAccessibleDescription(/use an https base url/i);
    expect(baseUrl).toHaveFocus();
    expect(onApply).not.toHaveBeenCalled();

    await user.clear(baseUrl);
    await user.type(baseUrl, "https://api.example.com/v1");
    expect(baseUrl).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: "Connect live model" }));
    expect(onApply).toHaveBeenCalledWith({
      mode: "live",
      config: {
        baseUrl: "https://api.example.com/v1",
        model: "demo-model",
        apiKey: "sk-test",
      },
    });
  });

  it("focuses Model and API key when those are the first invalid fields", async () => {
    const user = userEvent.setup();
    render(<ModeDialogHarness />);
    await openLiveForm(user);

    const baseUrl = screen.getByLabelText("Base URL");
    const model = screen.getByLabelText("Model");
    const apiKey = screen.getByLabelText("API key");
    await user.type(baseUrl, "https://api.example.com/v1");
    await user.click(screen.getByRole("button", { name: "Connect live model" }));
    expect(model).toHaveFocus();
    expect(apiKey).toHaveAttribute("aria-invalid", "true");

    await user.type(model, "demo-model");
    await user.click(screen.getByRole("button", { name: "Connect live model" }));
    expect(apiKey).toHaveFocus();
    expect(apiKey).toHaveAccessibleDescription(/enter an api key/i);
  });

  it("submits normalized live config, remembers it in memory, and clears it when switching to Demo", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <ModeDialogHarness
        initialMode="live"
        initialConfig={VALID_CONFIG}
        onApply={onApply}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Open agent settings" }));
    expect(screen.getByRole("radio", { name: /Live model/i })).toBeChecked();
    expect(screen.getByLabelText("Base URL")).toHaveValue(VALID_CONFIG.baseUrl);
    expect(screen.getByLabelText("Model")).toHaveValue(VALID_CONFIG.model);
    expect(screen.getByLabelText("API key")).toHaveValue(VALID_CONFIG.apiKey);
    expect(screen.getByLabelText("API key")).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("radio", { name: /Demo mode/i }));
    expect(screen.queryByLabelText("Base URL")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Live model/i }));
    expect(screen.getByLabelText("Base URL")).toHaveValue("");
    expect(screen.getByLabelText("Model")).toHaveValue("");
    expect(screen.getByLabelText("API key")).toHaveValue("");

    await user.click(screen.getByRole("radio", { name: /Demo mode/i }));
    await user.click(screen.getByRole("button", { name: "Use Demo mode" }));
    expect(onApply).toHaveBeenCalledWith({ mode: "demo" });
    expect(screen.getByTestId("applied-mode")).toHaveTextContent("demo");
    expect(screen.getByTestId("applied-base-url")).toHaveTextContent("none");
    expect(screen.getByTestId("applied-model")).toHaveTextContent("none");

    // Reopening after switching to Demo starts clean, with no retained key.
    await user.click(screen.getByRole("button", { name: "Open agent settings" }));
    expect(screen.getByRole("radio", { name: /Demo mode/i })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Live model/i }));
    expect(screen.getByLabelText("Base URL")).toHaveValue("");
    expect(screen.getByLabelText("Model")).toHaveValue("");
    expect(screen.getByLabelText("API key")).toHaveValue("");
  });

  it("applies trimmed live config with trailing slashes removed and no key persisted", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ModeDialogHarness onApply={onApply} />);
    await openLiveForm(user);

    await user.type(screen.getByLabelText("Base URL"), "  https://api.example.com/v1///  ");
    await user.type(screen.getByLabelText("Model"), "  demo-model  ");
    await user.type(screen.getByLabelText("API key"), "  sk-dialog-secret-key  ");
    await user.click(screen.getByRole("button", { name: "Connect live model" }));

    expect(onApply).toHaveBeenCalledWith({
      mode: "live",
      config: VALID_CONFIG,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("applied-base-url")).toHaveTextContent(VALID_CONFIG.baseUrl);
    expect(screen.getByTestId("applied-model")).toHaveTextContent(VALID_CONFIG.model);
    expect(document.body.textContent ?? "").not.toContain(VALID_CONFIG.apiKey);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain(VALID_CONFIG.apiKey);
    expect(window.location.href).not.toContain(VALID_CONFIG.apiKey);

    const dialogTrigger = screen.getByRole("button", { name: "Open agent settings" });
    await user.click(dialogTrigger);
    await user.click(screen.getByRole("radio", { name: /Live model/i }));
    expect(screen.getByLabelText("Base URL")).toHaveValue(VALID_CONFIG.baseUrl);
    expect(screen.getByLabelText("API key")).toHaveValue(VALID_CONFIG.apiKey);
    expect(within(screen.getByRole("dialog")).getByRole("radio", { name: /Live model/i })).toBeChecked();
  });
});
