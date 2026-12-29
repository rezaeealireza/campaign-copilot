import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

export const APPROVAL_HEADING = /Approve, edit, or reject this campaign/i;
export const LAUNCHED_HEADING = /Campaign launched — simulated/i;

export async function openApp(page: Page, colorScheme: "light" | "dark" = "light") {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.goto("./");
  await expect(page.getByTestId("mode-badge")).toBeVisible();
}

export async function waitForApproval(page: Page): Promise<Locator> {
  const heading = page.getByRole("heading", { name: APPROVAL_HEADING });
  await expect(heading).toBeVisible();
  return heading;
}

export async function waitForLaunched(page: Page): Promise<Locator> {
  const heading = page.getByRole("heading", { name: LAUNCHED_HEADING });
  await expect(heading).toBeVisible();
  return heading;
}

export function toolList(page: Page): Locator {
  return page.getByRole("list", { name: "Tool steps" });
}

export function toolStep(page: Page, title: string): Locator {
  return toolList(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

export function launchStep(page: Page): Locator {
  return toolStep(page, "Launching campaign");
}

export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  return errors;
}

export async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations
    .map(
      (violation) =>
        `[${violation.impact ?? "unknown"}] ${violation.id}: ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}`,
    )
    .join("\n");
  expect(results.violations, `${label} axe violations:\n${summary}`).toEqual([]);
}

export async function expectLayoutFits(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const width = window.innerWidth;
    const offenders: string[] = [];

    for (const element of document.querySelectorAll("body *")) {
      if (element.closest(".sr-only")) {
        continue;
      }
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) {
        continue;
      }
      if (rect.left < -0.5 || rect.right > width + 0.5) {
        const className =
          typeof element.className === "string" && element.className.trim().length > 0
            ? `.${element.className.trim().split(/\s+/).slice(0, 3).join(".")}`
            : "";
        offenders.push(
          `${element.tagName.toLowerCase()}${className} [${rect.left.toFixed(1)}, ${rect.right.toFixed(1)}]`,
        );
      }
    }

    return {
      width,
      documentScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      offenders: offenders.slice(0, 10),
    };
  });

  expect(result.documentScrollWidth, `${label}: horizontal page scroll`).toBeLessThanOrEqual(
    result.width,
  );
  expect(result.bodyScrollWidth, `${label}: body horizontal overflow`).toBeLessThanOrEqual(
    result.width,
  );
  expect(result.offenders, `${label}: elements extending past the viewport`).toEqual([]);
}

export async function expectDockClearance(page: Page, label: string): Promise<void> {
  const dock = page.getByTestId("approval-dock");
  await expect(dock).toBeVisible();
  const metrics = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const dockElement = document.querySelector<HTMLElement>('[data-testid="approval-dock"]');
    const footer = document.querySelector<HTMLElement>("footer");
    if (!dockElement || !footer) {
      throw new Error("Approval dock or footer is missing");
    }
    const dockRect = dockElement.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();
    return {
      dockTop: dockRect.top,
      dockBottom: dockRect.bottom,
      footerBottom: footerRect.bottom,
      viewportHeight: window.innerHeight,
    };
  });

  expect(metrics.dockTop, `${label}: dock clipped at the top`).toBeGreaterThanOrEqual(0);
  expect(metrics.dockBottom, `${label}: dock extends past the viewport`).toBeLessThanOrEqual(
    metrics.viewportHeight + 1,
  );
  expect(metrics.footerBottom, `${label}: footer obscured by the approval dock`).toBeLessThanOrEqual(
    metrics.dockTop + 1,
  );
}

export async function expectFocusedControlClearOfDock(
  page: Page,
  label: string,
): Promise<void> {
  const metrics = await page.evaluate(() => {
    const focused = document.activeElement;
    const dock = document.querySelector<HTMLElement>('[data-testid="approval-dock"]');
    if (!(focused instanceof HTMLElement) || !dock) {
      throw new Error("Focused control or approval dock is missing");
    }
    const controlRect = focused.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    return {
      tag: focused.tagName.toLowerCase(),
      top: controlRect.top,
      bottom: controlRect.bottom,
      dockTop: dockRect.top,
    };
  });

  expect(metrics.top, `${label}: focused control above viewport`).toBeGreaterThanOrEqual(0);
  expect(metrics.bottom, `${label}: focused control obscured by dock`).toBeLessThanOrEqual(
    metrics.dockTop + 1,
  );
}
