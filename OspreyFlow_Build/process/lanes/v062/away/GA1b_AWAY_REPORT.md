# GA1b away report: asking a question on the case's GOV.UK Ask page, scripts off (29 November 2026, away build session)

Branch `away/GA1b`, from `origin/main` at `cb78fbec1` (GA1a is on main). Nothing was pushed or merged, and `main` is untouched.
Every test ran through `REPO=~/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. No decision record is needed, so there is no diff file. No Conduit
file changed: GA1a had already corrected `ASK_MODEL`'s comment (`packages/schemas/rights.py`), and its scenario test holds it.

## The front-proxy stop: not met

The brief's ruled stop was any timeout that cuts a request under 16 minutes. **None does, in any shape.** Every item was read,
and the two that could not be settled by reading were measured, as follows:

| Where | What is set | Cuts under 16 minutes? |
| --- | --- | --- |
| The workspace's nginx (`apps/workspace/nginx.conf.template:92-93`) | `proxy_read_timeout 1h`, `proxy_send_timeout 1h` | No (3,600 s) |
| The cloud ingress (`harness/cloud_platform/__init__.py:948-952`) | the same two, read from that file: 3,600 s | No |
| Helm (`deploy/helm/ospreyflow/values.yaml`) | `ingress.enabled: false` by default. When the cloud shape turns it on, its annotations are the harness's own (the row above). | No |
| Caddy, local and cluster shapes (`harness/site.py`, `PROXY_IMAGE = "caddy:2.11.4-alpine"`) | no timeout written | **No, measured.** This session has no web access, so the documentation could not be read. Instead the pinned binary was taken out of the account's own copy of the image (`docker image save`; no container made), run with a Caddyfile written as `render_caddyfile` writes one (admin off, `auto_https off`, one `reverse_proxy`) in front of an upstream that answers after 1,020 seconds, and asked with a client that has no timeout. Result: `after 1020 s: 200 "late answer"`. |
| The page service's Node server (`apps/pages/server/start.ts:129-132`) | `requestTimeout: 0`, `server.timeout = 0`; `headersTimeout` 66 s and `keepAliveTimeout` 65 s apply only to a browser's request headers and an idle connection | No |
| **The page service's own client of the Conduit (`server/conduit.ts`)** | Node's `fetch` (undici 6.29.1, Node 22.23.5) | **Yes, 300 s, whatever signal it is given.** Measured: a `fetch` given a 3,600-second signal, against a server that never answers, failed after **302 s** with `UND_ERR_HEADERS_TIMEOUT`. |

The last row is not a front proxy or a harness setting. It is the page service's own code, in the file this slice changes, so
it was fixed here and is not a stop. The ask's call is sent with `node:http` / `node:https`, with no agent and no timeout of its
own, as `forward.ts` already sends, and only its 16-minute signal ends it. AC32 holds this: during an ask, a stubbed `fetch`
sees no call to the questions route.

**Something of the owner's kind, found on the way (it was there before this slice, and this slice does not fix it):**
- Every other call the pages make through `conduitFor` still uses `fetch`. So each is bounded at 300 s for the answer's headers,
  not by `OSPREY_PAGES_UPSTREAM_TIMEOUT_SECONDS` (3,600 by default) as `config.ts` and `conduit.ts` say.
- No page read needs that long today, but the setting promises something the code does not do.
- The forwarder (`forward.ts`) uses `http.request` and is not affected.
- Whether to move every call off `fetch` is a separate change. It is listed here, and was not made.

## What was built

On GA1a's page, `/cases/ask?case=<id>`, a reader who holds `ask_model` and whose level on the case is Editor or Author is
offered a form after the conversation, titled "Ask a question". It has:
- the words "About: the whole case, searched with your question's words";
- a field, "Your question";
- the sentence "The model may take up to 15 minutes to answer. Keep this page open, and press Ask once.";
- two submit buttons, *Check what will be read* and *Ask*.

The form has no address of its own: it posts to the page's own address, so the case's id is still on the page only once, in the
link back to the case (GA1a's AC12).

- **Check what will be read** (`action=check`):
  - One `POST /v1/investigations/{id}/questions/will-read` of exactly `{"question", "read_from": "case"}`.
  - Then the page is drawn again, with what it would read above the form in the workspace's words: "Will read: …", the
    search's limits, "Will be answered by … (model)" or the refusal, and each engine that cannot answer with its reason. The
    question stays in the field.
- **Ask** (`action=ask`):
  - One `POST /v1/investigations/{id}/questions` of exactly the same two fields, sent with its own 16-minute signal
    (`MODEL_DEADLINE_MS`, imported from the shared package).
  - On 200, a `303` to the conversation. Nothing is read back on the post.
- **GET** now reads three routes, each once, in this order:
  - the conversation, which is the case's gate;
  - then `GET /v1/me/rights` and `GET /v1/investigations`, to decide whether to offer the form.
  - Rights or cases that cannot be read draw the conversation with no form, and the sentence "Whether you may ask a question in
    this case could not be read just now. Try again in a few minutes."
- **What a post is answered:**
  - A form that is not this one (another field, a field twice, another action): the 404 page, and nothing is asked.
  - An empty question, spaces alone, or over 2,000 characters (counted by code point, as the Conduit counts): the page again
    (422) with the GOV.UK error summary linking to the field, the words kept, and nothing sent.
  - The routes' 403 (the right, or the level): "You cannot ask questions in this case" (403).
  - The route's 404 (no level, another unit, no such case): the 404 page.
  - A body with the Conduit's own `error` and `detail` (an engine refused or at its bound, material that may not leave,
    nothing to read, a limit reached): the error summary in those words, at the Conduit's status, the question kept.
  - Any other 4xx: the page again (422) in its own words ("Your question could not be asked as it is. Nothing was sent to the
    model.").
  - No answer, or a fault with no words: 502, "No answer came back from the server, so your question may or may not have been
    asked. Look at the case's conversation before you ask it again.", with a link to the conversation.
  - The ask's own 16 minutes passed: 504, with `MODEL_DEADLINE_WORDS` and the link.
  - A check with no answer: 502, "… Nothing was sent to the model."
  - Any 401: the Studio's words, to sign in again.
- **`server/app.ts`: the page forms' parser now takes 32 kB, not 16 kB.**
  - A 2,000-character question of four-byte characters is 24,000 bytes once a form encodes it. At 16 kB the page service
    refused it with a 413, though the Conduit takes it.
  - AC21 posts one and requires it to be sent. It was red at 16 kB: `expected 413 to be 303`.

## Built to (a), for the owner to confirm

- Q1 (a): the whole case only (`read_from: "case"`, always sent).
- Q2 (a): two buttons, and a reader may ask without checking.
- Q4 (a): the role's default engine.
- Q6 (a): the Conduit's own words for a refusal.
- Q7 (a): one ask per post, with no one-time token. A second press while the first waits is the browser's own second request;
  the words say to press Ask once.
- **Not in the brief, built the conservative way:**
  1. A question of spaces alone is refused on the page ("Enter your question"), though the route would take it. Nothing is sent.
  2. A *Check* with an empty question is refused the same way, though will-read takes one (`test_the_routes_refuse_in_the_fixtures_order`
     shows the route does). It is one rule for one field.
  3. A post that is not the form's (an unknown or repeated field) is the 404 page, as the cases page's forms are.
  4. The deadline page answers 504 and the not-asked page 502. A Conduit refusal with words keeps the Conduit's own status
     (for example 504 for the engine's bound, 429 for a limit), so the page's status says what the Conduit said.
  5. The Conduit's words for *Whole case* not being available ("… Choose Selected items or Everything on the graph.") name
     choices this page does not offer. They are shown as the Conduit wrote them, under (a) Q6. A deployment with no case
     search would show them.

## Red, then green

Red, at `558b93d6f` (tests, scenario rows and fixture; no product code):

```
cd OspreyFlow_Core && REPO=~/away-ask ~/osprey-d246/d246_ns.sh nice -n 19 \
  npm exec --workspace apps/pages -- vitest run test/govuk/ask-post.test.ts test/govuk/ask.test.ts
  → AC19-AC30, AC32 and AC33 failed (AC31, the fixture's own case, passed); GA1a's AC11 and AC17 failed. 16 failed.
REPO=~/away-ask ~/osprey-d246/d246_ns.sh nice -n 19 env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 \
  UV_PROJECT_ENVIRONMENT=$PWD/.venv uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py
  → 10 failed, 46 passed (the page module's methods, the sent census, and the plants that need the real inputs green)
```

Green, at `55df5ba21` and after (the same two commands): **42 passed** (vitest) and **56 passed** (pytest). Each case's planted
fault is in the test itself, at its call site, and each was seen red with its anchor present. Two plants more:
- **AK3, keyboard, the real template.** *Ask* given `tabindex="-1"` in `tree-govuk/ask.njk`:
  `Error: expect(locator).toBeFocused() failed … Received: inactive`. The template was then restored.
- **The page forms' 16 kB limit** (above): `expected 413 to be 303`.

The browser cases: `npm exec --workspace apps/pages -- playwright test -c test/govuk/playwright.config.ts keyboard/ask.spec.ts
scripts-off/ask.spec.ts` → **6 passed** (AK1-AK3, AO1-AO3).

The row's checks, run at `f8c0c8fb0` through the wrapper:
- `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs` and `ruff check .`: all pass.
- The row's Python list (route pins, page lists merge, the four GOV.UK scenarios, functions, tree parity, no-React, foundation,
  design gates, UI words, copy, pages setting): **895 passed**.
- `npm test --workspace apps/pages`: 1,289 passed, with **three failures, none of them this slice's**:
  - `test/server/assetsTraversal.test.ts` and `test/server/foundation.test.ts` (the traversal probes, `expected [] to include
    '..%2fsecret.txt'`) fail the same way on a clean `origin/main`. This was checked in a detached worktree at `cb78fbec1`,
    using this worktree's `node_modules`: `2 failed | 53 passed`.
  - `case-views.test.ts` CS61 timed out at 5 s under the full run's load. Run alone it passes, twice, in about 3.5 s. This slice
    does not touch it.
- A first full run also found the service's build failing on a fault of this slice's (`askFields`, TS2322). It was fixed in
  `f8c0c8fb0`, and `tsc -p tsconfig.build.json` now passes.

## Files touched

**A correction after the report:** `askServer.ts`, `keyboard/ask.spec.ts` and `scripts-off/ask.spec.ts` (AK3, AO3) were run green, and red with the plant above, before this report, but were left out of the commits by mistake. They are committed in `4d096435d`, the commit after the report.

- `OspreyFlow_Core/apps/pages/server/ask.ts`: the POST, the GET's two new reads, and the answers.
- `OspreyFlow_Core/apps/pages/server/views/askWords.ts`: `ASK_FORM_WORDS`, `SENT`, `WILL_CENSUS`, `askBody`, `mayAsk`,
  `askFields`, `questionProblems`, `conduitWords`, `willReadLines` and `ASK_DEADLINE_MS`.
- `OspreyFlow_Core/apps/pages/tree-govuk/ask.njk`: the form, the error summary, and the four new states.
- `OspreyFlow_Core/apps/pages/server/conduit.ts`: `Call.deadline`, `ConduitDeadline`, and the `node:http` path.
- `OspreyFlow_Core/apps/pages/server/app.ts`: the forms limit, 16 kB to 32 kB.
- `OspreyFlow_Core/apps/pages/server/types/glassShared.d.ts`: `MODEL_DEADLINE_MS` and `MODEL_DEADLINE_WORDS`, held to the
  package by `ASK_POST_STUB_CONFORMS_TO_THE_PACKAGE`.
- Tests:
  - `test/govuk/ask-post.test.ts` (new);
  - `test/govuk/askConduit.ts`: models both asking routes, the rights and the case list, and refuses in their order;
  - `test/govuk/askWorld.json`: a reader `engineer` (Editor, data engineer, no `ask_model`), and `asking`;
  - `test/govuk/askServer.ts`, `keyboard/ask.spec.ts` and `scripts-off/ask.spec.ts`: AK3 and AO3;
  - `test/govuk/ask.test.ts`: GA1a's AC1, AC3, AC6, AC11, AC13, AC17 and its structure plant. Each changed only where the
    Editor's form changes it: AC13, AC6 and the structure plant are now drawn for the Viewer, to whom the page is still
    read-only; AC11 names the three reads; AC17 names GET and POST.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py`:
  - ids AC1 to AC33, with the asking rows naming `ask-post.test.ts`;
  - the module's methods;
  - the sent census (`SENT_MODELS`, `WILL_MODELS`, `sent_census_problems`) and the asking prose;
  - the form's workspace sentences in `WORKSPACE_WORDS`;
  - **`post_answer` / `real_ask_refusals`**, which run the real `POST .../questions` and `.../will-read` up to and through their
    gates and the body's validation. Out of them come `test_the_fixtures_posts_are_the_real_routes`,
    `test_the_routes_refuse_in_the_fixtures_order` and `test_the_ask_fixture_check_fails_for_each_planted_fault`.
  - Also six new plants.
- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`:
  - Scenario AC's subsection "Asking a question, scripts off (slice GA1b)", with rows AC19 to AC33;
  - GA1a's prose and rows AC11, AC13 and AC17, changed only in the sentences the form makes untrue.
- `OspreyFlow_Core/apps/pages/FUNCTIONS.yaml`: the `ask-chat` row's scenario is AC1 to AC33. Its route stays empty, and it stays
  `planned`.

## Shared lists added to

`FUNCTIONS.yaml`'s `ask-chat` scenario ids. `routes.yaml` is unchanged (the same path). No other list was added to.

## Review as a stranger: gaps, and what could not be checked

Faults found in review and fixed before this report:
- the refusal helper's double render (awaiting it gave `undefined` either way);
- the 16 kB limit;
- three test anchors that could not fail: a heading's `id`, an escaped apostrophe, and the sign-out form matched first;
- supertest's lazy request in AC25.

What is not tested:
- **No real model, and no real Conduit stack.** The fixture's refusals, its answer's shape and its words for the engine's bound
  are held to the real routes and models. The successful path is not: a real ask needs a model, and this round has no stack.
- **The 16 minutes on a real clock.** AC25 fires the signal by hand, and AC32 shows the call outlives a 1-second upstream bound.
  The production signal is `AbortSignal.timeout(MODEL_DEADLINE_MS)`, which was not waited out.
- **The `https:` branch of the long call** is not exercised. Every fixture is plain HTTP.
- **A browser's double press** cannot be prevented with no script, and is not tested beyond the words.
- **Will-read's `limit_exceeded`, and other typed bodies with no `detail`,** fall to the page's own "could not be asked as it is"
  words. No route that this page calls is known to send them for the whole case.
