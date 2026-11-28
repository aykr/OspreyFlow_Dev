# CO3g: why `conformance-model` was red, and the measurements behind CI's model (28 November 2026)

## For the owner: two diffs, to be applied together

- **`CO3G_CI_MODEL.diff`** changes CI's job: its model and its setting.
- **`CO3G_ADR020_AMENDMENT.diff`** (ADR-020, Amendment 1; its reservation row; four lines in `03_CONDUIT_MIDDLEWARE.md` §5.2) says so in the spec. **It waits for the owner's approval.** With the first applied and not the second, ADR-020 says CI's job runs a model it no longer pulls.
- **What approving them gives up:** after both, no CI job fails a build on a drop in recall. `make golden-set`, run on a live stack, still holds the 0.5B pin to its baseline; the release records the deployment model's figure and has no floor.

## What the four runs' logs show

Read with `gh run view --job <id> --log` (read-only). The brief's reason, "the runner's CPU cannot run the ADR-020-pinned model in time", is not what the logs show.

| Commit | Job id | What failed | Test step |
| --- | --- | --- | --- |
| `5614900` | 140104556789 | recall test and end-to-end test, each at 900 s | 31 min 0 s |
| `95db737` | 140328419465 | recall test and end-to-end test, each at 900 s | 31 min 25 s |
| `023d2f9` | 140283766215 | recall test at 900 s; **the end-to-end test then passed, after about 12 minutes** | 27 min 53 s |
| `300e3fe` | 139954607932 | **no timeout**: the end-to-end test, `assert []` (three extractions, none with a located person) | 1 min 33 s |
| `b791648` (green) | 140950400323 | nothing; the recall test's 48 calls took 86.5 s, 1.8 s a call | 1 min 46 s |

The same runner and model answer in about two seconds, and sometimes one call runs for many minutes. Reproduced with the pinned model (`qwen2.5:0.5b-instruct`, manifest `a8b0c5157701`) on the golden set's own request: **4 of 23 attempts ran to a cap of 2,048 tokens** without ending. The product's client sends no `max_tokens`, so on CI nothing ends such an answer before the 900-second deadline. **Inference, not seen in a log:** the immediate second timeouts, and the 12-minute pass, are the next test waiting behind the abandoned answer. CI logs no token counts.

So a smaller model alone would not have fixed it: the smaller ones measured below ran away more often.

## How it was measured, and what that does not show

