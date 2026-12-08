"""`ModelPort` domain types — `spec/00_ARCHITECTURE.md` §2.4.

Real types replacing `_pending_port_placeholders`'s stand-ins once each pair's own stage registers
an adapter that implements it — `ExtractionRequest`/`ExtractionResult` in Stage 1,
`TranscribeRequest`/`Transcript`/`VisionRequest`/`ImageAnalysis` in Stage 2 — see
`tests/schemas/test_placeholder_lifecycle.py`.

`ExtractionRequest.json_schema`/`VisionRequest.json_schema` are caller-supplied, not generated
here. ADR-005: the actual requirement is "send a document and a JSON Schema, get conforming
structured output" — a direct `ModelPort` call, not a framework that owns schema generation. The
Ingest Studio's extraction profile (`09_INGEST_STUDIO.md` §4, Stage 6) is what builds a schema from
the ontology's POLE-class checklist; nothing here assumes what one looks like beyond "a JSON Schema
object", so `extract()`/`describe_image()`'s results carry no per-element span/confidence shape of
their own — that shape is Stage 6's schema to design, and `.data` is simply whatever the caller's
schema said it should be.

`Transcript` is not schema-constrained the same way — a transcription's shape is fixed (segments,
word timings), not caller-chosen, so it gets concrete fields instead of a `data: dict`.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel

from schemas.domain import DocumentId, Handling


class ExtractionRequest(BaseModel):
    document_id: DocumentId
    text: str
    #: A JSON Schema object. `extract()` uses it for constrained decoding — the model's output is
    #: guaranteed to validate against it, not merely asked to. Named `json_schema`, not `schema`,
    #: since the latter shadows `BaseModel`'s own method of that name.
    json_schema: dict[str, Any]
    #: Which model to route to, e.g. `"granite4:1b"` — the LiteLLM proxy resolves this
    #: name to a backend (`06_DECISIONS.md` ADR-020 pins the one the conformance suite runs
    #: against; a deployment's own `osprey.yaml` may point extraction at a larger model instead).
    model: str
    #: ADR-114 Amendment 6: the handling of what is sent. A client's own provider is used only when
    #: its handling code is sendable; `None` is treated as not sendable (`services/api/
    #: model_routing.py`).
    handling: Handling | None = None
    #: ADR-135 decision 4: the engine an analyst named for this request (`local` or an enabled
    #: provider's name); `None` is the role's default. The route decides: a named engine that is not
    #: enabled or has no key is refused, and unsendable material runs locally whatever is named.
    engine: str | None = None
    #: ADR-136 decision 3: the datasets the material comes from. It is sent to a hosted engine only
    #: when every one of them allows that engine; `None` or empty is not known, and not known is
    #: `none` — nothing leaves by omission.
    datasets: list[str] | None = None
    #: ADR-135 Amendment 16 (R129): the role the request is routed under. Ask the case and Ask to
    #: search send `ask`, which has the deployment's Ask model and, on a hosted engine with no `ask`
    #: model, its extraction model; everything else is `extraction`.
    role: Literal["extraction", "ask"] = "extraction"


class ExtractionResult(BaseModel):
    document_id: DocumentId
    #: The model identifier and version that produced this result — carried onto
    #: `Provenance.extracted_by` (`01_DOMAIN_MODEL.md` §2.1) by whichever stage turns this into a
    #: graph write.
    model: str
    #: The schema-conforming structured output. Shape is whatever the request's `json_schema`
    #: declared.
    data: dict[str, Any]
    #: ADR-135 decision 4: the engine that produced it (`local` or a provider's name), set by the
    #: routing (`services/api/model_routing.py`); `None` from an adapter called directly.
    engine: str | None = None


#: The shown roles; Ask among them since ADR-135 Amendment 18.
ModelRoleName = Literal["extraction", "ask", "vision", "transcription", "embedding"]


class OfferedEngine(BaseModel):
    """An engine an analyst may choose (ADR-135 decision 5): the local engine, and each enabled
    provider that has a key. Nothing about the key is here, not even whether one exists."""

    #: `local`, or the provider's name — what a request sends as `engine`.
    name: str
    #: What the analyst sees, e.g. "Gemini".
    label: str
    #: The roles it has a model for; Ask the case and Ask to search use `extraction`.
    roles: list[ModelRoleName]
    #: The roles it is the default engine for.
    default_for: list[ModelRoleName]
    #: ADR-136 decision 1: whether the deployment's organisation holds a data-processing agreement
    #: with this provider ("under contract" / "no contract"). False for the local engine.
    privacy_contract: bool = False
    #: ADR-136 decision 3: whether the case's data may reach it. Always true for the local engine,
    #: and outside a case; within a case, false when a dataset's egress does not allow it.
    available: bool = True
    #: Why it is not available, in words; `None` when it is.
    reason: str | None = None


class OfferedEngines(BaseModel):
    """`GET /v1/models/engines`, and `GET /v1/investigations/{id}/models/engines` (ADR-136), where
    an engine the case's data may not reach is listed unavailable, with the reason."""

    engines: list[OfferedEngine]


