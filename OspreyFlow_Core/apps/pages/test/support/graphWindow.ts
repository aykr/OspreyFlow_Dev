// The one declaration of `window.__GRAPH__` for the specs that read the drawn graph through the page (R271, probe
// fix 16): two specs each declared it, with different shapes, and TypeScript refuses two declarations of one global
// that disagree (TS2687, TS2717), so `npm run typecheck` failed in CI. A spec that needs it imports the type from
// here (`import type { GraphTestHandle } from "../support/graphWindow.js"`), which brings the declaration with it.
export interface GraphTestHandle {
  graph: { order: number; size: number; getNodeAttribute(id: string, name: string): number };
  renderer: {
    graphToViewport(p: { x: number; y: number }): { x: number; y: number };
    on(event: string, listener: () => void): void;
    getSetting(name: string): unknown;
  };
  expand(data: unknown): Promise<number>;
}

declare global {
  interface Window {
    __GRAPH__?: GraphTestHandle;
  }
}
