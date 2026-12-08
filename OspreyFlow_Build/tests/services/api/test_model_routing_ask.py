"""Ask's own model role (ADR-135 Amendment 16; the owner's R129; landing M step 2). Ask the case and Ask
to search route under `ask`: the local model is Ask's own; a hosted engine with no `ask` model serves
Ask with its `extraction` model; the default engine for Ask is extraction's unless `ask` names one;
and egress is decided as for extraction (ADR-135, ADR-136). The conductor's three red cases:

- Ask on the extraction model (today's default) routes exactly as extraction always has
  (`test_ask_on_the_extraction_model_routes_as_extraction_does`);
- Ask with a local model of its own reaches it, and extraction does not
  (`test_ask_with_its_own_local_model_reaches_it_and_extraction_does_not`);
- a hosted engine with no `ask` model serves Ask with its extraction model, and egress is decided as
  now (`test_a_hosted_engine_without_an_ask_model_serves_ask_with_its_extraction_model`).
"""

from __future__ import annotations

from collections.abc import Sequence

from schemas.domain import Handling
from schemas.model import ExtractionRequest, ExtractionResult
from services.api.config import DeploymentModels
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.model_routing import Engine, ModelRoutes, RoutedModel, routes_from_env

EXTRACTION, ASK, PROVIDER = "tiny:1", "micro:1", "openai/gpt-4o-mini"
STORE = InMemoryDatasetStore()
for dataset_id, egress in (("open", "any"), ("closed", "none")):
    STORE.add(Dataset(id=dataset_id, name=dataset_id, owning_unit="u", created_by="seed",
                      egress=egress, created_at="2026-11-01T00:00:00Z"))  # type: ignore[arg-type]  # fmt: skip


class _Inner:
    def __init__(self) -> None:
        self.models: list[str] = []

    async def extract(self, req: ExtractionRequest) -> ExtractionResult:
        self.models.append(req.model)
        return ExtractionResult(document_id=req.document_id, model=req.model, data={})


def _routed(
    inner: _Inner, *, ask: str | None, provider_ask: str | None = None
) -> RoutedModel:
    models = {"extraction": PROVIDER} | ({"ask": provider_ask} if provider_ask else {})
    openai = Engine(name="openai", label="OpenAI", models=models, key_present=True)  # type: ignore[arg-type]
    locals_ = {
        "extraction": EXTRACTION,
        "vision": None,
        "transcription": None,
        "embedding": None,
    }
    if ask is not None:
        locals_["ask"] = ask
    return RoutedModel(
        inner,  # type: ignore[arg-type]
        egress=STORE,
        routes=ModelRoutes(
            locals=locals_,  # type: ignore[arg-type]
            engines={"openai": openai},
            defaults={"extraction": "openai"},
            sendable=frozenset({"P"}),
        ),
    )


def _request(
    role: str, code: str, datasets: Sequence[str] = ("open",)
) -> ExtractionRequest:
    return ExtractionRequest(
        document_id="d", text="t", json_schema={}, model="asked:1", role=role,  # type: ignore[arg-type]
        handling=Handling(classification="OFFICIAL", handling_code=code, owning_unit="u", originator="u"),
        datasets=list(datasets),
    )  # fmt: skip


async def _reached(
    routed: RoutedModel,
    inner: _Inner,
    role: str,
    code: str,
    datasets: Sequence[str] = ("open",),
) -> str:
    before = len(inner.models)
    await routed.extract(_request(role, code, datasets))
    return inner.models[before]


async def test_ask_on_the_extraction_model_routes_as_extraction_does() -> None:
    inner = _Inner()
    routed = _routed(inner, ask=EXTRACTION)
    for code, datasets in (("P", ("open",)), ("C", ("open",)), ("P", ("closed",))):
        assert await _reached(routed, inner, "ask", code, datasets) == await _reached(
            routed, inner, "extraction", code, datasets
        )


