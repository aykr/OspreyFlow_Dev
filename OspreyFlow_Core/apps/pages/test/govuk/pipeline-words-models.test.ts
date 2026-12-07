/**
 * The Studio's Extract choices name no model (ADR-095 Amendments 3 and 4; the owner's R129; landing M step 2). A
 * model is the deployment's own, chosen in `osprey.yaml` from the model catalogue, so the Studio says which of the
 * deployment's models a choice runs on, never a product's name: the vision choice once read "Qwen2-VL" while the
 * deployment ran moondream, and would have gone on reading it after the swap to Granite.
 *
 * `tools/model_names_check.py` finds an Ollama tag (`family:tag`) but not a model named in words ("Qwen2-VL"), so
 * this case reads every word table the Studio's Extract and Enrich panels draw from.
 *
 * Which test fails if the invariant is broken (rule 12): a model family named in any of those words -> this one; the
 * check is shown red by planting the old vision words back (rule 15).
 */
import { describe, expect, it } from "vitest";

import { EXTRACT_LIBRARIES, EXTRACT_MEDIA, EXTRACT_OUTPUT, GEOCODERS } from "../../server/views/pipelineWords.js";

/** The model families the product has used or weighed (the same list as `tools/model_names_check.py`'s). */
const FAMILY = /\b(?:qwen|llama|granite|mistral|mixtral|gemma|phi|smollm|moondream|deepseek|nomic-embed|all-minilm|mxbai-embed)/i;

function modelsNamed(tables: Record<string, string>[]): string[] {
  return tables.flatMap((table) => Object.values(table)).filter((word) => FAMILY.test(word));
}

const TABLES = [EXTRACT_LIBRARIES, EXTRACT_MEDIA, EXTRACT_OUTPUT, GEOCODERS];

describe("the Studio's Extract choices", () => {
  it("name the deployment's models by what they do, never by a model's name", () => {
    expect(modelsNamed(TABLES)).toEqual([]);
    expect(EXTRACT_LIBRARIES["vision"]).toBe("The deployment's vision model (image and video)");
  });

  it("the check is red with the old vision words planted back", () => {
    const planted = { ...EXTRACT_LIBRARIES, vision: "Qwen2-VL (image and video)" };
    expect(modelsNamed([planted, EXTRACT_MEDIA, EXTRACT_OUTPUT, GEOCODERS])).toEqual(["Qwen2-VL (image and video)"]);
  });
});
