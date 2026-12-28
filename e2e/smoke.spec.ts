import { expect, test } from "@playwright/test";

test.describe("static shell", () => {
  test("renders the editorial shell at the configured base path without console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto("./");

    await expect(page).toHaveTitle(/Campaign Copilot/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /from a plain goal to a launch-ready campaign/i,
      }),
    ).toBeVisible();
    await expect(page.getByText("Demo mode", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: /five steps/i }),
    ).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(5);
    expect(errors).toEqual([]);
  });

  test("toggles and persists the color theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("./");

    const toggle = page.getByRole("button", { name: "Dark theme" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => window.localStorage.getItem("cc-theme"))).toBe("dark");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  });
});
