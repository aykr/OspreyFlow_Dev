// The rule that an inner scroller never moves the page is plain TypeScript, kept once for both front ends (ADR-152
// decision 6): it lives in the shared package since slice PL8b, which gave the pages' panel frame the same rule.
export { containInnerScroll, holdsThePage } from "@ospreyflow/glass-shared";
