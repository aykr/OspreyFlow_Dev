// The working set's cap, said in one sentence (slice GG2f1a; `spec/02_GLASS_FRONTEND.md` §3.1 "At the working set's cap": "Too many for
// the canvas: ‹n› nodes against a limit of ‹cap›."). One plain function both front ends say it with: the React canvas's refusal and its
// over-cap dialog (`apps/workspace/src/workingset/ViewOverCapDialog.tsx`'s `figure`, which now calls this), the links-among call's
// refusal (`linksAmong.ts`, whose own copy printed the route's `cap_kind` raw, "edges"), and the GOV.UK live page's refusal
// (`apps/pages/modules/graph/liveExpand.ts`). The route's `cap_kind` is `nodes`, `edges` or `pairs`; anything but `nodes` is said
// "links", as the over-cap dialog always said it.
const COUNT = new Intl.NumberFormat("en-GB");

export interface CapFigure {
  cap_kind?: string;
  cap: number;
  would_be: number;
}

export function capSentence(refused: CapFigure): string {
  const what = refused.cap_kind === "nodes" ? "nodes" : "links";
  return `Too many for the canvas: ${COUNT.format(refused.would_be)} ${what} against a limit of ${COUNT.format(refused.cap)}.`;
}
