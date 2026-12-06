"""Generate TypeScript types from the shared Pydantic models.

Pydantic is the source of truth (``docs/CLAUDE.md`` conventions). Each model's
``model_json_schema()`` output is piped through ``json-schema-to-typescript``
(the ``json2ts`` CLI) to produce ``packages/schemas/generated/<Model>.ts``.

Run directly to regenerate: ``python3 packages/schemas/generate_ts.py``.
``make schemas-check`` uses this to prove the drift gate: it regenerates into a
temp directory and diffs against what is committed here.
"""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path

from pydantic import BaseModel

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from schemas.admin import ALL_MODELS as ADMIN_MODELS  # noqa: E402
from schemas.analytics import ALL_MODELS as ANALYTICS_MODELS  # noqa: E402
from schemas.appearance import ALL_MODELS as APPEARANCE_MODELS  # noqa: E402
from schemas.batch_expansion import ALL_MODELS as BATCH_EXPANSION_MODELS  # noqa: E402
from schemas.boards import ALL_MODELS as BOARD_MODELS  # noqa: E402
from schemas.case_views import ALL_MODELS as CASE_VIEW_MODELS  # noqa: E402
from schemas.compute import ALL_MODELS as COMPUTE_PORT_MODELS  # noqa: E402
from schemas.dataset_load import ALL_MODELS as DATASET_LOAD_MODELS  # noqa: E402
from schemas.dataset_model import ALL_MODELS as DATASET_MODEL_MODELS  # noqa: E402
from schemas.deployment import ALL_MODELS as DEPLOYMENT_MODELS  # noqa: E402
from schemas.domain import ALL_MODELS as DOMAIN_MODELS  # noqa: E402
from schemas.explore import ALL_MODELS as EXPLORE_MODELS  # noqa: E402
from schemas.ingest import ALL_MODELS as INGEST_MODELS  # noqa: E402
from schemas.list_connector import ALL_MODELS as LIST_CONNECTOR_MODELS  # noqa: E402
from schemas.map_admin import ALL_MODELS as MAP_ADMIN_MODELS  # noqa: E402
from schemas.mapconfig import ALL_MODELS as MAPCONFIG_MODELS  # noqa: E402
from schemas.model import ALL_MODELS as MODEL_PORT_MODELS  # noqa: E402
from schemas.model_admin import ALL_MODELS as MODEL_ADMIN_MODELS  # noqa: E402
from schemas.monitoring import ALL_MODELS as MONITORING_MODELS  # noqa: E402
from schemas.operations import ALL_MODELS as OPERATIONS_MODELS  # noqa: E402
from schemas.packs import ALL_MODELS as PACK_MODELS  # noqa: E402
from schemas.person_ownership import ALL_MODELS as OWNERSHIP_MODELS  # noqa: E402
from schemas.profile import ALL_MODELS as PROFILE_MODELS  # noqa: E402
from schemas.promotions import ALL_MODELS as PROMOTION_MODELS  # noqa: E402
from schemas.provenance import ALL_MODELS as PROVENANCE_MODELS  # noqa: E402
from schemas.provider_profile import ALL_MODELS as PROVIDER_PROFILE_MODELS  # noqa: E402
from schemas.questions import ALL_MODELS as QUESTION_MODELS  # noqa: E402
from schemas.release import ALL_MODELS as RELEASE_MODELS  # noqa: E402
from schemas.release import DatasetRelease  # noqa: E402
from schemas.rights import ALL_MODELS as RIGHTS_MODELS  # noqa: E402
from schemas.rule_editor import ALL_MODELS as RULE_EDITOR_MODELS  # noqa: E402
from schemas.rule_standards import ALL_MODELS as RULE_STANDARDS_MODELS  # noqa: E402
from schemas.run_order import ALL_MODELS as RUN_ORDER_MODELS  # noqa: E402
from schemas.screening import ALL_MODELS as SCREENING_MODELS  # noqa: E402
from schemas.search import ALL_MODELS as SEARCH_MODELS  # noqa: E402
from schemas.sentences import ALL_MODELS as SENTENCE_MODELS  # noqa: E402
from schemas.sources import ALL_MODELS as SOURCE_MODELS  # noqa: E402
from schemas.staging import ALL_MODELS as STAGING_MODELS  # noqa: E402
from schemas.strength import ALL_MODELS as STRENGTH_MODELS  # noqa: E402
from schemas.trends import ALL_MODELS as TREND_MODELS  # noqa: E402

