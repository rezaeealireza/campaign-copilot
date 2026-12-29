import { expect, test, type Page } from "@playwright/test";

import {
  expectDockClearance,
  expectFocusedControlClearOfDock,
  expectLayoutFits,
  openApp,
  waitForApproval,
  waitForLaunched,
} from "./helpers";

const BREAKPOINTS = [
  { width: 360, height: 640 },
  { width: 768, height: 900 },
  { width: 1024, height: 900 },
  { width: 1440, height: 1000 },
] as const;

async function resize(page: Page, viewport: (typeof BREAKPOINTS)[number]) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  // Wait for the browser to apply the new viewport to CSS dynamic units and layout.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

test.describe("responsive layout", () => {
  test("reflows at 360, 768, 1024, and 1440 without overflow, clipping, or dock overlap", async ({
    page,
  }) => {
    await openApp(page);

    for (const viewport of BREAKPOINTS) {
      await resize(page, viewport);
      await expectLayoutFits(page, `idle at ${viewport.width}px`);
    }

    await resize(page, BREAKPOINTS[0]);
    await page.getByRole("button", { name: "Agent mode settings" }).click();
    const modeDialog = page.getByRole("dialog", { name: "Agent mode" });
    await expect(modeDialog).toBeVisible();
    await expectLayoutFits(page, "mode dialog at 360px");
    await modeDialog.getByRole("radio", { name: "Live model" }).click();
    await expectLayoutFits(page, "live mode dialog at 360px");
    await modeDialog.getByRole("button", { name: "Close agent mode dialog" }).click();
    await expect(modeDialog).toHaveCount(0);

    await resize(page, BREAKPOINTS[3]);
    await page.getByRole("button", { name: /New product launch/ }).click();
    await waitForApproval(page);

    for (const viewport of BREAKPOINTS) {
      await resize(page, viewport);
      await expectLayoutFits(page, `approval at ${viewport.width}px`);
      await expectDockClearance(page, `approval at ${viewport.width}px`);
    }

    await page.getByRole("button", { name: "Edit proposal" }).click();
    await expect(page.getByLabel("Audience name")).toBeFocused();

    for (const viewport of BREAKPOINTS) {
      await resize(page, viewport);
      await expectLayoutFits(page, `editing at ${viewport.width}px`);
      await expectDockClearance(page, `editing at ${viewport.width}px`);
    }

    await resize(page, BREAKPOINTS[0]);
    await page.getByLabel("Call to action").last().focus();
    await expect(page.getByLabel("Call to action").last()).toBeFocused();
    await expectFocusedControlClearOfDock(page, "editing at 360px");

    await page.getByLabel("Audience name").fill("");
    await page.getByLabel("Summary").fill("");
    await page.getByLabel("Locations").fill("");
    await page.getByLabel("Interests").fill("");
    await page.getByLabel("Age min").fill("100");
    await expect(page.getByText(/validation issues? blocking save/i)).toBeVisible();

    for (const viewport of BREAKPOINTS) {
      await resize(page, viewport);
      await expectLayoutFits(page, `invalid editing at ${viewport.width}px`);
      await expectDockClearance(page, `invalid editing at ${viewport.width}px`);
    }

    await page.getByRole("button", { name: "Discard edits" }).click();
    await waitForApproval(page);
    await page.getByTestId("approval-dock").getByRole("button", { name: "Approve campaign" }).click();
    await waitForLaunched(page);

    for (const viewport of BREAKPOINTS) {
      await resize(page, viewport);
      await expectLayoutFits(page, `launched at ${viewport.width}px`);
      await expectDockClearance(page, `launched at ${viewport.width}px`);
    }

    await resize(page, BREAKPOINTS[0]);
    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expectLayoutFits(page, "launched dark at 360px");
    await expectDockClearance(page, "launched dark at 360px");
  });
});
