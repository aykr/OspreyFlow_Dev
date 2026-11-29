"""GR1e2's planted faults at the real call sites (rule 15): each changes one thing in the real source, runs the case that should go red, and
restores the file from git. Run from the worktree's OspreyFlow_Core inside the test namespace."""
import subprocess, sys
PLANTS = [
  ("CS111", "apps/pages/server/caseHistory.ts", 'const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "history", stepId) });', 'const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "history", stepId), json: req.body });', "the form passed on as the restore's body"),
  ("CS111", "apps/pages/server/caseHistory.ts", "    res.redirect(303, graphHref(caseId));", "    res.redirect(303, historyHref(caseId));", "the 303 back to the history, not the live graph"),
  ("CS113", "apps/pages/server/views/caseHistoryWords.ts", "restoreHref: restores && step.restorable ? askHref(caseId, step.id) : undefined,", "restoreHref: restores ? askHref(caseId, step.id) : undefined,", "Restore offered whatever the route's restorable"),
  ("CS113", "apps/pages/server/caseHistory.ts", "  if (!step.restorable) return refusal(res, caseId, \"not-restorable\");\n", "", "the asking page offering a brief step's button"),
  ("CS114", "apps/pages/server/views/caseHistoryWords.ts", "restoreHref: restores && step.restorable ? askHref(caseId, step.id) : undefined,", "restoreHref: step.restorable ? askHref(caseId, step.id) : undefined,", "Restore offered below Editor"),
  ("CS114", "apps/pages/server/views/caseHistoryWords.ts", 'const RESTORING_LEVELS: readonly string[] = ["editor", "author"];', 'const RESTORING_LEVELS: readonly string[] = ["viewer", "editor", "author"];', "a Viewer read as one who restores"),
  ("CS115", "apps/pages/server/views/caseHistoryWords.ts", '  if (status === 403 && code !== "right_required") return "needs-editor";', '  if (status === 403) return "needs-editor";', "the right's 403 said as the level's, not the 404 page"),
  ("CS115", "apps/pages/server/caseHistory.ts", "    if (reply !== undefined && refusalIs === \"not-found\" && refused(reply)) return notFound(res);\n", "", "the case's refusal drawn as could not be read"),
  ("CS116", "apps/pages/server/caseHistory.ts", '    [v1("investigations", caseId, "history"), "not-found"],\n    [v1("investigations"), "unreadable"],', '    [v1("investigations"), "unreadable"],\n    [v1("investigations", caseId, "history"), "not-found"],', "the list read before the history"),
  ("CS117", "apps/pages/server/views/caseHistoryWords.ts", '  if (status === 404 && code === "history_step_not_found") return "not-in-history";\n', "", "the step's 404 said as the case's"),
  ("CS118", "apps/pages/server/caseHistory.ts", '  if (reply.status === 409 && typeof reply.json === "object" && reply.json !== null && (reply.json as Record<string, unknown>)["error"] === "limit_exceeded") {', '  if (false) {', "the cap's refusal read as any other 409"),
  ("CS118", "apps/pages/server/views/caseHistoryWords.ts", "  return steps;\n}", "  return steps.length > 0 ? steps : [];\n}", "(control: a no-op change, expected to stay green)"),
  ("CS118", "apps/pages/server/caseHistory.ts", "    if (reply === undefined || reply.status !== 200) return unreadable(res, caseId);", "    if (reply === undefined || reply.status !== 200) { bodies.push([]); continue; }", "a failed read drawn as an empty history"),
  ("CS118", "apps/pages/server/caseHistory.ts", "return reply.status === 403 || reply.status === 404 ? notFound(res) : failed();", "return notFound(res);", "an unknown 409 hidden as the 404 page"),
  ("CS119", "apps/pages/tree-govuk/case-history.njk", "<th scope=\"row\">{{ row.label }}</th>", "<th scope=\"row\">{{ row.label }} ({{ row.restoreHref }})</th>", "an id in the page's words"),
  ("CS120", "apps/pages/tree-govuk/live-graph.njk", '<p><a href="{{ view.history }}">{{ words.history }}</a></p>\n', "", "the live page's link left out"),
  ("CS121", "apps/pages/tree-govuk/case-history-ask.njk", '<button type="submit" class="btn">', '<button type="button" class="btn" onclick="this.form.submit()">', "the button made a script's"),
  ("CS122", "apps/pages/test/govuk/casesConduit.ts", '      if (step["restorable"] !== true) return send(409, { detail: { error: "step_not_restorable" } });\n', "", "a fixture that restores a brief step"),
]
out = []
for case, path, old, new, label in PLANTS:
    text = open(path).read()
    assert text.count(old) == 1, (label, path)
    open(path, "w").write(text.replace(old, new))
    try:
        run = subprocess.run(["npm", "exec", "--workspace", "apps/pages", "--", "vitest", "run", "test/govuk/case-history.test.ts", "-t", case], capture_output=True, text=True)
    finally:
        subprocess.run(["git", "checkout", "--", path], check=True)
    red = run.returncode != 0
    out.append(f"{'RED  ' if red else 'GREEN'} {case} {label}")
    print(out[-1], flush=True)
