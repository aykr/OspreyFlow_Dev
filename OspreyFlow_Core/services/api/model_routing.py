"""Which model each request reaches (`06_DECISIONS.md` ADR-135 decision 4, amending ADR-114
decision 11 and Amendment 6 point 4; `04_VAULT_BACKEND.md` §4: "egress is default-denied").

A deployment has its own (local) engine and may enable client providers (engines), each with its
models per role and its own key, which only the gateway reads. The administrator names each role's
default engine; an analyst may name another per request. **The route decides, in this order:**

1. a named engine the administrator did not enable, or one with no key (or no model for the role),
   is refused in words (`EngineRefused`) — nothing is sent;
2. material whose handling code is not sendable (`models.sendable_handling_codes`) runs on the
   local engine whatever was named, and is refused in words where there is no local model for the
   role (`ModelEgressRefused`). Material whose handling is not given is treated as not sendable, so
   a caller that forgets it can never cause egress; and naming a provider's model in a request is
   no way round the codes;
3. (ADR-136 decision 3) material any of whose datasets does not allow the engine runs on the local
   engine the same way, and is refused in words the same way. A dataset's egress is `none` (never
   to a hosted engine, the default), `contracted` (only to a provider marked `privacy_contract`) or
   `any`. Datasets not given, not found, or a router given no way to read egress, are `none`, so
   nothing leaves by omission;
4. otherwise it runs on the named engine, else the role's default (a default whose key is not
   present runs locally), else locally.

Every result says which engine and model produced it (`ExtractionResult.engine`, `.model`).

Each call is made inside `usage.calling(engine, job)` (ADR-135 Amendment 3): the gateway records
it under that engine and job, and a hosted engine's call goes with that engine's own key, whose
limits the gateway applies. A limit's refusal reaches the caller as `ModelLimitReached`, worded
with the engine's label.

Each call is also noted (`model_calls.note`) with the engine and model chosen for it and how it
ended, for the route that asked to record (SE8a): names only, and `None` for both where the call was
refused before an engine was chosen.

This wraps the model adapter, so every call the Conduit makes goes through it. The Conduit is told
the engines by `harness/render.py` (`OSPREY_MODEL_ENGINES`, `OSPREY_MODEL_DEFAULTS`,
`OSPREY_SENDABLE_HANDLING_CODES`) and whether each key is present by Compose
(`OSPREY_MODEL_KEY_PRESENT_<NAME>`, "yes" or empty) — never a key.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Literal, Protocol, cast

from adapters.model_litellm.errors import ModelEngineRefused, ModelLimitReached
from adapters.model_litellm.usage import calling
from ports.model import ModelPort
from schemas.admin import EngineStatus, ModelRoleStatus
from schemas.domain import Handling, Vector
from schemas.model import (
    ExtractionRequest,
    ExtractionResult,
    ImageAnalysis,
    ModelRoleName,
    OfferedEngine,
    TranscribeRequest,
    Transcript,
    VisionRequest,
)

from . import model_calls
from .config import DeploymentModels
from .datasets import Dataset

Role = Literal["extraction", "vision", "transcription", "embedding", "ask"]
#: The roles shown and offered (Admin, the system status, the analyst's choice).
ROLES: tuple[ModelRoleName, ...] = ("extraction", "vision", "transcription", "embedding")
#: ADR-135 Amendment 16: Ask the case's and Ask to search's role. It has its own local model; a
#: hosted engine with no `ask` model serves it with its `extraction` model; its default engine is
#: extraction's unless `ask` names one. Read from what the renderer wrote with the shown roles.
ASK: Role = "ask"
_READ_ROLES: tuple[Role, ...] = (*ROLES, ASK)
#: The roles a route serves: the shown roles and Ask (Amendment 16). Every routing path keeps these;
#: a view may show `ROLES` alone (ADR-135 Amendment 17, review2's M1 of step 4).
ROUTED_ROLES = _READ_ROLES
#: ADR-135 Amendment 18: the roles shown and offered, Ask among them. `ROLES` stays the four jobs
#: routing has always iterated.
SHOWN_ROLES: tuple[ModelRoleName, ...] = (
    "extraction",
    "ask",
    "vision",
    "transcription",
    "embedding",
)


def _default_shown(routes: ModelRoutes, role: Role) -> str:
    """The engine a shown role's default names: as configured for the four jobs, as the status
    always showed them; for Ask, where it really goes (its own default, else extraction's,
    Amendment 16)."""
    return routes.default_for(role) if role == ASK else routes.defaults.get(role, LOCAL)


def hosted_model(engine: Engine, role: Role) -> str | None:
    """The model `engine` serves `role` with: its own for the role, and for `ask` its extraction
    model where it names none for Ask (Amendment 16)."""
    named = engine.models.get(role)
    if named is None and role == ASK:
        return engine.models.get("extraction")
    return named


#: The deployment's own engine (ADR-135 decision 1).
LOCAL = "local"
LOCAL_LABEL = "This deployment's own model"


class ModelEgressRefused(Exception):
    """Material the deployment may not send, for a role with no local model to run it on."""


class EngineRefused(Exception):
    """A request named an engine it may not use: not enabled, with no key, or with no model for the
    role. The words say which, and nothing was sent."""


@dataclass(frozen=True)
class Engine:
    """An enabled client provider as the Conduit knows it: never its key, only whether it has
    one."""

    name: str
    label: str
    #: Each role it has a model for, as the gateway names it (`provider/model`).
    models: Mapping[Role, str]
    key_present: bool
    #: ADR-136 decision 1: the organisation holds a data-processing agreement covering this key.
    privacy_contract: bool = False
    contract_reference: str | None = None
    #: The period of its token budget, if one is set (ADR-135 Amendment 3), for the words a person
    #: sees when it is used up.
    budget_period: str | None = None


class DatasetEgressReader(Protocol):
    """Where the routing reads each dataset's egress (`datasets.DatasetStore` is one). A dataset
    missing from the answer is `none`."""

    async def egress_of(self, dataset_ids: Sequence[str]) -> Mapping[str, Dataset]: ...


def dataset_refusal(
    engine: Engine, datasets: Sequence[str] | None, held: Mapping[str, Dataset]
) -> str | None:
    """Why `engine` may not be sent material from `datasets` (ADR-136 decision 3), in words; `None`
    when every dataset allows it. Not known is `none`: no datasets, or one `held` does not have."""
    if not datasets:
        return (
            f"the datasets this material comes from are not known, so it is not sent to "
            f"{engine.label}"
        )
    none: list[str] = []
    contracted: list[str] = []
    for dataset_id in dict.fromkeys(datasets):
        dataset = held.get(dataset_id)
        egress = dataset.egress if dataset is not None else "none"
        name = f"“{dataset.name}”" if dataset is not None else "a dataset not known here"
        if egress == "any" or (egress == "contracted" and engine.privacy_contract):
            continue
        refused = contracted if egress == "contracted" else none
        # Each name once: a case's analyst layer is named as the dataset it takes its egress from
        # (`datasets.as_its_case`, ADR-143), which is named beside it.
        if name not in refused:
            refused.append(name)
    if none:
        return (
            f"{_names(none)} {'is' if len(none) == 1 else 'are'} set to egress none, never sent "
            f"to a hosted engine such as {engine.label}"
        )
    if contracted:
        return (
            f"{_names(contracted)} may go only to a provider under a privacy contract, and "
            f"{engine.label} has none on this deployment"
        )
    return None


def _names(names: Sequence[str]) -> str:
    listed = list(names)
    return listed[0] if len(listed) == 1 else f"{', '.join(listed[:-1])} and {listed[-1]}"


@dataclass(frozen=True)
class ModelRoutes:
    #: The deployment's own model for each role; `None` where it has none.
    locals: Mapping[Role, str | None]
    engines: Mapping[str, Engine] = field(default_factory=dict)
    #: Each role's default engine as `osprey.yaml` names it; a role not here is `local`.
    defaults: Mapping[Role, str] = field(default_factory=dict)
    sendable: frozenset[str] = frozenset()

    def default_for(self, role: Role) -> str:
        """The engine a request for `role` that names none runs on: the named default, unless it
        has no key or no model for the role, then `local`."""
        # Amendment 16: only an absent `ask` default follows extraction's. A named one, `local`
        # included, is honoured; one that is missing, has no key or no model falls back to local,
        # as every role's does, never to another engine (review2's M1, 7 December 2026).
        if role == ASK and ASK not in self.defaults:
            return self.default_for("extraction")
        named = self.defaults.get(role, LOCAL)
        engine = self.engines.get(named)
        if engine is None or not engine.key_present or hosted_model(engine, role) is None:
            return LOCAL
        return named

    def offered(
        self,
        case_datasets: Sequence[str] | None = None,
        held: Mapping[str, Dataset] | None = None,
    ) -> list[OfferedEngine]:
        """What an analyst may choose (ADR-135 decision 5): the local engine, where the deployment
        has a local model, and each enabled engine that has a key, with its contract mark. Given a
        case's datasets (ADR-136 decision 3), an engine the case's data may not reach is listed
        unavailable, with the reason in words; the local engine is always available."""
        out: list[OfferedEngine] = []
        local_roles = [r for r in SHOWN_ROLES if self.locals.get(r)]
        if local_roles:
            out.append(
                OfferedEngine(
                    name=LOCAL,
                    label=LOCAL_LABEL,
                    roles=local_roles,
                    default_for=[r for r in SHOWN_ROLES if self.default_for(r) == LOCAL],
                )
            )
        for engine in self.engines.values():
            if engine.key_present:
                reason = (
                    self.case_refusal(engine, case_datasets, held or {})
                    if case_datasets is not None
                    else None
                )
                out.append(
                    OfferedEngine(
                        name=engine.name,
                        label=engine.label,
                        # Ask as its own role (Amendment 18, review2's S2): where the engine
                        # serves it, with its own Ask model or its extraction model.
                        roles=[r for r in SHOWN_ROLES if hosted_model(engine, r) is not None],
                        default_for=[r for r in SHOWN_ROLES if self.default_for(r) == engine.name],
                        privacy_contract=engine.privacy_contract,
                        available=reason is None,
                        reason=reason,
                    )
                )
        return out

    def case_refusal(
        self, engine: Engine, case_datasets: Sequence[str], held: Mapping[str, Dataset]
    ) -> str | None:
        """Why nothing of a case reading `case_datasets` may reach `engine`, as a sentence; `None`
        when its data may (each request is still decided by its own handling code)."""
        if not self.sendable:
            return (
                "Not available: no handling code on this deployment may be sent to a hosted "
                "engine, so everything runs on this deployment's own model."
            )
        why = dataset_refusal(engine, case_datasets, held)
        if why is None:
            return None
        return f"Not available for this case: {why}."


@dataclass(frozen=True)
class Choice:
    engine: str
    model: str


class RoutedModel:
    def __init__(
        self,
        inner: ModelPort,
        *,
        routes: ModelRoutes,
        egress: DatasetEgressReader | None = None,
    ) -> None:
        self._inner = inner
        self._routes = routes
        #: ADR-136: where each dataset's egress is read. With none, every dataset is `none`.
        self._egress = egress

    @property
    def routes(self) -> ModelRoutes:
        source = getattr(self, "_source", None)
        if source is not None:
            self._routes = source()
        return self._routes

    def set_routes(self, routes: ModelRoutes) -> None:
        """ADR-135 Amendment 2: *Admin › Models* changes the engines while the Conduit runs; the
        next request is routed by them, with no restart."""
        self._routes = routes

    def follow(self, source: Callable[[], ModelRoutes]) -> None:
        """Read the routes from `source` at each request, so a change another Conduit replica made
        (through the shared models file) is followed too."""
        self._source = source

    async def held(self, datasets: Sequence[str] | None) -> Mapping[str, Dataset]:
        """Each of `datasets` this router can read the egress of; the rest are `none`."""
        if not datasets or self._egress is None:
            return {}
        return await self._egress.egress_of(list(dict.fromkeys(datasets)))

    def choose(
        self,
        role: Role,
        asked: str,
        handling: Handling | None,
        engine: str | None = None,
        datasets: Sequence[str] | None = None,
        held: Mapping[str, Dataset] | None = None,
    ) -> Choice:
        """The engine and model a request for `role` reaches. `asked` is used only where the
        deployment's local model for the role is not known. `datasets` are those the material comes
        from, and `held` their egress as `held()` read it (ADR-136)."""
        routes = self.routes
        # The role as the words say it: Ask's refusals name the extraction model while Ask runs on
        # it, as they always have, and "Ask" once Ask has a model of its own (Amendment 16).
        said: str = role
        if role == ASK:
            own = routes.locals.get(ASK) if ASK in routes.locals else None
            said = "Ask" if own and own != routes.locals.get("extraction") else "extraction"
        if engine is not None and engine != LOCAL:
            named = routes.engines.get(engine)
            if named is None:
                choices = ", ".join([LOCAL, *(e.name for e in routes.engines.values())])
                raise EngineRefused(
                    f"{engine} is not an engine this deployment enabled; the engines are: "
                    f"{choices}."
                )
            if not named.key_present:
                raise EngineRefused(
                    f"{named.label} has no key on this deployment, so it is not offered. An "
                    "administrator sets one with ospreyflow models key."
                )
            if hosted_model(named, role) is None:
                raise EngineRefused(f"{named.label} has no {said} model on this deployment.")
        target = engine if engine is not None else routes.default_for(role)
        if role == ASK:
            # Ask's own local model where one is known, else extraction's; a role known to have
            # no local model (`None`) stays without one, as for extraction.
            known = ASK if ASK in routes.locals else "extraction"
            local = routes.locals[known] if known in routes.locals else asked
        else:
            local = routes.locals[role] if role in routes.locals else asked
        sendable = handling is not None and handling.handling_code in routes.sendable
        refused_by_dataset: str | None = None
        if target != LOCAL and sendable:
            hosted = routes.engines[target]
            refused_by_dataset = dataset_refusal(hosted, datasets, held or {})
            if refused_by_dataset is None:
                return Choice(target, hosted_model(hosted, role) or "")
        if local:
            return Choice(LOCAL, local)
        if target == LOCAL:
            raise EngineRefused(f"This deployment has no local {said} model.")
        if refused_by_dataset is not None:
            raise ModelEgressRefused(
                f"The {said} model is {routes.engines[target].label}, and {refused_by_dataset}; "
                f"this deployment has no local {said} model to use instead."
            )
        code = handling.handling_code if handling is not None else "not given"
        what = (
            f"material with handling code {code}"
            if handling is not None
            else "material whose handling is not given"
        )
        raise ModelEgressRefused(
            f"The {said} model is a hosted provider, and {what} may not be sent to it; "
            f"this deployment has no local {said} model to use instead."
        )

    async def decide(
        self,
        role: Role,
        asked: str,
        handling: Handling | None,
        engine: str | None = None,
        datasets: Sequence[str] | None = None,
    ) -> Choice:
        """`choose`, with the datasets' egress read first."""
        return self.choose(role, asked, handling, engine, datasets, await self.held(datasets))

    def _label(self, engine: str) -> str:
        named = self.routes.engines.get(engine)
        return named.label if named is not None else LOCAL_LABEL

    def _limit_words(self, hit: ModelLimitReached, engine: str) -> ModelLimitReached:
        named = self.routes.engines.get(engine)
        if named is None:
            return hit.for_engine(LOCAL_LABEL)
        return hit.for_engine(named.label, named.budget_period)

    async def _decided(
        self,
        job: str,
        role: Role,
        asked: str,
        handling: Handling | None,
        engine: str | None,
        datasets: Sequence[str] | None,
    ) -> Choice:
        """`decide`, noting a call refused, failed or cancelled before an engine was chosen."""
        try:
            return await self.decide(role, asked, handling, engine, datasets)
        except (EngineRefused, ModelEgressRefused):
            model_calls.note(model_calls.ModelCall(job, None, None, "refused"))
            raise
        except asyncio.CancelledError:
            model_calls.note(model_calls.ModelCall(job, None, None, "interrupted"))
            raise
        except Exception:
            model_calls.note(model_calls.ModelCall(job, None, None, "errored"))
            raise

    @contextmanager
    def _noted(self, job: str, engine: str, model: str | None) -> Iterator[None]:
        """Notes the call made inside as `engine` and `model` (the routing's choice), and how it
        ended: a refusal by the engine or its limit is `refused`, a cancel `interrupted`, any other
        failure `errored`. Only the outcome's name is kept, never the failure's words."""
        try:
            yield
        except (ModelLimitReached, ModelEngineRefused):
            model_calls.note(model_calls.ModelCall(job, engine, model, "refused"))
            raise
        except asyncio.CancelledError:
            model_calls.note(model_calls.ModelCall(job, engine, model, "interrupted"))
            raise
        except Exception:
            model_calls.note(model_calls.ModelCall(job, engine, model, "errored"))
            raise
        model_calls.note(model_calls.ModelCall(job, engine, model, "answered"))

    async def extract(self, req: ExtractionRequest) -> ExtractionResult:
        choice = await self._decided(
            model_calls.EXTRACT, req.role, req.model, req.handling, req.engine, req.datasets
        )
        with self._noted(model_calls.EXTRACT, choice.engine, choice.model):
            try:
                with calling(choice.engine, "extraction"):
                    result = await self._inner.extract(
                        req.model_copy(update={"model": choice.model})
                    )
            except ModelLimitReached as hit:
                raise self._limit_words(hit, choice.engine) from None
            except ModelEngineRefused as refused:
                raise refused.for_engine(self._label(choice.engine)) from None
        return result.model_copy(update={"engine": choice.engine})

    async def transcribe(self, req: TranscribeRequest) -> Transcript:
        choice = await self._decided(
            "transcribe", "transcription", req.model, req.handling, None, req.datasets
        )
        with self._noted("transcribe", choice.engine, choice.model):
            try:
                with calling(choice.engine, "transcription"):
                    return await self._inner.transcribe(
                        req.model_copy(update={"model": choice.model})
                    )
            except ModelLimitReached as hit:
                raise self._limit_words(hit, choice.engine) from None

    async def describe_image(self, req: VisionRequest) -> ImageAnalysis:
        choice = await self._decided(
            "describe", "vision", req.model, req.handling, None, req.datasets
        )
        with self._noted("describe", choice.engine, choice.model):
            try:
                with calling(choice.engine, "vision"):
                    return await self._inner.describe_image(
                        req.model_copy(update={"model": choice.model})
                    )
            except ModelLimitReached as hit:
                raise self._limit_words(hit, choice.engine) from None
            except ModelEngineRefused as refused:
                raise refused.for_engine(self._label(choice.engine)) from None

    async def embed(self, texts: Sequence[str]) -> list[Vector]:
        """Embeddings carry no handling here, so they never leave: always the local model (the
        adapter's own), whatever the provider names."""
        with self._noted("embed", LOCAL, self.routes.locals.get("embedding")):
            with calling(LOCAL, "embedding"):
                return await self._inner.embed(texts)


