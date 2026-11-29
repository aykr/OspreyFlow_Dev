"""A whole-dataset load on the wire (slice IS6b1; ADR-141 Amendment 2 points 1 and 2 and
Amendment 4; `spec/09_INGEST_STUDIO.md` section 1.2, "The whole-dataset load").

A person starts a load of a dataset from a case: every pipeline of the dataset they can see, run
one at a time in the stored order, as them. The start names the number of the stored order the
person read, and its answer says only that the load is running and how it is known. Reading the
load back is the report's (slice IS6b2).
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DatasetLoadStart(BaseModel):
    """A start: the number of the stored run order the person read (0 when none is stored). It is
    required and a whole number, never a string or a flag, so a client that sends none cannot skip
    the check that the order has not moved on."""

    model_config = ConfigDict(extra="forbid")

    expected_order_version: int = Field(strict=True, ge=0)


class DatasetLoadStarted(BaseModel):
    """The start's answer: the load's identifier and that it is running, and nothing else (what it
    runs is the report's, read as the reader may see it)."""

    model_config = ConfigDict(extra="forbid")

    load_id: str
    status: Literal["running"] = "running"


ALL_MODELS: tuple[type[BaseModel], ...] = (DatasetLoadStart, DatasetLoadStarted)
