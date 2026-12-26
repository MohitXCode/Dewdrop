export interface OnboardingProgressProps {
  steps: readonly string[];
  currentStep: number;
  onSelectStep: (step: number) => void;
}

export function OnboardingProgress({ steps, currentStep, onSelectStep }: OnboardingProgressProps) {
  return (
    <div className="flex items-center gap-1.5" role="tablist" aria-label="Onboarding steps">
      {steps.map((label, index) => {
        const active = index === currentStep;
        return (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={`Step ${index + 1} of ${steps.length}: ${label}`}
            onClick={() => onSelectStep(index)}
            className="h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              width: active ? "20px" : "8px",
              background: active ? "var(--accent-primary)" : "var(--border-strong)",
              outlineColor: "var(--accent-primary)",
            }}
          />
        );
      })}
    </div>
  );
}