def _json(environ: Mapping[str, str], name: str, empty: object) -> object:
    text = environ.get(name, "").strip()
    return json.loads(text) if text else empty


def routes_from_env(local: DeploymentModels, environ: Mapping[str, str]) -> ModelRoutes:
    """Each role's local model, the enabled engines with whether each key is present, each role's
    default, and the sendable codes — as `harness/render.py` and Compose wrote them."""
    locals_: dict[Role, str | None] = {
        "extraction": local.extraction,
        "vision": local.vision,
        "transcription": local.transcription,
        "embedding": local.embedding,
        # Amendment 16: Ask's own model; where none was written, the extraction model.
        "ask": local.ask or local.extraction,
    }
    engines: dict[str, Engine] = {}
    for raw in cast(list[dict[str, object]], _json(environ, "OSPREY_MODEL_ENGINES", [])):
        name = str(raw["name"])
        models = cast(dict[str, str], raw.get("roles") or {})
        reference = raw.get("contract_reference")
        engines[name] = Engine(
            name=name,
            label=str(raw.get("label") or name),
            models={r: m for r, m in models.items() if r in _READ_ROLES},
            # ADR-135 Amendment 4: an engine signed in by the gateway's own IAM role has no key.
            key_present=raw.get("auth") == "iam_role"
            or environ.get(f"OSPREY_MODEL_KEY_PRESENT_{name.upper()}", "") == "yes",
            # ADR-136: only a literal `true` marks a contract; anything else is none.
            privacy_contract=raw.get("privacy_contract") is True,
            contract_reference=str(reference) if reference else None,
        )
    named = cast(dict[str, str], _json(environ, "OSPREY_MODEL_DEFAULTS", {}))
    defaults: dict[Role, str] = {r: e for r, e in named.items() if r in _READ_ROLES}
    codes = frozenset(
        c.strip() for c in environ.get("OSPREY_SENDABLE_HANDLING_CODES", "").split(",") if c.strip()
    )
    return ModelRoutes(locals=locals_, engines=engines, defaults=defaults, sendable=codes)