- A private Ollama **0.35.0** (CI pins **0.18.2**) on the Mac (Apple M3 Pro, arm64; GitHub's runner is x86), `num_gpu: 0`, `num_thread: 4`; `ollama ps` showed 100% CPU. **No container**: `~/.ospreyflow/no-local-stacks` is on.
- The product's own code made every request (`ModelLiteLLMAdapter.extract` and `run_extraction`), through a throwaway forwarder to Ollama's `/api/chat` in place of LiteLLM. The forwarder sent the cap as `num_predict` and the schema as `format`. That the real gateway does the same is shown separately, below.
- Other lanes were working: the 1-minute load was 21 at the median (35 at most) in the two finalists' run. Times are therefore inflated; counts of tokens, capped and empty answers do not depend on load.
- "Golden" is the golden set's and the witness-statement test's request. "End to end" is `run_extraction` with the `Person` profile, one extraction (the test allows three).

## The bound through the gateway CI runs

The route's `max_tokens` bounds nothing unless the gateway sends it on. Read and run for **the release behind CI's pin**, not LiteLLM's `main`.

- **The release:** `ghcr.io/berriai/litellm@sha256:d295634e…` holds **LiteLLM 1.101.0** (its `litellm-1.101.0.dist-info`). The digest is an index of amd64 and arm64. The **arm64** files were read, with `docker save`; CI pulls the amd64 image, whose files were not read.
- **The code:** `router.py`, `_acompletion`, builds each call as the route's parameters with the request's own laid over them (`{**litellm_params, …, **kwargs}`). `llms/ollama/chat/transformation.py`, `map_openai_params`, sets `num_predict` from `max_tokens` or `max_completion_tokens`, and `format` from a `json_schema` response format; `transform_request` sends what is left as Ollama's `options`.
- **The run:** `measure_gateway_cap.py` (its docstring has the command) ran PyPI's 1.101.0 as a proxy on the config CI's job mounts, with `api_base` alone changed to a stand-in engine, and asked it with the product's client. It captures nothing unless the five source files it names are byte for byte the image's; they were. The result is `tests/conformance/model_port/gateway_cap_capture.json`:

| Asked | What reached the engine, or happened |
| --- | --- |
| `smollm2:360m` (CI's route, `max_tokens: 1024`) | `options: {"num_predict": 1024}`; `format` the client's schema |
| `qwen2.5:0.5b-instruct` (the control: no bound on its route) | `options: {}` |
| `smollm2:360m`, the engine answering half an answer with `done_reason: "length"` | asked 3 times, then `ExtractionFailedError` |

- **What holds it:** `test_ci_model_setting.py` compares the capture with the gateway CI's job names, the two routes as the config has them, and the request the client sends today. If any moves, it is red until captured again. Where the job builds our own gateway (PL13b's CI patch, not yet applied), it compares the LiteLLM release that `deploy/litellm/Dockerfile` installs, 1.101.0 today; that image was not read or run here.
- **Not shown:** the image's own interpreter and other packages did not run, and no Ollama did. The screen below shows Ollama **0.35.0** stopping at `num_predict`; CI's **0.18.2** has not been run with it, so CI's first run under the diff is the first with the whole chain.

## The screen (20 asks of each request; cap 2,048)

"Capped/attempts" counts every attempt, the client's retries included. "Empty" is asks with no usable result.

| Model (licence Apache-2.0 for each candidate) | Golden: capped/attempts | End to end: capped/attempts | End to end: empty |
| --- | --- | --- | --- |
| `qwen2.5:0.5b-instruct` (today's) | 4/23 | 0/20 | 10/20 |
| `smollm:135m` (92 MB) | 22/41 | 32/45 | 0/20 |
| `smollm2:135m` (271 MB) | 13/31 | 10/29 | 1/20 |
| `smollm:360m` (229 MB) | 20/35 | 12/30 | 0/20 |
| `smollm2:360m` (726 MB) | 0/20 | 2/22 | 9/20 |
| `granite4:350m` (708 MB) | 1/21 | 0/20 | 9/20 |

## The two finalists (100 asks of each request; cap 1,024, the one proposed)

| | `smollm2:360m` | `granite4:350m` |
| --- | --- | --- |
| Golden: capped/attempts; asks failed; empty | 1/101; 0; 0 | 1/101; 0; 0 |
| End to end: capped/attempts; asks failed | 6/106; 0 | 0/100; 0 |
| End to end: empty | **16/100** | **46/100** |
| Three empty in a row, the test's red (from that rate, taking asks as independent) | about 0.4% | about 10% |
| Tokens a second, median, 4 CPU threads | 63 | 10 |

**Chosen: `smollm2:360m`.** Manifest `297281b699fc`; weights 725,553,792 bytes (F16); 1.1 GB loaded; Apache-2.0 by its own card and its manifest's licence layer (register row W9). It is larger on disk than today's pin (397 MB); the smaller candidates did not end their answers often enough to use.

## Answer time

- **Measured here** (4 CPU threads, no GPU, under that load), `smollm2:360m`, per attempt: median **0.72 s** for answers that ended (23.8 s at most, 650 tokens at most); an answer cut at 1,024 tokens took **14 to 42 s** (7 of 207).
- **Estimated for GitHub's runner**, not measured on it: today's pin took 0.5 s a golden call here (mean of 19 that ended) and at most 1.8 s there, so the runner is taken as 3.6 times slower: about **3 s** typical and about **150 s** for the slowest cut answer, against the 900 s deadline.

## The job's own tests against the real model

Under `OSPREY_CONFORMANCE_SETTING=ci`: the `extract` and `embed` cases of `test_suite.py` and the witness-statement test, **169 runs, 168 green**. In the one red, the model answered the witness statement with twelve blank strings, and the test refused it (1 such answer in 289 of that request's shape, about 0.35%). The test is unchanged: this is a flake that remains. The recall test was skipped with its reason. **Not run here:** the end-to-end test whole (it needs ArcadeDB; its extraction is the 100 asks above), and the two transcription cases (they need the speech server; unchanged).

So by these figures a run of the job still goes red on the model's account somewhat under 1 time in 100.