#: Every Pydantic model in the repo the drift gate must cover: the real
#: domain model, `AnalyticsPort`'s real shapes, the ingest recipe and load
#: ledger, the source profiler's shapes, the basemap provider registry,
#: `ModelPort.extract()`'s real shapes, and `ComputePort`'s real shapes —
#: every port now has real domain content; `_pending_port_placeholders.py`
#: is gone for good (`tests/schemas/test_placeholder_lifecycle.py`).
ALL_MODELS: tuple[type[BaseModel], ...] = (
    *DOMAIN_MODELS,
    *ANALYTICS_MODELS,
    *INGEST_MODELS,
    *STAGING_MODELS,
    *SOURCE_MODELS,
    *LIST_CONNECTOR_MODELS,
    *RULE_EDITOR_MODELS,
    *PROFILE_MODELS,
    *MAPCONFIG_MODELS,
    *PROVIDER_PROFILE_MODELS,
    *RIGHTS_MODELS,
    *ADMIN_MODELS,
    *MODEL_PORT_MODELS,
    *COMPUTE_PORT_MODELS,
    *DEPLOYMENT_MODELS,
    *EXPLORE_MODELS,
    *TREND_MODELS,
    *PACK_MODELS,
    *SENTENCE_MODELS,
    *RULE_STANDARDS_MODELS,
    *SCREENING_MODELS,
    *MONITORING_MODELS,
    *STRENGTH_MODELS,
    *DATASET_MODEL_MODELS,
    *CASE_VIEW_MODELS,
    *BOARD_MODELS,
    *PROMOTION_MODELS,
    *MODEL_ADMIN_MODELS,
    *MAP_ADMIN_MODELS,
    *APPEARANCE_MODELS,
    *OWNERSHIP_MODELS,
    *OPERATIONS_MODELS,
    *RELEASE_MODELS,
    *RUN_ORDER_MODELS,
    *DATASET_LOAD_MODELS,
    *PROVENANCE_MODELS,
    *QUESTION_MODELS,
    *SEARCH_MODELS,
    *BATCH_EXPANSION_MODELS,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
JSON2TS = REPO_ROOT / "node_modules" / ".bin" / "json2ts"

HEADER = (
    "// AUTO-GENERATED — do not edit by hand.\n"
    "// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and "
    "compute.py, via generate_ts.py\n"
)


def generate(out_dir: Path, models: Sequence[type[BaseModel]] = ALL_MODELS) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    names: list[str] = []
    for model in models:
        schema = model.model_json_schema()
        result = subprocess.run(
            [str(JSON2TS), "--bannerComment", ""],
            input=json.dumps(schema),
            capture_output=True,
            text=True,
            check=True,
        )
        (out_dir / f"{model.__name__}.ts").write_text(HEADER + result.stdout)
        names.append(model.__name__)

    index_lines = [HEADER]
    for name in names:
        index_lines.append(f'export type {{ {name} }} from "./{name}";')
    (out_dir / "index.ts").write_text("\n".join(index_lines) + "\n")


#: ADR-140 Amendment 9 decision 4: the release manifest's schema, published so scripts and CI can
#: check a bundle without OspreyFlow. Generated from `DatasetRelease`; `test_release_schema.py`
#: fails when the committed file and the model drift apart.
RELEASE_SCHEMA = REPO_ROOT / "packages" / "schemas" / "release.schema.json"


def release_schema_text() -> str:
    schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://ospreyflow.io/schemas/v1/release.schema.json",
        **DatasetRelease.model_json_schema(by_alias=True),
    }
    return json.dumps(schema, indent=2, sort_keys=True) + "\n"


if __name__ == "__main__":
    generate(REPO_ROOT / "packages" / "schemas" / "generated")
    RELEASE_SCHEMA.write_text(release_schema_text())
    print(f"Generated {len(ALL_MODELS)} types.")
