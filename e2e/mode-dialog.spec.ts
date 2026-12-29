import { expect, test } from "@playwright/test";

import { openApp } from "./helpers";

test.describe("mode dialog and live configuration", () => {
  test("traps focus, restores focus, validates live settings, and toggles key visibility", async ({
    page,
  }) => {
    await openApp(page);
    const settingsButton = page.getByRole("button", { name: "Agent mode settings" });
    await settingsButton.click();

    const dialog = page.getByRole("dialog", { name: "Agent mode" });
    await expect(dialog).toBeVisible();
    const closeButton = dialog.getByRole("button", { name: "Close agent mode dialog" });
    await expect(closeButton).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: "Use Demo mode" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(closeButton).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(settingsButton).toBeFocused();

    await settingsButton.click();
    const liveDialog = page.getByRole("dialog", { name: "Agent mode" });
    await liveDialog.getByRole("radio", { name: "Live model" }).click();
    await expect(liveDialog.getByRole("radio", { name: "Live model" })).toBeChecked();
    await expect(liveDialog.getByText(/In-memory key and direct browser request/i)).toBeVisible();

    await liveDialog.getByRole("button", { name: "Connect live model" }).click();
    await expect(liveDialog.getByRole("alert")).toContainText(
      "Check the highlighted fields before connecting.",
    );
    const baseUrlInput = liveDialog.getByLabel("Base URL");
    await expect(baseUrlInput).toHaveAttribute("aria-invalid", "true");
    await expect(baseUrlInput).toBeFocused();
    await expect(
      liveDialog.getByText("Enter the Base URL for your OpenAI-compatible endpoint."),
    ).toBeVisible();

    await baseUrlInput.fill("http://api.example.com/v1");
    await liveDialog.getByLabel("Model", { exact: true }).fill("demo-model");
    await liveDialog.getByLabel("API key", { exact: true }).fill("sk-e2e-secret-123");
    await liveDialog.getByRole("button", { name: "Connect live model" }).click();
    await expect(
      liveDialog.getByText(
        "Use an HTTPS Base URL. HTTP is allowed only for localhost or 127.0.0.1.",
      ),
    ).toBeVisible();
    await expect(baseUrlInput).toBeFocused();

    await baseUrlInput.fill("https://api.example.com/v1/");
    const keyInput = liveDialog.getByLabel("API key", { exact: true });
    await expect(keyInput).toHaveAttribute("type", "password");
    await liveDialog.getByRole("button", { name: "Show API key" }).click();
    await expect(keyInput).toHaveAttribute("type", "text");
    const hideButton = liveDialog.getByRole("button", { name: "Hide API key" });
    await expect(hideButton).toHaveAttribute("aria-pressed", "true");
    await hideButton.click();
    await expect(keyInput).toHaveAttribute("type", "password");
    await liveDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(liveDialog).toHaveCount(0);
    await expect(settingsButton).toBeFocused();
    await expect(page.getByTestId("mode-badge")).toHaveText("Demo mode");
  });

  test("connects in memory only, clears live config on Demo, and resets on reload", async ({
    page,
  }) => {
    const secret = "sk-e2e-secret-456";
    const externalRequests: string[] = [];
    await openApp(page);
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== new URL(page.url()).origin) {
        externalRequests.push(request.url());
      }
    });

    const settingsButton = page.getByRole("button", { name: "Agent mode settings" });
    await settingsButton.click();
    let dialog = page.getByRole("dialog", { name: "Agent mode" });
    await dialog.getByRole("radio", { name: "Live model" }).click();
    await dialog.getByLabel("Base URL").fill("https://api.example.com/v1/");
    await dialog.getByLabel("Model", { exact: true }).fill("demo-model");
    await dialog.getByLabel("API key", { exact: true }).fill(secret);
    await dialog.getByRole("button", { name: "Connect live model" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(settingsButton).toBeFocused();
    await expect(page.getByTestId("mode-badge")).toHaveText("Live model");
    await expect(page.getByText("In-memory key. No backend.", { exact: true })).toBeVisible();
    expect(externalRequests).toEqual([]);

    async function expectSecretNotPersisted() {
      const state = await page.evaluate(() => ({
        localStorage: Object.fromEntries(
          Array.from({ length: window.localStorage.length }, (_, index) => {
            const key = window.localStorage.key(index) ?? "";
            return [key, window.localStorage.getItem(key) ?? ""];
          }),
        ),
        sessionStorage: Object.fromEntries(
          Array.from({ length: window.sessionStorage.length }, (_, index) => {
            const key = window.sessionStorage.key(index) ?? "";
            return [key, window.sessionStorage.getItem(key) ?? ""];
          }),
        ),
        cookies: document.cookie,
        href: window.location.href,
        bodyText: document.body.textContent ?? "",
      }));
      expect(state.localStorage).toEqual({});
      expect(state.sessionStorage).toEqual({});
      expect(state.cookies).toBe("");
      expect(JSON.stringify(state)).not.toContain(secret);
    }

    await expectSecretNotPersisted();

    await settingsButton.click();
    dialog = page.getByRole("dialog", { name: "Agent mode" });
    await expect(dialog.getByRole("radio", { name: "Live model" })).toBeChecked();
    await expect(dialog.getByLabel("Base URL")).toHaveValue("https://api.example.com/v1");
    await expect(dialog.getByLabel("Model", { exact: true })).toHaveValue("demo-model");
    await expect(dialog.getByLabel("API key", { exact: true })).toHaveValue(secret);
    await expect(dialog.getByLabel("API key", { exact: true })).toHaveAttribute("type", "password");

    await dialog.getByRole("radio", { name: "Demo mode" }).click();
    await expect(dialog.getByLabel("Base URL")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Use Demo mode" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("mode-badge")).toHaveText("Demo mode");

    await settingsButton.click();
    dialog = page.getByRole("dialog", { name: "Agent mode" });
    await expect(dialog.getByRole("radio", { name: "Demo mode" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Live model" }).click();
    await expect(dialog.getByLabel("Base URL")).toHaveValue("");
    await expect(dialog.getByLabel("Model", { exact: true })).toHaveValue("");
    await expect(dialog.getByLabel("API key", { exact: true })).toHaveValue("");

    await dialog.getByLabel("Base URL").fill("https://api.example.com/v1");
    await dialog.getByLabel("Model", { exact: true }).fill("demo-model");
    await dialog.getByLabel("API key", { exact: true }).fill(secret);
    await dialog.getByRole("button", { name: "Connect live model" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("mode-badge")).toHaveText("Live model");
    await expectSecretNotPersisted();

    await page.reload();
    await expect(page.getByTestId("mode-badge")).toHaveText("Demo mode");
    await expectSecretNotPersisted();
    await page.getByRole("button", { name: "Agent mode settings" }).click();
    dialog = page.getByRole("dialog", { name: "Agent mode" });
    await expect(dialog.getByRole("radio", { name: "Demo mode" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Live model" }).click();
    await expect(dialog.getByLabel("Base URL")).toHaveValue("");
    await expect(dialog.getByLabel("Model", { exact: true })).toHaveValue("");
    await expect(dialog.getByLabel("API key", { exact: true })).toHaveValue("");
  });
});
