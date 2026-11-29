"""GG2f2's planted faults, one at a time, at the real call site; the case that should catch it run; the file put back (rule 15)."""
import subprocess, sys, pathlib
CORE = pathlib.Path('/home/ospreyflow_build/away-spine2/OspreyFlow_Core')
B = 'apps/pages/server/batchExpansion.ts'
A = 'apps/pages/server/addByList.ts'
W = 'apps/pages/server/views/batchWords.ts'
M = 'apps/pages/modules/batch-expansion.ts'
T = 'apps/pages/templates'
VB = ['vitest', 'test/govuk/batch-expansion.test.ts']
VA = ['vitest', 'test/govuk/add-by-list.test.ts']
PW = ['playwright', 'test/govuk/batch-expansion.spec.ts']
PLANTS = [
  ("GW42 edge_types dropped", B, "edge_types: asked.type === null ? null : [asked.type] }", "}", VB, "GW42"),
  ("GW43 the name sent unchecked", B, "    if (name.length > 200) {", "    if (name.length > 200 && false) {", VB, "GW43"),
  ("GW44 the 409 shown as a failure", B, "  if (reply.status === 409 && body?.error === \"batch_expansion_running\" && plain(body.id)) {", "  if (false) {", VB, "GW44"),
  ("GW45 a sentence of the page's own in place of words", B, "  const words = job.state === \"refused\" ? refusedSaid(job.words) : job.words;", "  const words = job.state === \"refused\" ? refusedSaid(job.words) : \"The batch job is under way.\";", VB, "GW45"),
  ("GW46 the view's id printed as text", B, "        holds: job.state === \"done\"", "        said: job.viewId,\n        holds: job.state === \"done\"", VB, "GW46"),
  ("GW47 Nothing was saved. said twice", W, "  return /nothing was saved/i.test(words) ? words : `${words} ${BATCH_WORDS.nothingSaved}`;", "  return `${words} ${BATCH_WORDS.nothingSaved}`;", VB, "GW47"),
  ("GW48 Start it again offered from no kept request", B, "    if (kept === undefined || kept.caseId !== caseId) return notFound(res);\n    asked = kept;", "    if (kept === undefined || kept.caseId !== caseId) return notFound(res);\n    asked = { ...kept, type: null };", VB, "GW48"),
  ("GW49 another's job said as not yours", B, "  if (reply.status >= 400) return notFound(res);", "  if (reply.status >= 400) return void res.status(404).render(\"batch-expansion\", context({ kind: \"refused\", says: \"This job is not yours.\" }));", VB, "GW49"),
  ("GW50 a body missing a field read as a job (missing words read as empty, a missing state as running)", W, "  if (!isObject(body) || !REQUIRED.every((field) => field in body) || !Object.keys(body).every((key) => FIELDS.includes(key))) return undefined;\n  const { id, state, words, view, nodes, links } = body;\n  if (id !== jobId || !STATES.includes(state as BatchState) || !isText(words)) return undefined;", "  if (!isObject(body)) return undefined;\n  const { view, nodes, links } = body;\n  const id = body[\"id\"] ?? jobId;\n  const state = body[\"state\"] ?? \"running\";\n  const words = typeof body[\"words\"] === \"string\" ? body[\"words\"] : \"\";\n  if (typeof id !== \"string\") return undefined;", VB, "GW50"),
  ("GW51 the module loaded on a final job", B, "      isFinal(job.state) ? {} : { pageData, polls: true },", "      { pageData, polls: true },", VB, "GW51"),
  ("GW52 the Viewer's 403 shown as a failure", B, "  if (reply.status === 403) return refused(403, BATCH_WORDS.editorNeeded);", "", VB, "GW52"),
  ("GW55 the counts drawn from the page's own split", A, "    req.session.addList = { caseId, identifiers, withLinks, said: countsSaid(counts), records: recordsOf(counts) };", "    req.session.addList = { caseId, identifiers, withLinks, said: countsSaid({ ...counts, read: identifiers.join(\"\\n\").split(\"\\n\").length }), records: recordsOf(counts) };", VA, "GW55"),
  ("GW56 the identifiers echoed into the page", A, "counted: showCounts ? { said: list.said,", "counted: showCounts ? { said: list.identifiers.join(\", \"),", VA, "GW56"),
  ("GW57 the route's 413 cut to 5,000 and counted", A, "  if (reply.status === 413) return stop(422, \"said\", { says: ADD_WORDS.tooMany(typeof answer?.received === \"number\" ? answer.received : MAX + 1) });", "", VA, "GW57"),
  ("GW58 the cap's 409 said as a failure", A, "  if (cap !== undefined) return stop(409, \"cap\", { says: cap });", "", VA, "GW58"),
  ("GW61 reads that never stop", M, "      return;\n    }\n    window.setTimeout(() => void read(), POLL_MS);\n  };", "    }\n    window.setTimeout(() => void read(), POLL_MS);\n  };", PW, "GW61"),
]
only = sys.argv[1:]
out = []
for label, path, old, new, (kind, spec), grep in PLANTS:
    if only and not any(label.startswith(o) for o in only):
        continue
    f = CORE / path
    text = f.read_text()
    assert text.count(old) == 1, (label, old)
    f.write_text(text.replace(old, new, 1))
    try:
        if kind == 'vitest':
            inner = f'mkdir -p /tmp/plain; TMPDIR=/tmp/plain npm exec --workspace apps/pages -- vitest run {spec} -t "{grep}"'
        else:
            inner = f'npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts {spec} --grep "{grep}"'
        r = subprocess.run(['bash', '/home/ospreyflow_build/osprey-d246/d246_ns.sh', 'sh', '-c', inner], cwd=CORE, env={'REPO': '/home/ospreyflow_build/away-spine2', 'PATH': '/usr/bin:/bin', 'HOME': '/home/ospreyflow_build'}, capture_output=True, text=True)
        lines = [l.strip() for l in r.stdout.splitlines() if ('Tests ' in l) or (' passed' in l or ' failed' in l) and '✓' not in l and '✘' not in l and '×' not in l]
        out.append(f"{'RED' if r.returncode != 0 else 'GREEN (plant not caught)'}: {label}: {' / '.join(lines)[:200]}")
        print(out[-1], flush=True)
    finally:
        f.write_text(text)
pathlib.Path('/tmp/gg2f2/plants.out').write_text('\n'.join(out) + '\n')
