import { describe, expect, it } from "vitest";
import { settleLayout } from "./forceLayout.js";

// The real shape of the defect (R241): 29 people and 18 incidents, 91 links, started where the page starts them (a seeded scatter).
function scatter(id: string): { x: number; y: number } {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const angle = (((hash >>> 0) % 3600) / 3600) * 2 * Math.PI;
  const radius = 50 + (((hash >>> 8) >>> 0) % 400);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}
function world() {
  const nodes = [
    ...Array.from({ length: 29 }, (_, i) => `person-${i}`),
    ...Array.from({ length: 18 }, (_, i) => `incident-${i}`),
  ].map((id) => ({ id, ...scatter(id) }));
  const edges: [string, string][] = [];
  let k = 0;
  while (edges.length < 91) {
    const p = `person-${(k * 7 + 3) % 29}`;
    const i = `incident-${(k * 5 + Math.floor(k / 18)) % 18}`;
    k++;
    if (!edges.some(([a, b]) => a === p && b === i)) edges.push([p, i]);
  }
  return { nodes, edges };
}

describe("settleLayout, 47 items and 91 links", () => {
  it("does not squash the graph into a strip", () => {
    const { nodes, edges } = world();
    const placed = settleLayout(nodes, edges)!;
    const xs = [...placed.values()].map((p) => p.x);
    const ys = [...placed.values()].map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    const ratio = Math.min(w, h) / Math.max(w, h);
    expect(ratio).toBeGreaterThan(0.4);
  });
  it("keeps every pair of items apart by at least a node's width", () => {
    const { nodes, edges } = world();
    const placed = [...settleLayout(nodes, edges)!.values()];
    let least = Infinity;
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) least = Math.min(least, Math.hypot(placed[i]!.x - placed[j]!.x, placed[i]!.y - placed[j]!.y));
    expect(least).toBeGreaterThan(10);
  });
});
