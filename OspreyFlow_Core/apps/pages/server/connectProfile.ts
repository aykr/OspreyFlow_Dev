/**
 * Connect's Profile step on the GOV.UK tree (slice IS5f2; `spec/09_INGEST_STUDIO.md` §3, "Profile. Automatic, and the studio does not let
 * you map until it has run"; scenario CN, rows CN15 to CN22). Part of `studioConnect.ts`'s page:
 *
 *   GET /studio/connect?dataset=<dataset>&pipeline=<id>&step=profile   the draft's source profiled, as the person
 *
 * It reads, side by side, the draft (for its label only) and `GET …/ingest/recipes/{id}/profile`, which reads the sample inline and
 * masks its values by the person's own clearance: the page draws the values exactly as the route sends them and reads no file of its
 * own. A table with React's five columns, the masked notice in React's words when `values_masked` is set, and the anomalies under "What
 * will hurt later". Each refusal of the profile is its React sentence, with the way back to Connect; the right, the dataset's gate and
 * the draft (another unit's, or none, alike) are the one sentence. A profile the page cannot read whole is said, never drawn in part.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { context } from "./studio.js";
import type { Frame } from "./studio.js";
import { ERROR_MESSAGES, PROFILE_WORDS, anomalyLine, readRecipeProfile } from "./views/profileWords.js";
import type { RecipeProfile } from "./views/profileWords.js";
import { refusalWords } from "./views/studioWords.js";

interface ProfileView {
  kind: "refused" | "problem" | "profile";
  problem: string | null;
  heading: string;
  back: string;
  profile: RecipeProfile | null;
  rows: { name: string; cells: string[]; samples: string[]; matches: string[] }[];
  anomalies: { line: string; sample: string }[];
  sampled: string;
}

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

function render(req: Request, res: Response, frame: Frame, view: ProfileView, status = 200): void {
  res.status(status).render("studio/profile", context(req, frame, { title: PROFILE_WORDS.title, pv: view, pw: PROFILE_WORDS }));
}

export async function showProfile(req: Request, res: Response, frame: Frame, recipeId: string, back: string): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const base = v1("datasets", datasetId, "ingest", "recipes", recipeId);
  const [draftReply, profileReply] = await Promise.all([ask(conduit, { path: base }), ask(conduit, { path: `${base}/profile` })]);
  const bare = (kind: ProfileView["kind"], problem: string | null): ProfileView => ({ kind, problem, heading: PROFILE_WORDS.heading(""), back, profile: null, rows: [], anomalies: [], sampled: "" });
  const said = profileReply?.json as { error?: unknown } | undefined;
  if (profileReply?.status === 401 || profileReply?.status === 403 || profileReply?.status === 404) {
    // The right, the case's gate, or the draft (another unit's and none alike): one sentence, and no label.
    render(req, res, frame, bare("refused", refusalWords(profileReply.status, undefined, PROFILE_WORDS.refusedWhat)), profileReply.status);
    return;
  }
  const code = typeof said?.error === "string" ? said.error : null;
  if (profileReply !== undefined && profileReply.status >= 400 && profileReply.status < 500 && code !== null && ERROR_MESSAGES[code] !== undefined) {
    render(req, res, frame, bare("problem", ERROR_MESSAGES[code] as string), profileReply.status);
    return;
  }
  const profile = profileReply?.status === 200 ? readRecipeProfile(profileReply.json) : undefined;
  if (profile === undefined) {
    render(req, res, frame, bare("problem", profileReply !== undefined && profileReply.status >= 400 && profileReply.status < 500 ? refusalWords(profileReply.status, profileReply.json, PROFILE_WORDS.refusedWhat) : PROFILE_WORDS.unreadable), 502);
    return;
  }
  const label = draftReply?.status === 200 && typeof (draftReply.json as { label?: unknown } | undefined)?.label === "string" ? (draftReply.json as { label: string }).label : "";
  const columnFirst = [...profile.anomalies.filter((a) => a.column !== null), ...profile.anomalies.filter((a) => a.column === null)];
  render(req, res, frame, {
    kind: "profile",
    problem: null,
    heading: PROFILE_WORDS.heading(label),
    back,
    profile,
    rows: profile.columns.map((c) => ({
      name: c.name,
      cells: [PROFILE_WORDS.typeLabel(c), PROFILE_WORDS.nulls(c)],
      samples: c.sample_values,
      matches: c.pattern_matches.map(PROFILE_WORDS.match),
    })),
    anomalies: columnFirst.map((a) => ({ line: anomalyLine(a), sample: a.sample })),
    sampled: PROFILE_WORDS.sampled(profile),
  });
}