async def test_ask_with_its_own_local_model_reaches_it_and_extraction_does_not() -> (
    None
):
    inner = _Inner()
    routed = _routed(inner, ask=ASK)
    assert await _reached(routed, inner, "ask", "C") == ASK
    assert await _reached(routed, inner, "extraction", "C") == EXTRACTION


async def test_a_hosted_engine_without_an_ask_model_serves_ask_with_its_extraction_model() -> (
    None
):
    inner = _Inner()
    routed = _routed(inner, ask=ASK)
    # Sendable, from a dataset that allows the engine: the engine's extraction model, as for extraction.
    assert await _reached(routed, inner, "ask", "P") == PROVIDER
    # Not sendable, or from a dataset that allows no engine: Ask's own local model, never the engine.
    assert await _reached(routed, inner, "ask", "C") == ASK
    assert await _reached(routed, inner, "ask", "P", ("closed",)) == ASK
    # An engine with an `ask` model of its own serves Ask with it.
    inner2 = _Inner()
    assert (
        await _reached(
            _routed(inner2, ask=ASK, provider_ask="openai/ask-model"),
            inner2,
            "ask",
            "P",
        )
        == "openai/ask-model"
    )


def test_the_conduit_reads_asks_model_and_an_engines_ask_route() -> None:
    environ = {
        "OSPREY_MODEL_ENGINES": '[{"name": "openai", "roles": {"extraction": "openai/x", "ask": "openai/y"}}]',
        "OSPREY_MODEL_KEY_PRESENT_OPENAI": "yes",
        "OSPREY_MODEL_DEFAULTS": '{"ask": "openai"}',
    }
    local = DeploymentModels(
        extraction=EXTRACTION, vision="v", transcription="t", embedding="e", ask=ASK
    )
    routes = routes_from_env(local, environ)
    assert routes.locals["ask"] == ASK  # type: ignore[index]
    assert routes.engines["openai"].models["ask"] == "openai/y"  # type: ignore[index]
    assert routes.defaults["ask"] == "openai"  # type: ignore[index]


def _with_defaults(inner: _Inner, defaults: dict[str, str], *, keyed: bool = True) -> RoutedModel:
    """Extraction's default a hosted engine; Ask's as `defaults` names it (review2's M1, 00:00)."""
    openai = Engine(name="openai", label="OpenAI", models={"extraction": PROVIDER}, key_present=True)  # type: ignore[arg-type]
    keyless = Engine(name="keyless", label="Keyless", models={"extraction": "keyless/x"}, key_present=keyed and False)  # type: ignore[arg-type]
    return RoutedModel(
        inner,  # type: ignore[arg-type]
        egress=STORE,
        routes=ModelRoutes(
            locals={"extraction": EXTRACTION, "ask": ASK, "vision": None, "transcription": None, "embedding": None},  # type: ignore[arg-type]
            engines={"openai": openai, "keyless": keyless},
            defaults={"extraction": "openai", **defaults},  # type: ignore[dict-item]
            sendable=frozenset({"P"}),
        ),
    )


async def test_an_explicit_local_default_for_ask_sends_nothing_out() -> None:
    """`models.defaults.ask: local` with extraction on a hosted engine: Ask stays on this deployment,
    even for sendable material from a dataset that allows the engine."""
    inner = _Inner()
    routed = _with_defaults(inner, {"ask": "local"})
    assert await _reached(routed, inner, "ask", "P") == ASK
    assert await _reached(routed, inner, "extraction", "P") == PROVIDER


async def test_an_ask_default_naming_an_unusable_engine_falls_back_to_local_never_another() -> None:
    """A named default that is missing, has no key, or no model for the role falls back to local, as
    every role's does; it never follows extraction's engine."""
    for named in ("keyless", "no-such-engine"):
        inner = _Inner()
        routed = _with_defaults(inner, {"ask": named})
        assert await _reached(routed, inner, "ask", "P") == ASK, named


async def test_only_an_absent_ask_default_follows_extractions() -> None:
    inner = _Inner()
    assert await _reached(_with_defaults(inner, {}), inner, "ask", "P") == PROVIDER
