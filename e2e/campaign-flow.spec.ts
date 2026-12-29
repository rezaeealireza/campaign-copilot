import { expect, test } from "@playwright/test";

import {
  launchStep,
  openApp,
  toolList,
  toolStep,
  trackPageErrors,
  waitForApproval,
  waitForLaunched,
} from "./helpers";

test.describe("campaign flow", () => {
  test("happy path streams artifacts, pauses for approval, and launches only after approval", async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);
    await openApp(page);

    const externalRequests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== new URL(page.url()).origin) {
        externalRequests.push(request.url());
      }
    });

    await expect(page.getByTestId("mode-badge")).toHaveText("Demo mode");
    await page.getByRole("button", { name: /New product launch/ }).click();

    const approvalHeading = await waitForApproval(page);
    await expect(approvalHeading).toBeFocused();
    await expect(page.getByRole("button", { name: "Agent mode settings" })).toBeDisabled();
    await expect(page.getByRole("heading", { name: "Agent activity" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "The working campaign" })).toBeVisible();

    const tools = toolList(page);
    await expect(tools.getByRole("listitem")).toHaveCount(5);
    await expect(tools.getByRole("heading")).toHaveText([
      "Analyzing brief",
      "Suggesting audience",
      "Planning budget",
      "Drafting creatives",
      "Launching campaign",
    ]);

    const launch = launchStep(page);
    await expect(launch).toContainText("Pending");
    await expect(launch).toContainText("Waiting for approval");
    await expect(page.getByTestId("approval-dock")).toContainText("Revision 1 — approval required");
    await expect(page.getByText("cmp_demo_001")).toHaveCount(0);

    await expect(page.getByText("Aero Ridge trail running shoe", { exact: true })).toBeVisible();
    await expect(
      page.getByText("German trail runners and weekend hikers", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("table")).toContainText("Paid social");
    await expect(page.getByRole("table")).toContainText("€1,900.00");
    await expect(page.getByText("Total budget", { exact: true }).locator("..")).toContainText(
      "€5,000.00",
    );
    for (const headline of [
      "Grip for wet trails",
      "From city to summit",
      "Ready for autumn trails",
    ]) {
      await expect(page.getByText(headline, { exact: true })).toBeVisible();
    }

    const dock = page.getByTestId("approval-dock");
    await expect(dock).toHaveAttribute("role", "region");
    await expect(dock).toHaveAccessibleName("Campaign decision");
    await expect(dock.getByRole("button", { name: "Approve campaign" })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Edit proposal" })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Reject" })).toBeVisible();

    await dock.getByRole("button", { name: "Approve campaign" }).click();

    const launchedHeading = await waitForLaunched(page);
    await expect(launchedHeading).toBeFocused();
    await expect(dock).toContainText("Simulated launch");
    await expect(dock).toContainText(
      "Simulated launch — no ads were purchased and no ad platform was contacted.",
    );
    await expect(dock).toContainText("cmp_demo_001");
    await expect(page.getByTestId("saved-draft-summary")).toContainText(
      "German trail runners and weekend hikers",
    );
    await expect(launch).toContainText("Done");
    await expect(page.getByRole("button", { name: "Approve campaign" })).toHaveCount(0);
    await expect(dock.getByRole("button", { name: "Reject" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Agent mode settings" })).toBeDisabled();

    expect(externalRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("error example fails once, retries in place, and reaches approval and launch", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: /Demo: error \+ retry/ }).click();

    const failedHeading = page.getByRole("heading", {
      name: /Suggesting audience could not finish/i,
    });
    await expect(failedHeading).toBeVisible();
    const statusPanel = page.getByTestId("run-status-panel");
    await expect(statusPanel).toContainText(
      "The audience insights service timed out. Retry this step to continue.",
    );
    const retryButton = statusPanel.getByRole("button", { name: "Retry step" });
    await expect(retryButton).toBeFocused();
    await expect(page.getByTestId("approval-dock")).toHaveCount(0);
    await expect(toolStep(page, "Suggesting audience")).toContainText("Failed");
    await expect(toolList(page).getByRole("button", { name: "Retry step" })).toHaveCount(1);

    await retryButton.click();
    const approvalHeading = await waitForApproval(page);
    await expect(approvalHeading).toBeFocused();
    await expect(toolStep(page, "Suggesting audience")).toHaveCount(1);
    await expect(toolStep(page, "Suggesting audience")).toContainText("Done");
    await expect(page.getByText("Barro Studio weekend pottery workshops", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Lisbon young professionals and weekend creatives", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Total budget", { exact: true }).locator("..")).toContainText(
      "€1,200.00",
    );

    const dock = page.getByTestId("approval-dock");
    await dock.getByRole("button", { name: "Approve campaign" }).click();
    const launchedHeading = await waitForLaunched(page);
    await expect(launchedHeading).toBeFocused();
    await expect(dock).toContainText("cmp_demo_001");
    await expect(dock).toContainText("Simulated launch");
  });

  test("editing saves a new revision, rejection never launches, and start over restores the goal", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: /New product launch/ }).click();
    await waitForApproval(page);

    await page.getByRole("button", { name: "Edit proposal" }).click();
    const nameInput = page.getByLabel("Audience name");
    await expect(nameInput).toBeFocused();
    await expect(page.getByRole("button", { name: "Approve campaign" })).toHaveCount(0);
    await nameInput.fill("Edited trail crew");
    await page.getByLabel("Locations").fill("Berlin, Hamburg, berlin,  Munich ");

    const saveButton = page.getByRole("button", { name: "Save changes" });
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    const approvalHeading = await waitForApproval(page);
    await expect(approvalHeading).toBeFocused();
    const dock = page.getByTestId("approval-dock");
    await expect(dock).toContainText("Revision 2 — approval required · edited");
    await expect(page.getByText("Edited trail crew", { exact: true })).toBeVisible();
    await expect(page.getByText("Berlin, Hamburg, Munich", { exact: true })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Approve campaign" })).toBeVisible();

    await dock.getByRole("button", { name: "Reject", exact: true }).click();
    const rejectedHeading = page.getByRole("heading", { name: "Campaign rejected." });
    await expect(rejectedHeading).toBeVisible();
    await expect(rejectedHeading).toBeFocused();
    await expect(dock).toContainText(
      "Nothing was launched. No ads were purchased. Saved revision 2 was not launched.",
    );
    await expect(page.getByText("cmp_demo_001")).toHaveCount(0);
    await expect(launchStep(page)).toContainText("Cancelled");
    await expect(launchStep(page)).toContainText("Not launched");
    await expect(page.getByRole("button", { name: "Approve campaign" })).toHaveCount(0);

    await dock.getByRole("button", { name: "Start over" }).click();
    const composer = page.getByLabel("Campaign goal");
    await expect(composer).toHaveValue(
      "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.",
    );
    await expect(composer).toBeFocused();
    await expect(page.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
    await expect(page.getByRole("heading", { name: "Agent activity" })).toHaveCount(0);
  });

  test("stopping cancels unfinished work and start over returns to the prefilled composer", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: /New product launch/ }).click();

    const stopButton = page.getByRole("button", { name: "Stop generation" });
    await expect(stopButton).toBeVisible();
    await expect(page.getByText("Running", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Agent activity" })).toBeFocused();
    await stopButton.click();

    const stoppedHeading = page.getByRole("heading", { name: "Generation stopped." });
    await expect(stoppedHeading).toBeVisible();
    await expect(stoppedHeading).toBeFocused();
    await expect(page.getByTestId("approval-dock")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Stop generation" })).toHaveCount(0);
    await expect(page.getByText("Cancelled").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve campaign" })).toHaveCount(0);

    const statusPanel = page.getByTestId("run-status-panel");
    await statusPanel.getByRole("button", { name: "Start over" }).click();
    const composer = page.getByLabel("Campaign goal");
    await expect(composer).toHaveValue(
      "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.",
    );
    await expect(composer).toBeFocused();
    await expect(page.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Stop generation" })).toHaveCount(0);
  });
});