def what_leaves(routes: ModelRoutes) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    """What may leave (ADR-135 decision 5, Amendment 18): each engine with a key, for the shown
    roles it serves (embeddings never leave): "is sent" where it is the role's default as the router
    reads it (`default_for`), "may be sent" where an analyst may name it.
    `test_model_admin_catalogue.py` holds both to `RoutedModel.choose` (review2's S1 of step 5b)."""
    sent: dict[str, list[str]] = {}
    may: dict[str, list[str]] = {}
    for e in routes.engines.values():
        if not e.key_present:
            continue
        # Ask's material is named wherever it goes (Amendment 18, review2's S1).
        for role in SHOWN_ROLES:
            if role == "embedding" or hosted_model(e, role) is None:
                continue
            target = sent if routes.default_for(role) == e.name else may
            target.setdefault(e.name, []).append(role)
    return sent, may


def model_status(
    routes: ModelRoutes,
) -> tuple[list[ModelRoleStatus], list[EngineStatus], str | None]:
    """Each role's model and where it runs, each engine with its defaults and whether its key is
    present, and the notice the Admin area shows when case content leaves the deployment (ADR-114
    decision 11, ADR-135 decision 5). Built from names only — no key reaches it."""
    statuses: list[ModelRoleStatus] = []
    for role in SHOWN_ROLES:
        if role not in routes.locals:
            continue
        local = routes.locals[role]
        engine = routes.default_for(role)
        if engine != LOCAL:
            # Ask's own model at its engine, or the extraction model it serves Ask with.
            model = hosted_model(routes.engines[engine], role) or "none"
            statuses.append(
                ModelRoleStatus(role=role, model=model, runs_at=engine, local_model=local)
            )
        else:
            statuses.append(
                ModelRoleStatus(
                    role=role, model=local or "none", runs_at="this deployment", local_model=local
                )
            )
    engines = [
        EngineStatus(
            name=LOCAL,
            label=LOCAL_LABEL,
            models={r: m for r in SHOWN_ROLES if (m := routes.locals.get(r))},
            default_for=[r for r in SHOWN_ROLES if _default_shown(routes, r) == LOCAL],
            key_present=True,
        ),
        *(
            EngineStatus(
                name=e.name,
                label=e.label,
                # The shown roles, Ask's the model the engine serves it with (Amendment 18).
                models={r: m for r in SHOWN_ROLES if (m := hosted_model(e, r))},
                default_for=[r for r in SHOWN_ROLES if _default_shown(routes, r) == e.name],
                key_present=e.key_present,
                privacy_contract=e.privacy_contract,
                contract_reference=e.contract_reference,
            )
            for e in routes.engines.values()
        ),
    ]
    sent, may = what_leaves(routes)
    if not sent and not may:
        return statuses, engines, None
    codes = ", ".join(sorted(routes.sendable)) or "none"
    plural = "s" if len(routes.sendable) > 1 else ""

    def where(found: dict[str, list[str]]) -> str:
        return "; ".join(f"to {p} for {' and '.join(rs)}" for p, rs in found.items())

    parts = []
    if sent:
        parts.append(f"is sent {where(sent)}")
    if may:
        parts.append(f"may be sent {where(may)} when an analyst chooses it")
    notice = (
        f"Case content with handling code{plural} {codes} {', and '.join(parts)}, but only from "
        "a dataset whose egress allows it (Admin, Datasets; every dataset is none until an "
        "administrator changes it). Anything else runs on this deployment's own models."
    )
    return statuses, engines, notice