class TranscribeRequest(BaseModel):
    document_id: DocumentId
    audio: bytes
    #: BCP-47-ish language hint (e.g. `"en"`) or `None` to let the model detect it.
    language: str | None = None
    #: Speaker diarisation is not implemented yet, a disclosed gap — `transcribe()` raises
    #: `NotImplementedError` if this is `True`, rather than
    #: silently returning `TranscriptSegment.speaker = None` as if diarisation had run and found
    #: nothing.
    diarize: bool = False
    model: str
    #: ADR-114 Amendment 6: the handling of what is sent. A client's own provider is used only when
    #: its handling code is sendable; `None` is treated as not sendable (`services/api/
    #: model_routing.py`).
    handling: Handling | None = None
    #: ADR-136 decision 3: the datasets the material comes from. It is sent to a hosted engine only
    #: when every one of them allows that engine; `None` or empty is not known, and not known is
    #: `none` — nothing leaves by omission.
    datasets: list[str] | None = None


class TranscriptWord(BaseModel):
    start: float
    end: float
    text: str


class TranscriptSegment(BaseModel):
    start: float
    end: float
    text: str
    #: Always `None` until diarisation lands — never a guess.
    speaker: str | None = None
    words: list[TranscriptWord] = []


class Transcript(BaseModel):
    document_id: DocumentId
    model: str
    language: str
    segments: list[TranscriptSegment]


class VisionRequest(BaseModel):
    document_id: DocumentId
    image: bytes
    #: The instruction paired with the image — "describe the scene", "read any visible text",
    #: "list distinct objects" — `09_INGEST_STUDIO.md` §4's extraction-profile checkboxes (OCR,
    #: scene description, object detection) become this prompt plus `json_schema`'s shape; neither
    #: is generated here, same reasoning as `ExtractionRequest.json_schema` above.
    text: str
    json_schema: dict[str, Any]
    model: str
    #: ADR-114 Amendment 6: the handling of what is sent. A client's own provider is used only when
    #: its handling code is sendable; `None` is treated as not sendable (`services/api/
    #: model_routing.py`).
    handling: Handling | None = None
    #: ADR-136 decision 3: the datasets the material comes from. It is sent to a hosted engine only
    #: when every one of them allows that engine; `None` or empty is not known, and not known is
    #: `none` — nothing leaves by omission.
    datasets: list[str] | None = None


class ImageAnalysis(BaseModel):
    document_id: DocumentId
    model: str
    data: dict[str, Any]


ALL_MODELS: tuple[type[BaseModel], ...] = (
    ExtractionRequest,
    ExtractionResult,
    TranscribeRequest,
    TranscriptWord,
    TranscriptSegment,
    Transcript,
    VisionRequest,
    ImageAnalysis,
    OfferedEngine,
    OfferedEngines,
)
