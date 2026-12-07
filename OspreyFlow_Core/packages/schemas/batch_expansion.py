"""A batch expansion: the working-set cap's third choice, `promote_to_batch` (`06_DECISIONS.md`
ADR-151; `03_CONDUIT_MIDDLEWARE.md` §3.2 and §4).

The expansion the cap refused is sent again whole (`BatchExpansionInput`), run by the job worker
under the requester's own access, and either kept in its job's own record or refused with its
figures (ADR-151 Amendment 1; R146: no saved views in 0.7.5). It is never cut to fit (rule 2).
`BatchExpansion` is what the Glass is told, at submission and each time it asks: always a whole
sentence in `words`, the counts read as the reader is now, and nothing that names a node (rule 7).
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .domain import ExpandRequest

BatchState = Literal["queued", "running", "done", "refused", "failed"]

#: Why a batch saved nothing (ADR-151 decisions 3 and 5).
BatchRefusalCode = Literal[
    "too_many_nodes", "too_many_links", "found_nothing", "no_longer_an_editor", "took_too_long"
]


class BatchExpansionInput(BaseModel):
    """`POST /v1/investigations/{id}/batch-expansions`: the refused expansion's own body
    (`ExpandBody`). No name: no view is saved (R146)."""

    model_config = ConfigDict(extra="forbid")

    request: ExpandRequest
    justification: str | None = None


class BatchRefusal(BaseModel):
    """Why nothing was kept. For a result past the cap, the cap and the figure it would have
    been, so the analyst knows how far to narrow."""

    model_config = ConfigDict(extra="forbid")

    code: BatchRefusalCode
    cap_kind: Literal["nodes", "edges"] | None = None
    cap: int | None = Field(default=None, ge=0)
    would_be: int | None = Field(default=None, ge=0)


class BatchExpansion(BaseModel):
    """A batch expansion as its requester is told it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    state: BatchState
    #: Always a whole sentence: the stage while running, what was found, or why nothing was kept.
    words: str
    #: Done: the counts of the kept result the reader may see now.
    nodes: int | None = Field(default=None, ge=0)
    links: int | None = Field(default=None, ge=0)
    refusal: BatchRefusal | None = None


ALL_MODELS: tuple[type[BaseModel], ...] = (BatchExpansionInput, BatchRefusal, BatchExpansion)
