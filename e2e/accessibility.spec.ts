import { expect, test } from "@playwright/test";

import { expectNoAxeViolations, openApp, waitForApproval, waitForLaunched } from "./helpers";

test.describe("accessibility", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`axe scans pass on idle, mode dialog, approval, and launched views in ${theme} theme`, async ({
      page,
    }) => {
      await openApp(page, theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      await expectNoAxeViolations(page, `${theme} idle`);

      await page.getByRole("button", { name: "Agent mode settings" }).click();
      const dialog = page.getByRole("dialog", { name: "Agent mode" });
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page, `${theme} demo mode dialog`);
      await dialog.getByRole("radio", { name: "Live model" }).click();
      await expectNoAxeViolations(page, `${theme} live mode dialog`);
      await dialog.getByRole("button", { name: "Connect live model" }).click();
      await expect(dialog.getByRole("alert")).toBeVisible();
      await expectNoAxeViolations(page, `${theme} live mode dialog errors`);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toHaveCount(0);

      await page.getByRole("button", { name: /New product launch/ }).click();
      await waitForApproval(page);
      await expectNoAxeViolations(page, `${theme} approval`);

      await page.getByTestId("approval-dock").getByRole("button", { name: "Approve campaign" }).click();
      await waitForLaunched(page);
      await expectNoAxeViolations(page, `${theme} launched`);
    });
  }

  test("keyboard navigation, streaming focus stability, and approval launch work", async ({
    page,
  }) => {
    await openApp(page);

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toBeFocused();
    const skipBox = await skipLink.boundingBox();
    expect(skipBox?.width ?? 0).toBeGreaterThan(50);

    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();

    await page.getByLabel("Campaign goal").focus();
    await page.keyboard.type("Promote a neighborhood bookshop with a small launch budget.");
    await page.keyboard.press("Control+Enter");

    const activityHeading = page.getByRole("heading", { name: "Agent activity" });
    await expect(activityHeading).toBeFocused();

    const narrative = page.getByTestId("narrative-stream");
    await expect(narrative).toContainText("I'll turn your goal");
    await expect(activityHeading).toBeFocused();
    await expect(narrative).toContainText("First, I'll read the brief");
    await expect(activityHeading).toBeFocused();

    const approvalHeading = await waitForApproval(page);
    await expect(approvalHeading).toBeFocused();
    await expect(page.getByTestId("run-status-announcer")).toHaveText("Approval required.");

    await page.keyboard.press("Tab");
    const approveButton = page.getByRole("button", { name: "Approve campaign" });
    await expect(approveButton).toBeFocused();
    await page.keyboard.press("Enter");

    const launchedHeading = await waitForLaunched(page);
    await expect(launchedHeading).toBeFocused();
    await expect(page.getByRole("button", { name: "Approve campaign" })).toHaveCount(0);
  });
});
