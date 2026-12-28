import { describe, expect, it } from "vitest";

import { getCanonicalDraft } from "@/lib/agent";
import { validateCampaignDraft } from "@/lib/campaign/draft-validation";
import { runReducer } from "@/lib/state/run-machine";
import {
  canApprove,
  canEditProposal,
  isEditValid,
  selectDisplayDraft,
} from "@/lib/state/selectors";
import {
  applyEvents,
  awaitingApprovalState,
  draftingEvents,
  startRun,
} from "@/test/state-factories";

function editingState() {
  const awaiting = awaitingApprovalState();
  return runReducer(awaiting, { type: "EDIT_PROPOSAL" });
}

describe("proposal editing", () => {
  it("snapshots the proposal into a deep edit buffer and does not mutate the saved proposal", () => {
    const awaiting = awaitingApprovalState();
    const saved = awaiting.proposal;
    expect(saved).not.toBeNull();
    if (!saved) throw new Error("Expected waiting proposal.");

    expect(canApprove(awaiting)).toBe(true);
    expect(canEditProposal(awaiting)).toBe(true);

    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    expect(editing.status).toBe("editing");
    expect(editing.editBuffer).toEqual(saved.draft);
    expect(editing.editBuffer).not.toBe(saved.draft);
    expect(editing.editBuffer?.budget.lines[0]).not.toBe(saved.draft.budget.lines[0]);
    expect(editing.editBuffer?.creatives.variants[0]).not.toBe(
      saved.draft.creatives.variants[0],
    );
    expect(editing.proposal).toBe(awaiting.proposal);
    expect(editing.edited).toBe(false);
    expect(canApprove(editing)).toBe(false);
    expect(canEditProposal(editing)).toBe(false);
    expect(isEditValid(editing)).toBe(true);
    expect(selectDisplayDraft(editing)).toBe(editing.editBuffer);

    expect(runReducer(editing, { type: "EDIT_PROPOSAL" })).toBe(editing);
    expect(runReducer(editing, { type: "APPROVE", token: 2 })).toBe(editing);
    expect(runReducer(editing, { type: "STOP_GENERATION" })).toBe(editing);
  });

  it("applies audience, budget line, and variant updates immutably", () => {
    const editing = editingState();
    const original = editing.proposal?.draft;
    if (!original) throw new Error("Expected saved proposal.");

    let next = runReducer(editing, {
      type: "UPDATE_EDITOR",
      update: {
        target: "audience",
        changes: {
          name: "  Updated audience  ",
          summary: "A newly edited audience summary for testing.",
          ageMin: 21,
          ageMax: 49,
          locations: ["Berlin", "Munich"],
          interests: ["trail running", "hiking"],
        },
      },
    });
    expect(next.editBuffer?.audience).toEqual({
      ...original.audience,
      name: "  Updated audience  ",
      summary: "A newly edited audience summary for testing.",
      ageMin: 21,
      ageMax: 49,
      locations: ["Berlin", "Munich"],
      interests: ["trail running", "hiking"],
    });
    expect(next.editBuffer?.audience.segments).toEqual(original.audience.segments);
    expect(original.audience.name).toBe("German trail runners and weekend hikers");

    const firstLine = original.budget.lines[0];
    if (!firstLine) throw new Error("Expected fixture budget line.");
    next = runReducer(next, {
      type: "UPDATE_EDITOR",
      update: {
        target: "budget_line",
        lineId: firstLine.id,
        changes: { channel: "  Paid social video  ", amountMinor: firstLine.amountMinor + 1000 },
      },
    });
    expect(next.editBuffer?.budget.lines[0]).toEqual({
      ...firstLine,
      channel: "  Paid social video  ",
      amountMinor: firstLine.amountMinor + 1000,
    });
    expect(next.editBuffer?.budget.lines[1]).toEqual(original.budget.lines[1]);
    expect(original.budget.lines[0]?.amountMinor).toBe(firstLine.amountMinor);

    const firstVariant = original.creatives.variants[0];
    if (!firstVariant) throw new Error("Expected fixture variant.");
    next = runReducer(next, {
      type: "UPDATE_EDITOR",
      update: {
        target: "variant",
        variantId: firstVariant.id,
        changes: {
          headline: "  New headline  ",
          primaryText: "New primary text for the ad.",
          cta: "Shop now",
        },
      },
    });
    expect(next.editBuffer?.creatives.variants[0]).toEqual({
      ...firstVariant,
      headline: "  New headline  ",
      primaryText: "New primary text for the ad.",
      cta: "Shop now",
    });
    expect(next.editBuffer?.creatives.variants[1]).toEqual(original.creatives.variants[1]);
    expect(original.creatives.variants[0]?.headline).toBe("Grip for wet trails");

    expect(
      runReducer(next, {
        type: "UPDATE_EDITOR",
        update: {
          target: "budget_line",
          lineId: "missing-line",
          changes: { channel: "No-op" },
        },
      }),
    ).toBe(next);
    expect(
      runReducer(next, {
        type: "UPDATE_EDITOR",
        update: {
          target: "variant",
          variantId: "missing-variant",
          changes: { cta: "No-op" },
        },
      }),
    ).toBe(next);
  });

  it("ignores editor updates outside editing", () => {
    const awaiting = awaitingApprovalState();
    expect(
      runReducer(awaiting, {
        type: "UPDATE_EDITOR",
        update: { target: "audience", changes: { name: "Nope" } },
      }),
    ).toBe(awaiting);
    expect(runReducer(awaiting, { type: "RESET_EDITS" })).toBe(awaiting);
    expect(runReducer(awaiting, { type: "DISCARD_EDITS" })).toBe(awaiting);
    expect(runReducer(awaiting, { type: "SAVE_EDITS" })).toBe(awaiting);

    const running = startRun();
    expect(runReducer(running, { type: "EDIT_PROPOSAL" })).toBe(running);
  });

  it("resets to the proposal snapshot and discards edits without revising", () => {
    const awaiting = awaitingApprovalState();
    const originalRevision = awaiting.proposal?.revision;
    let editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    editing = runReducer(editing, {
      type: "UPDATE_EDITOR",
      update: { target: "audience", changes: { name: "Changed audience" } },
    });
    expect(editing.editBuffer?.audience.name).toBe("Changed audience");

    const reset = runReducer(editing, { type: "RESET_EDITS" });
    expect(reset.status).toBe("editing");
    expect(reset.editBuffer).toEqual(awaiting.proposal?.draft);
    expect(reset.editBuffer).not.toBe(awaiting.proposal?.draft);
    expect(reset.editBuffer?.audience.name).toBe("German trail runners and weekend hikers");
    expect(reset.edited).toBe(false);

    const changedAgain = runReducer(reset, {
      type: "UPDATE_EDITOR",
      update: {
        target: "variant",
        variantId: "ad_shoe_performance",
        changes: { cta: "Try now" },
      },
    });
    const discarded = runReducer(changedAgain, { type: "DISCARD_EDITS" });
    expect(discarded.status).toBe("awaiting_approval");
    expect(discarded.editBuffer).toBeNull();
    expect(discarded.proposal).toBe(awaiting.proposal);
    expect(discarded.proposal?.revision).toBe(originalRevision);
    expect(discarded.edited).toBe(false);
    expect(selectDisplayDraft(discarded)).toBe(discarded.proposal?.draft);
  });

  it("validates the whole draft on save and blocks invalid edits", () => {
    const awaiting = awaitingApprovalState();
    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    const firstLine = editing.editBuffer?.budget.lines[0];
    const firstVariant = editing.editBuffer?.creatives.variants[0];
    if (!firstLine || !firstVariant) throw new Error("Expected editable draft.");

    const unbalanced = runReducer(editing, {
      type: "UPDATE_EDITOR",
      update: {
        target: "budget_line",
        lineId: firstLine.id,
        changes: { amountMinor: firstLine.amountMinor + 1 },
      },
    });
    expect(isEditValid(unbalanced)).toBe(false);
    const validation = validateCampaignDraft(unbalanced.editBuffer);
    expect(validation.valid).toBe(false);
    if (!validation.valid) {
      expect(validation.issues.some((issue) => issue.path === "budget.lines")).toBe(true);
    }
    const blockedSave = runReducer(unbalanced, { type: "SAVE_EDITS" });
    expect(blockedSave).toBe(unbalanced);
    expect(blockedSave.status).toBe("editing");
    expect(blockedSave.edited).toBe(false);
    expect(blockedSave.proposal?.revision).toBe(1);

    const overlongHeadline = runReducer(unbalanced, {
      type: "UPDATE_EDITOR",
      update: {
        target: "budget_line",
        lineId: firstLine.id,
        changes: { amountMinor: firstLine.amountMinor },
      },
    });
    const badText = runReducer(overlongHeadline, {
      type: "UPDATE_EDITOR",
      update: {
        target: "variant",
        variantId: firstVariant.id,
        changes: { headline: "x".repeat(61), cta: "y".repeat(25) },
      },
    });
    expect(isEditValid(badText)).toBe(false);
    expect(runReducer(badText, { type: "SAVE_EDITS" })).toBe(badText);

    const fixed = runReducer(badText, {
      type: "UPDATE_EDITOR",
      update: {
        target: "variant",
        variantId: firstVariant.id,
        changes: { headline: "  A valid headline  ", cta: "Valid CTA" },
      },
    });
    expect(isEditValid(fixed)).toBe(true);
    const saved = runReducer(fixed, { type: "SAVE_EDITS" });
    expect(saved.status).toBe("awaiting_approval");
    expect(saved.proposal).toEqual({
      ...awaiting.proposal,
      revision: 2,
      draft: {
        ...fixed.editBuffer,
        creatives: {
          variants: fixed.editBuffer?.creatives.variants.map((variant) =>
            variant.id === firstVariant.id
              ? { ...variant, headline: "A valid headline", cta: "Valid CTA" }
              : variant,
          ),
        },
      },
    });
    expect(saved.proposal?.revision).toBe(2);
    expect(saved.proposal?.draft.creatives.variants[0]?.headline).toBe("A valid headline");
    expect(saved.editBuffer).toBeNull();
    expect(saved.edited).toBe(true);
    expect(selectDisplayDraft(saved)).toBe(saved.proposal?.draft);

    const secondEditing = runReducer(saved, { type: "EDIT_PROPOSAL" });
    const changed = runReducer(secondEditing, {
      type: "UPDATE_EDITOR",
      update: { target: "variant", variantId: firstVariant.id, changes: { cta: "Shop today" } },
    });
    const savedTwice = runReducer(changed, { type: "SAVE_EDITS" });
    expect(savedTwice.proposal?.revision).toBe(3);
    expect(savedTwice.edited).toBe(true);

    const thirdEditing = runReducer(savedTwice, { type: "EDIT_PROPOSAL" });
    const changedAgain = runReducer(thirdEditing, {
      type: "UPDATE_EDITOR",
      update: { target: "variant", variantId: firstVariant.id, changes: { cta: "Discard me" } },
    });
    const discarded = runReducer(changedAgain, { type: "DISCARD_EDITS" });
    expect(discarded.proposal?.revision).toBe(3);
  });

  it("allows rejecting from editing while dropping unsaved edits", () => {
    const awaiting = awaitingApprovalState();
    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    const changed = runReducer(editing, {
      type: "UPDATE_EDITOR",
      update: { target: "audience", changes: { name: "Never saved" } },
    });

    const rejecting = runReducer(changed, { type: "REJECT", token: 5 });
    expect(rejecting.status).toBe("rejecting");
    expect(rejecting.activeRequest).toBe("reject");
    expect(rejecting.streamToken).toBe(5);
    expect(rejecting.editBuffer).toBeNull();
    expect(rejecting.proposal).toBe(awaiting.proposal);
    expect(rejecting.proposal?.draft.audience.name).toBe(
      "German trail runners and weekend hikers",
    );

    const rejected = applyEvents(rejecting, 5, [
      { type: "run_started", goal: awaiting.goal ?? "" },
      { type: "text_delta", delta: "Campaign rejected. Nothing was launched." },
      { type: "run_completed", outcome: "rejected" },
    ]);
    expect(rejected.status).toBe("rejected");
    expect(rejected.launchResult).toBeNull();
    expect(rejected.steps.find((step) => step.stepId === "launch_campaign")).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "cancelled",
      summary: "Not launched",
    });
    expect(rejected.messages.every((message) => !message.streaming)).toBe(true);
  });

  it("selects partial draft only when all artifacts are present", () => {
    const draft = getCanonicalDraft("shoe-launch");
    let running = startRun();
    expect(selectDisplayDraft(running)).toBeNull();

    const events = draftingEvents(draft);
    running = applyEvents(running, 1, events.slice(0, 3));
    expect(selectDisplayDraft(running)).toBeNull();

    running = applyEvents(running, 1, events.slice(3, -1));
    expect(selectDisplayDraft(running)).toEqual(draft);
  });
});
