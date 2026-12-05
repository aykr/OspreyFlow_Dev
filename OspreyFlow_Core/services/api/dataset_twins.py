"""Load data's pipeline routes on a dataset, with no case (R90, R102; ADR-140 Amendment 25 draft,
decision 2).

Every pipeline route of a case, `/v1/investigations/{investigation_id}/ingest/…` and the dataset
map's load (`…/datasets/{dataset_id}/loads`), gets a dataset twin at `/v1/datasets/{dataset_id}/…`.
The twin is the same handler, asked the same checks, with the case's level check replaced by the
dataset's own gate (`require_studio_dataset`, which answers 404 to anyone the dataset is not for, as
for one that does not exist: rule 3). The handler is called with no case (`investigation=None`):
what it records as a case it records as none, a schedule it sets keeps none, and the checks it
offers are the deployment's alone (decisions 3 and 4).

Made from the case routes as they stand, so a route added to a case is twinned with no list to
keep, and `test_dataset_studio_routes.py` proves each twin asks its case route's checks behind the
dataset's gate.
"""

from __future__ import annotations

import inspect
from collections.abc import Callable, Sequence
from typing import Any, get_type_hints

from fastapi import FastAPI
from fastapi.params import Depends as DependsParam
from fastapi.routing import APIRoute

CASE = "/v1/investigations/{investigation_id}/"
DATASET = "/v1/datasets/{dataset_id}/"
#: Not Load data's: a document's extraction and its candidates are a case's own work, and held rows
#: are released from the case's Rules and alerts (ADR-140 Amendment 25 draft, question Q1).
NOT_LOAD_DATA = ("ingest/extract", "ingest/candidates", "/held-rows/")


def twin_path(path: str) -> str | None:
    """The dataset twin's path of a case route of Load data; `None` when not Load data's."""
    rest = path.removeprefix(CASE)
    if rest == path or any(x in path for x in NOT_LOAD_DATA):
        return None
    if rest.startswith("ingest/"):
        return DATASET + rest
    if rest == "datasets/{dataset_id}/loads":
        return DATASET + "loads"
    return None


def _twin_endpoint(endpoint: Callable[..., Any], gate: Any) -> Callable[..., Any]:
    """`endpoint` without its case parameter, behind `gate` as its `dataset_id`, with no case."""
    hints = get_type_hints(endpoint, include_extras=True)
    params = []
    for p in inspect.signature(endpoint).parameters.values():
        if p.name == "investigation":
            continue
        annotation = gate if p.name == "dataset_id" else hints.get(p.name, p.annotation)
        params.append(p.replace(kind=inspect.Parameter.KEYWORD_ONLY, annotation=annotation))
    keeps_dataset = any(p.name == "dataset_id" for p in params)
    # The gate first, so that nothing is read for a person the dataset is not for.
    params.sort(key=lambda p: p.name != "dataset_id")
    if not keeps_dataset:
        params.insert(
            0, inspect.Parameter("dataset_id", inspect.Parameter.KEYWORD_ONLY, annotation=gate)
        )

    async def twin(**kwargs: Any) -> Any:
        if not keeps_dataset:
            kwargs.pop("dataset_id")
        return await endpoint(investigation=None, **kwargs)

    twin.__signature__ = inspect.Signature(  # type: ignore[attr-defined]
        params, return_annotation=hints.get("return", inspect.Signature.empty)
    )
    twin.__name__ = f"{endpoint.__name__}_of_dataset"
    twin.__qualname__ = twin.__name__
    twin.__doc__ = endpoint.__doc__
    #: The handler a twin is: route-wide scans of the source (`test_export_ledger_completeness.py`)
    #: judge the twin as the handler it calls.
    twin.twin_of = endpoint  # type: ignore[attr-defined]
    return twin


def register_dataset_twins(
    app: FastAPI,
    *,
    gate: Any,
    instead: dict[Callable[..., Any], Callable[..., Any]],
) -> list[str]:
    """Adds each case pipeline route's dataset twin to `app`; answers the twins' paths. `gate` is
    the dataset's gate as a parameter annotation (`StudioDatasetDep`); `instead` maps a case-bound
    route dependency to the dataset's own (a case's composite and drawn refusal, to its own)."""
    made: list[str] = []
    cases = [r for r in app.routes if isinstance(r, APIRoute) and twin_path(r.path) is not None]
    for route in cases:
        path = twin_path(route.path)
        assert path is not None
        dependencies: Sequence[DependsParam] = [
            DependsParam(instead[d.dependency])  # type: ignore[index]
            if d.dependency in instead
            else d
            for d in route.dependencies
        ]
        app.add_api_route(
            path,
            _twin_endpoint(route.endpoint, gate),
            methods=sorted(route.methods),
            response_model=route.response_model,
            status_code=route.status_code,
            dependencies=list(dependencies),
            response_class=route.response_class,
            responses=route.responses,
            summary=route.summary,
            description=route.description,
            response_model_exclude_none=route.response_model_exclude_none,
            response_model_exclude_unset=route.response_model_exclude_unset,
            response_model_by_alias=route.response_model_by_alias,
            name=f"{route.name}_of_dataset",
        )
        made.append(f"{','.join(sorted(route.methods))} {path}")
    return made
