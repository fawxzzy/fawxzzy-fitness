"use client";

// The working weight card at the top of the exercise sheet (v6 PR 9): the current weight, Change, and the rules link.
import { AppButton } from "@/components/ui/AppButton";
import { formatRuleWeight, type RuleWeightUnit } from "@/lib/progression-rule-words";

export function WorkingWeightCard({
  weight,
  unit,
  onChange,
  onRules,
}: {
  weight: number | null;
  unit: RuleWeightUnit;
  onChange: () => void;
  onRules: () => void;
}) {
  return (
    <section className="grid gap-2 rounded-2xl border border-border px-4 py-3" data-testid="working-weight-card">
      <div className="flex items-center justify-between gap-3">
        <div className="grid">
          <span className="text-sm text-muted">Working weight</span>
          <span className="text-lg font-semibold text-text" data-testid="working-weight-card-value">
            {weight !== null ? formatRuleWeight(weight, unit) : "Not set"}
          </span>
        </div>
        <AppButton size="md" variant="secondary" onClick={onChange} data-testid="working-weight-card-change">
          Change
        </AppButton>
      </div>
      <button
        type="button"
        className="text-left text-sm text-muted underline-offset-2 hover:underline"
        onClick={onRules}
        data-testid="working-weight-card-rules"
      >
        How weights go up
      </button>
    </section>
  );
}
