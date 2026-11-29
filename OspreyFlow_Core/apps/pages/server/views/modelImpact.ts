/**
 * The Conduit's impact of making a draft live (`GET /v1/datasets/{id}/model/impact`, `ModelImpact` in
 * `packages/schemas/dataset_model.py`), read whole by the GOV.UK Model page's *Make live* (slice IS2b): every field the page draws
 * there and of its type, or nothing, so an answer the page cannot read is said as such and never drawn as "nothing changes" (rule 2).
 */

export interface ImpactedPipeline {
  recipe_id: string;
  label: string;
  writes: string[];
}

export interface ModelImpact {
  live_version: number | null;
  draft_version: number;
  packs_added: string[];
  packs_removed: string[];
  packs_repinned: string[];
  extensions_added: string[];
  extensions_retired: string[];
  extensions_restored: string[];
  changed_types: string[];
  pipelines: ImpactedPipeline[];
  cases: { investigation_id: string; name: string | null }[];
  composites: string[];
}

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : undefined;

/** The impact as the Conduit answers it, every field the page draws there and of its type; anything else is `undefined` (rule 2). */
export function readImpact(json: unknown): ModelImpact | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const j = json as Record<string, unknown>;
  const lists = ["packs_added", "packs_removed", "packs_repinned", "extensions_added", "extensions_retired", "extensions_restored", "changed_types", "composites"] as const;
  const read: Record<string, string[]> = {};
  for (const key of lists) {
    const found = strings(j[key]);
    if (found === undefined) return undefined;
    read[key] = found;
  }
  const draft = j["draft_version"];
  const live = j["live_version"];
  if (typeof draft !== "number" || !Number.isInteger(draft) || (live !== null && (typeof live !== "number" || !Number.isInteger(live)))) return undefined;
  const pipelines = j["pipelines"];
  const cases = j["cases"];
  if (!Array.isArray(pipelines) || !Array.isArray(cases)) return undefined;
  const readPipelines: ImpactedPipeline[] = [];
  for (const p of pipelines as unknown[]) {
    const q = p as Record<string, unknown> | null;
    const writes = strings(q?.["writes"]);
    if (q === null || typeof q !== "object" || typeof q["recipe_id"] !== "string" || typeof q["label"] !== "string" || writes === undefined) return undefined;
    readPipelines.push({ recipe_id: q["recipe_id"], label: q["label"], writes });
  }
  const readCases: ModelImpact["cases"] = [];
  for (const c of cases as unknown[]) {
    const q = c as Record<string, unknown> | null;
    if (q === null || typeof q !== "object" || typeof q["investigation_id"] !== "string" || (q["name"] !== null && q["name"] !== undefined && typeof q["name"] !== "string")) return undefined;
    readCases.push({ investigation_id: q["investigation_id"], name: typeof q["name"] === "string" ? q["name"] : null });
  }
  return {
    live_version: live as number | null,
    draft_version: draft,
    packs_added: read["packs_added"] as string[],
    packs_removed: read["packs_removed"] as string[],
    packs_repinned: read["packs_repinned"] as string[],
    extensions_added: read["extensions_added"] as string[],
    extensions_retired: read["extensions_retired"] as string[],
    extensions_restored: read["extensions_restored"] as string[],
    changed_types: read["changed_types"] as string[],
    pipelines: readPipelines,
    cases: readCases,
    composites: read["composites"] as string[],
  };
}

