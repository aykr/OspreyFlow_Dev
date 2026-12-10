// What Home asks about each case the person lists (R223 P2: the recordings now carry `GET /v1/investigations`, so the sign-in's Home render
// reads each listed case's counts, and a gate holder's, its alert queue). A world built from such a recording answers them, as the real
// Conduit does: the case's counts as `b9-tree-walk` records them, and an empty queue (the route's list shape). A world that answers the
// list and not these has Home read a case the world cannot answer, which fails the walk (rule 15), so the list never goes in without them.
import { recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

type Answers = Recording["answers"];

/** `answers` with, for each case its case list names, the reads Home makes of it where none is recorded yet. */
export function withHomeReads(answers: Answers, options: { queue?: boolean } = {}): Answers {
  const list = answers.find((a) => a.request === "GET /v1/investigations" && a.when === undefined);
  const cases = Array.isArray(list?.body) ? (list.body as { id: string }[]).map((c) => c.id) : [];
  const counts = recording("b9-tree-walk").answers.find((a) => a.request.endsWith("/explore/counts"));
  const out = [...answers];
  for (const id of cases) {
    const wanted: Answers = [];
    if (counts !== undefined) wanted.push({ ...counts, request: `GET /v1/investigations/${id}/explore/counts` });
    if (options.queue === true) wanted.push({ request: `GET /v1/investigations/${id}/alert-queue`, status: 200, body: [] });
    for (const answer of wanted) if (!out.some((a) => a.request === answer.request)) out.push(answer);
  }
  return out;
}
