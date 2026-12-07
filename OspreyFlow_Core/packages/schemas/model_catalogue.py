"""The model catalogue (`06_DECISIONS.md` ADR-095 Amendments 3 and 4; the owner's R112 and R129):
the one list of the models a deployment may use, read from `model_catalogue.yaml` beside this
module, which ships in every image that copies `packages/`.

The reader is strict: a key nobody reads, an entry without its pin, size, publisher, origin or
licence, a model named twice, a job no model can do, a default naming a model that is not
catalogued or cannot do that job, or a retired name that is still a model or has no catalogued
successor is refused, so a mistake in the file fails the first thing that reads it rather than a
deployment. Everything else asks this module: the settings' checks
(`schemas.deployment.ModelsConfig`), the render's pull script and gateway list, the downloads step,
doctor and the Conduit.
"""

from __future__ import annotations

from functools import cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

#: The file, beside this module.
CATALOGUE_PATH = Path(__file__).resolve().with_name("model_catalogue.yaml")

#: What a model may be chosen for. `ask` is Ask the case and Ask to search; `conformance` is the
#: model port's proof, always pulled; `ci_pipeline` is CI's pipeline check alone, never pulled by a
#: deployment.
Job = Literal[
    "ask", "extraction", "vision", "embedding", "transcription", "conformance", "ci_pipeline"
]
JOBS: tuple[Job, ...] = (
    "ask",
    "extraction",
    "vision",
    "embedding",
    "transcription",
    "conformance",
    "ci_pipeline",
)
#: The jobs a deployment's `osprey.yaml` chooses a model for (`models.<job>`).
CHOSEN_JOBS: tuple[Job, ...] = ("ask", "extraction", "vision", "embedding", "transcription")


class Party(BaseModel):
    """A model's publisher or origin (ADR-154 decision 3): who, and the country they are seated
    in, an ISO 3166-1 alpha-2 code; null until it is read (the register says what to read)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(min_length=1)
    country: str | None = Field(pattern=r"^[A-Z]{2}$")


class CatalogueModel(BaseModel):
    """One permitted model (the file's header says what each field is)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(min_length=1)
    source: Literal["ollama", "huggingface"]
    digest: str = Field(pattern=r"^[0-9a-f]{12}$|^[0-9a-f]{40}$")
    download_bytes: int = Field(gt=0)
    publisher: Party
    origin: Party
    licence: str = Field(min_length=1)
    context_tokens: int | None = Field(default=None, gt=0)
    needs_gpu_gb: int | None = Field(default=None, gt=0)
    jobs: tuple[Job, ...] = Field(min_length=1)


class ModelCatalogue(BaseModel):
    """The whole file: the models, each job's default, and the defaults on an NVIDIA GPU."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    models: tuple[CatalogueModel, ...] = Field(min_length=1)
    defaults: dict[Job, str]
    gpu_defaults: dict[Job, str] = Field(default_factory=dict)
    #: ADR-095 Amendment 4: a model no longer shipped, by name, to its successor (a catalogued
    #: model). Never pulled or routed; a setting naming one reads as not named.
    retired: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _whole(self) -> ModelCatalogue:
        names = [model.name for model in self.models]
        twice = sorted({name for name in names if names.count(name) > 1})
        if twice:
            raise ValueError(f"the model catalogue names {', '.join(twice)} twice")
        for job in JOBS:
            if not any(job in model.jobs for model in self.models):
                raise ValueError(f"no model in the catalogue can do {job}")
            if job not in self.defaults:
                raise ValueError(f"the model catalogue gives {job} no default")
        for name, successor in self.retired.items():
            if self.get(name) is not None:
                raise ValueError(f"{name} is retired and still a model of the catalogue")
            if self.get(successor) is None:
                raise ValueError(
                    f"retired {name}'s successor {successor} is not in the model catalogue"
                )
        for table, defaults in (("defaults", self.defaults), ("gpu_defaults", self.gpu_defaults)):
            for job, name in defaults.items():
                problem = self.refusal(name, job)
                if problem:
                    raise ValueError(f"{table}.{job}: {problem}")
        return self

    def get(self, name: str) -> CatalogueModel | None:
        return next((model for model in self.models if model.name == name), None)

    def refusal(self, name: str, job: Job) -> str | None:
        """Why `name` cannot be chosen for `job`, in words, or None when it can."""
        model = self.get(name)
        if model is None:
            return f"{name} is not in the model catalogue"
        if job not in model.jobs:
            return f"{name} cannot do {job} (the model catalogue gives it {', '.join(model.jobs)})"
        return None

    def for_job(self, job: Job) -> tuple[CatalogueModel, ...]:
        return tuple(model for model in self.models if job in model.jobs)

    def pins(self, job: Job) -> dict[str, str]:
        """Each model that can do `job`, by name, to its pin."""
        return {model.name: model.digest for model in self.for_job(job)}


def read_catalogue(path: Path) -> ModelCatalogue:
    return ModelCatalogue.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


@cache
def load_catalogue() -> ModelCatalogue:
    """The shipped catalogue, read once."""
    return read_catalogue(CATALOGUE_PATH)
