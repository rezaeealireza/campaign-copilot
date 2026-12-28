import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { getCanonicalDraft } from "@/lib/agent";

import { AudienceCard } from "./audience-card";

describe("AudienceCard", () => {
  it("shows a pending placeholder before the audience artifact exists", () => {
    render(
      <AudienceCard audience={undefined} editing={false} issues={[]} onUpdate={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: /02\s*Audience/ })).toBeInTheDocument();
    expect(screen.getByText(/waiting for audience research/i)).toBeInTheDocument();
  });

  it("renders review values as readable text, including literal markup", () => {
    const draft = getCanonicalDraft("shoe-launch");
    draft.audience.name = "Runners <img src=x onerror=alert(1)>";
    const { container } = render(
      <AudienceCard
        audience={draft.audience}
        editing={false}
        issues={[]}
        onUpdate={vi.fn()}
      />,
    );

    expect(screen.getByText("Runners <img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("22–45 years")).toBeInTheDocument();
    expect(screen.getByText("180,000–480,000 people")).toBeInTheDocument();
    expect(screen.getByText("Germany")).toBeInTheDocument();
    expect(screen.getByText("Committed trail runners")).toBeInTheDocument();
    expect(screen.getByText("45.0%")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("edits fields, normalizes comma lists, and reports changes", async () => {
    const user = userEvent.setup();
    const draft = getCanonicalDraft("shoe-launch");
    const onUpdate = vi.fn();
    render(
      <AudienceCard
        audience={draft.audience}
        editing
        issues={[]}
        onUpdate={onUpdate}
      />,
    );

    const name = screen.getByLabelText("Audience name");
    await user.type(name, "!");
    expect(onUpdate).toHaveBeenLastCalledWith({ name: `${draft.audience.name}!` });

    const locations = screen.getByLabelText("Locations");
    await user.clear(locations);
    await user.type(locations, "Berlin, Hamburg, berlin,  Munich ");
    expect(onUpdate).toHaveBeenLastCalledWith({
      locations: ["Berlin", "Hamburg", "Munich"],
    });
    expect(locations).toHaveValue("Berlin, Hamburg, berlin,  Munich ");

    const interests = screen.getByLabelText("Interests");
    await user.clear(interests);
    await user.type(interests, "running, Hiking, RUNNING");
    expect(onUpdate).toHaveBeenLastCalledWith({ interests: ["running", "Hiking"] });

    const ageMin = screen.getByLabelText("Age min");
    await user.clear(ageMin);
    expect(onUpdate).toHaveBeenLastCalledWith({ ageMin: 0 });
    await user.type(ageMin, "12");
    expect(onUpdate).toHaveBeenLastCalledWith({ ageMin: 12 });
  });

  it("shows inline validation errors with aria-invalid and keeps segments visible", () => {
    const draft = getCanonicalDraft("shoe-launch");
    render(
      <AudienceCard
        audience={draft.audience}
        editing
        issues={[
          { path: "audience.name", message: "Name is too short." },
          { path: "audience.ageMax", message: "Age max must be at least age min." },
          { path: "audience.locations.0", message: "Each location must be 2–40 characters." },
          { path: "audience.segments", message: "Shares must sum to 100." },
        ]}
        onUpdate={vi.fn()}
      />,
    );

    const name = screen.getByLabelText("Audience name");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(/Name is too short/);
    expect(screen.getByText("Name is too short.")).toBeInTheDocument();
    expect(screen.getByLabelText("Age max")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Age max must be at least age min.")).toBeInTheDocument();
    expect(screen.getByLabelText("Locations")).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("Each location must be 2–40 characters."),
    ).toBeInTheDocument();
    expect(screen.getByText("Shares must sum to 100.")).toBeInTheDocument();
    expect(screen.getByText("Committed trail runners")).toBeInTheDocument();
  });

  it("remounts local raw inputs when resetKey changes", async () => {
    const user = userEvent.setup();
    const draft = getCanonicalDraft("pottery-workshop-error");
    const { rerender } = render(
      <AudienceCard
        audience={draft.audience}
        editing
        issues={[]}
        onUpdate={vi.fn()}
        resetKey={0}
      />,
    );

    const locations = screen.getByLabelText("Locations");
    await user.clear(locations);
    await user.type(locations, "Lisbon, Porto");
    expect(locations).toHaveValue("Lisbon, Porto");

    rerender(
      <AudienceCard
        audience={getCanonicalDraft("pottery-workshop-error").audience}
        editing
        issues={[]}
        onUpdate={vi.fn()}
        resetKey={1}
      />,
    );
    expect(screen.getByLabelText("Locations")).toHaveValue("Lisbon, Cascais, Sintra");
  });
});
