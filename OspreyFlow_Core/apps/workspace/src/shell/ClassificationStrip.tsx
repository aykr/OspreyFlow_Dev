// The protective marking of what is on screen (ADR-097 step 1, design review item 16, Amendment 1):
// a strip of its own above everything, neutral, never colour-coded. It says the highest
// classification among the nodes and links in the view, in the deployment's own scheme's order;
// the analyst's clearance stays in the account button. Which marking it says is `highestMarking` and
// `screenMarking`'s, kept in `packages/glass-shared` (slice F2).

export function ClassificationStrip({ marking }: { marking: string }) {
  return (
    <div role="note" aria-label="Protective marking" className="classification-strip">
      {marking}
    </div>
  );
}
