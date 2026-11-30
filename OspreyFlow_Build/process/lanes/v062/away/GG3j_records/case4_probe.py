"""GG3j case 4's check (the brief's stop-condition): does the dossier route's read answer for a
document outside the case's datasets? Runs the real `dossier.get_document_view` and the real
`ExtractionCandidateStore` over a recording pool that holds one synthetic `document_texts` row and
answers each query exactly as its SQL's WHERE clause reads (the table has only these columns).

The principal is the one the route is given: scoped to case A's datasets (`ds-a`), clearance
OFFICIAL. The row is a document of another case's dataset (`ds-b`), and SECRET, in the same unit.
Synthetic data only."""

import asyncio
import re

from services.api.dossier import get_document_view
from services.api.review import ExtractionCandidateStore

from schemas.domain import Principal

ROWS = {"doc-b": {"text": "Order 4471 delivered to the supplier's depot.", "owning_unit": "unit-1"}}
# What the probe knows of the row that the table does not hold: where it belongs and its marking.
OUTSIDE = {"doc-b": {"dataset": "ds-b", "classification": "SECRET"}}
SEEN: list[tuple[str, tuple[object, ...]]] = []


class Conn:
    async def fetchrow(self, sql: str, *args: object) -> dict[str, object] | None:
        SEEN.append((" ".join(sql.split()), args))
        assert re.search(r"FROM document_texts WHERE document_id = \$1 AND owning_unit = \$2$", " ".join(sql.split()))
        row = ROWS.get(str(args[0]))
        return {"text": row["text"]} if row and row["owning_unit"] == args[1] else None

    async def fetch(self, sql: str, *args: object) -> list[dict[str, object]]:
        SEEN.append((" ".join(sql.split()), args))
        return []  # no findings: the text alone is the question


class Pool:
    def acquire(self) -> "Pool":
        return self

    async def __aenter__(self) -> Conn:
        return Conn()

    async def __aexit__(self, *exc: object) -> None:
        return None


class NoGraph:
    async def expand(self, *a: object, **k: object) -> object:
        raise AssertionError("no node is asked for")


async def main() -> None:
    reader = Principal(id="analyst-case-a", clearance="OFFICIAL", org_unit="unit-1", datasets=["ds-a"])
    view = await get_document_view(ExtractionCandidateStore(Pool()), NoGraph(), "doc-b", reader)  # type: ignore[arg-type]
    for sql, args in SEEN:
        print("SQL:", sql, "| params:", args)
    print("principal datasets:", reader.datasets, "clearance:", reader.clearance)
    print("document:", OUTSIDE["doc-b"])
    print("ANSWERED:", view.document_id, "text length", len(view.text), "spans", len(view.spans))


asyncio.run(main())
