"use client";

import { useState } from "react";

import { AudienceCard } from "@/components/audience-card";
import { BriefStrip } from "@/components/brief-strip";
import { BudgetTable } from "@/components/budget-table";
import { CreativeCard } from "@/components/creative-card";
import { Button } from "@/components/ui/button";
import { validateCampaignDraft, type DraftValidationIssue } from "@/lib/campaign/draft-validation";
import type { EditorUpdate, RunState } from "@/lib/state/run-machine";
import { selectDisplayDraft } from "@/lib/state/selectors";

export interface CampaignWorkspaceProps {
  state: RunState;
  onUpdateEditor: (update: EditorUpdate) => void;
  onResetEdits: () => void;
}

export function CampaignWorkspace({
  state,
  onUpdateEditor,
  onResetEdits,
}: CampaignWorkspaceProps) {
  const [editorResetKey, setEditorResetKey] = useState(0);
  const displayDraft = selectDisplayDraft(state);
  const editing = state.status === "editing" && state.editBuffer !== null;
  const brief = displayDraft?.brief ?? state.draft.brief;
  const audience = displayDraft?.audience ?? state.draft.audience;
  const budget = displayDraft?.budget ?? state.draft.budget;
  const creatives = displayDraft?.creatives ?? state.draft.creatives;

  let issues: DraftValidationIssue[] = [];
  if (editing && state.editBuffer) {
    const validation = validateCampaignDraft(state.editBuffer);
    issues = validation.valid ? [] : validation.issues;
  }

  const revisionLabel = state.proposal
    ? `Revision ${state.proposal.revision}${state.edited ? " · edited" : ""}`
    : state.goal
      ? "Draft in progress"
      : null;

  return (
    <section aria-labelledby="workspace-heading" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-accent">
            Campaign draft
          </p>
          <h2
            id="workspace-heading"
            className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
          >
            The working campaign
          </h2>
        </div>
        {revisionLabel ? (
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            {revisionLabel}
          </p>
        ) : null}
      </div>

      {editing ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-accent/50 bg-surface px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">Editing proposal</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Your saved revision {state.proposal?.revision ?? 1} stays unchanged until you save.
            </p>
          </div>
          <Button
            variant="secondary"
            size="small"
            onClick={() => {
              onResetEdits();
              setEditorResetKey((previous) => previous + 1);
            }}
          >
            Reset to suggested values
          </Button>
        </div>
      ) : null}

      <div className="space-y-4">
        <BriefStrip brief={brief} />
        <AudienceCard
          audience={audience}
          editing={editing}
          issues={issues}
          resetKey={editorResetKey}
          onUpdate={(changes) => onUpdateEditor({ target: "audience", changes })}
        />
        <BudgetTable
          budget={budget}
          editing={editing}
          issues={issues}
          resetKey={editorResetKey}
          onUpdateLine={(lineId, changes) =>
            onUpdateEditor({ target: "budget_line", lineId, changes })
          }
        />
        <CreativeCard
          creatives={creatives}
          editing={editing}
          issues={issues}
          onUpdate={(variantId, changes) =>
            onUpdateEditor({ target: "variant", variantId, changes })
          }
        />
      </div>
    </section>
  );
}
