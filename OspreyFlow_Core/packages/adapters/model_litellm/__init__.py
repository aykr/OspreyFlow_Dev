"""`ModelPort` over a LiteLLM proxy — `spec/00_ARCHITECTURE.md` §2.4."""

from __future__ import annotations

from schemas.model_catalogue import load_catalogue

#: ADR-095 Amendment 3: every model named below is the model catalogue's default for its job
#: (`schemas/model_catalogue.yaml`), pinned there; none is written here.
_CATALOGUE = load_catalogue()

#: The model the `ModelPort` conformance suite calls for `extract()` — `06_DECISIONS.md` ADR-020
#: pins the actual backing image/weights by digest in `deploy/compose/dev.yaml`; this is only the
#: logical name LiteLLM's own config routes to that backend. A deployment's `osprey.yaml` points
#: real extraction at whatever model it chooses — this name is conformance-only, never hardcoded
#: into a caller outside `tests/conformance`.
CONFORMANCE_MODEL = _CATALOGUE.defaults["conformance"]

#: The model CI's `conformance-model` job alone calls for the pipeline tests, under
#: `OSPREY_CONFORMANCE_SETTING=ci` (slice CO3g; the owner, 27 November 2026): it checks that the
#: pipeline works and says nothing of extraction quality. No deployment pulls or may choose it. The
#: gateway's route for it (`deploy/compose/litellm_config.yaml`) bounds its answer's length. The
#: licence register's row is held to this name and to the manifest id below, which CI's pull checks
#: (ADR-020's pull-then-verify).
CI_PIPELINE_MODEL = _CATALOGUE.defaults["ci_pipeline"]
CI_PIPELINE_MODEL_MANIFEST = _CATALOGUE.pins("ci_pipeline")[CI_PIPELINE_MODEL]

#: The model the conformance suite calls for `embed()` — a separate, much smaller model, since
#: embedding and extraction are different tasks with different backends even where both happen to
#: run on Ollama locally. Digest-pinned the same way, ADR-020.
CONFORMANCE_EMBED_MODEL = _CATALOGUE.defaults["embedding"]

#: The model the conformance suite calls for `transcribe()` — Phase 6 Stage 2. Served by a
#: faster-whisper-backed OpenAI-Whisper-compatible proxy (`deploy/compose/dev.yaml`'s `speaches`
#: service), pinned by Hugging Face commit sha rather than an Ollama manifest digest — Ollama
#: itself is not involved in this path (`06_DECISIONS.md` ADR-020's Stage 2 addendum).
CONFORMANCE_TRANSCRIBE_MODEL = _CATALOGUE.defaults["transcription"]

#: The model the conformance suite calls for `describe_image()` — Phase 6 Stage 2. Larger than the
#: text/embedding pins (a vision-language model has no smaller-still tier the way `all-minilm`
#: is for text embeddings), which is exactly why its own conformance job runs on a slower cadence
#: (`06_DECISIONS.md` ADR-020's Stage 2 addendum) rather than every PR.
CONFORMANCE_VISION_MODEL = _CATALOGUE.defaults["vision"]
