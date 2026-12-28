import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { getCanonicalDraft, type AdVariant, type CreativeSet } from "@/lib/agent";

import { CreativeCard } from "./creative-card";

function ControlledCreativeCard({
  initial,
  onUpdate,
}: {
  initial: CreativeSet;
  onUpdate: (
    variantId: string,
    changes: Partial<Pick<AdVariant, "headline" | "primaryText" | "cta">>,
  ) => void;
}) {
  const [creatives, setCreatives] = useState(initial);
  return (
    <CreativeCard
      creatives={creatives}
      editing
      issues={[]}
      onUpdate={(variantId, changes) => {
        onUpdate(variantId, changes);
        setCreatives((previous) => ({
          variants: previous.variants.map((variant) =>
            variant.id === variantId ? { ...variant, ...changes } : variant,
          ),
        }));
      }}
    />
  );
}

describe("CreativeCard", () => {
  it("shows a pending placeholder before creatives exist", () => {
    render(
      <CreativeCard creatives={undefined} editing={false} issues={[]} onUpdate={vi.fn()} />,
    );
    expect(screen.getByText(/waiting for creative drafting/i)).toBeInTheDocument();
  });

  it("renders three distinct variants with angle, copy, and CTA as text", () => {
    const draft = getCanonicalDraft("shoe-launch");
    draft.creatives.variants[0]!.headline = "Run <script>alert(1)</script>";
    const { container } = render(
      <CreativeCard
        creatives={draft.creatives}
        editing={false}
        issues={[]}
        onUpdate={vi.fn()}
      />,
    );

    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Trail performance")).toBeInTheDocument();
    expect(screen.getByText("Run <script>alert(1)</script>")).toBeInTheDocument();
    expect(screen.getByText("Weekend adventure")).toBeInTheDocument();
    expect(screen.getByText("Early-bird offer")).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("edits ad fields, enforces maxLength, and updates live character counts", async () => {
    const user = userEvent.setup();
    const draft = getCanonicalDraft("shoe-launch");
    const onUpdate = vi.fn();
    render(
      <ControlledCreativeCard initial={draft.creatives} onUpdate={onUpdate} />,
    );

    const first = draft.creatives.variants[0]!;
    const headline = screen.getByLabelText("Headline", {
      selector: `#creative-headline-${first.id}`,
    });
    const primary = screen.getByLabelText("Primary text", {
      selector: `#creative-primary-${first.id}`,
    });
    const cta = screen.getByLabelText("Call to action", {
      selector: `#creative-cta-${first.id}`,
    });

    expect(headline).toHaveAttribute("maxLength", "60");
    expect(primary).toHaveAttribute("maxLength", "160");
    expect(cta).toHaveAttribute("maxLength", "24");
    expect(
      screen.getByText(`${first.headline.length}/60`, {
        selector: `#creative-headline-count-${first.id}`,
      }),
    ).toBeInTheDocument();

    await user.type(headline, "!");
    expect(onUpdate).toHaveBeenLastCalledWith(first.id, {
      headline: `${first.headline}!`,
    });
    expect(
      screen.getByText(`${first.headline.length + 1}/60`, {
        selector: `#creative-headline-count-${first.id}`,
      }),
    ).toBeInTheDocument();

    await user.clear(cta);
    await user.type(cta, "Book now");
    expect(onUpdate).toHaveBeenLastCalledWith(first.id, { cta: "Book now" });
    expect(
      screen.getByText("8/24", { selector: `#creative-cta-count-${first.id}` }),
    ).toBeInTheDocument();

    fireEvent.change(primary, { target: { value: "x".repeat(161) } });
    expect(onUpdate).toHaveBeenLastCalledWith(first.id, { primaryText: "x".repeat(161) });
    expect(
      screen.getByText("161/160", {
        selector: `#creative-primary-count-${first.id}`,
      }),
    ).toBeInTheDocument();
  });

  it("shows field-level validation errors with aria-invalid", () => {
    const draft = getCanonicalDraft("shoe-launch");
    const first = draft.creatives.variants[0]!;
    render(
      <CreativeCard
        creatives={draft.creatives}
        editing
        issues={[
          { path: "creatives.variants.0.headline", message: "Headline is required." },
          { path: "creatives.variants.0.cta", message: "CTA must be 1–24 characters." },
        ]}
        onUpdate={vi.fn()}
      />,
    );

    const headline = screen.getByLabelText("Headline", {
      selector: `#creative-headline-${first.id}`,
    });
    const cta = screen.getByLabelText("Call to action", {
      selector: `#creative-cta-${first.id}`,
    });
    expect(headline).toHaveAttribute("aria-invalid", "true");
    expect(headline).toHaveAccessibleDescription(/Headline is required/);
    expect(cta).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("CTA must be 1–24 characters.")).toBeInTheDocument();
  });
});
