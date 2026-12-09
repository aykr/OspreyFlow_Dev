"""The named case a demo dataset is loaded into, and who may open it.

Used by the dataset seeds (`seed_paysim`, and Enron's once it exists), which run inside the
deployment's own network where the Conduit's Postgres is reachable. It goes through the same
`InvestigationStore` the routes use, so the case has a name, its creator, and the levels ADR-052
gives; nothing here writes SQL of its own. Running a seed twice reuses the case; a case its owner
removed (ADR-052 Amendment 7) is not brought back, a fresh one is made.
"""

from __future__ import annotations

import argparse
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any, get_args

from services.api.datasets import Dataset, DatasetStore, read_also
from services.api.investigations import AccessLevel, Investigation, InvestigationStore

from demo_fixtures.datasets import SeedDataset
from schemas.domain import DomainPack, Principal


def parse_grant(text: str) -> tuple[str, AccessLevel]:
    """`account=level`, as the host-side seed passes it. The account is the identity provider's
    subject (the Conduit's principal id), not a display name."""
    account, separator, level = text.partition("=")
    if not separator or not account.strip() or not level.strip() or "=" in level:
        raise ValueError(f"a grant is written account=level, not {text!r}")
    try:
        return account.strip(), AccessLevel(level.strip())
    except ValueError as error:
        raise ValueError(
            f"a grant's level is viewer, editor or author, not {level.strip()!r}"
        ) from error


async def ensure_case(
    store: InvestigationStore,
    *,
    name: str,
    seeder: Principal,
    grants: dict[str, AccessLevel],
    domains: Sequence[str] | None = None,
) -> Investigation:
    """The case called `name` in the seeder's unit, made if it does not exist, with `grants` set.

    The seeder is the case's creator and so its first Author, which is nobody a person signs in as:
    the levels the demo accounts hold come from `grants`.

    **`domains`** (ADR-126 decision 2) are the packs the seed says the case is. They are set only
    while nobody has chosen, in one atomic `UPDATE ... WHERE domains IS NULL` that the case's
    access history records, so a choice anyone has made, POLE included, is never overwritten on a
    reseed. An empty list is a setting like any other. Left out (None), the setting is untouched."""
    existing = [case for case, _level in await store.list_for(seeder) if case.name == name]
    case = existing[0] if existing else await store.create(seeder, name=name)
    for account, level in grants.items():
        await store.set_grant(case.id, account, level, by=seeder)
    if domains is not None and await store.set_domains_if_unset(case.id, domains, by=seeder):
        case = await store.get(case.id)
    return case


async def ensure_case_reads(
    store: DatasetStore, investigation_id: str, dataset: SeedDataset, *, seeder: Principal
) -> None:
    """ADR-099: the seed's dataset exists, held by the seeder's unit, and the case reads it, with
    whatever it read already: a case that read another dataset now reads a composite of both
    (Amendment 12: a case never names two; `datasets.read_also`). Running a seed twice changes
    nothing. A dataset of that id held by another unit is refused (`DatasetRefusedError`), never
    borrowed."""
    await store.register(
        Dataset(
            id=dataset.id,
            name=dataset.name,
            owning_unit=seeder.org_unit,
            created_at=datetime.now(UTC),
            created_by=seeder.id,
        )
    )
    await read_also(store, investigation_id, dataset.id, seeder)


class CountingGraph:
    """The graph a seed writes through, counting the distinct items (nodes) and links (edges) the
    store gave ids for in this run: what the seed's load record says it wrote (R208, B5 (a)). A
    write of something already held returns the id it has, so it is counted once; a run that finds
    everything already here writes nothing and counts nothing. Every other call is the store's own.
    `bulk_load_edges` is offered only where the store has it, since the stamping graph chooses the
    bulk path by its presence (`dataset_scope.stamping`)."""

    def __init__(self, inner: Any) -> None:
        self._inner = inner
        self._items: set[Any] = set()
        self._links: set[Any] = set()

    @property
    def items(self) -> int:
        return len(self._items)

    @property
    def links(self) -> int:
        return len(self._links)

    async def upsert_nodes(self, nodes: Any, tx: Any) -> Any:
        ids = await self._inner.upsert_nodes(nodes, tx)
        self._items.update(ids)
        return ids

    async def upsert_edges(self, edges: Any, tx: Any) -> Any:
        ids = await self._inner.upsert_edges(edges, tx)
        self._links.update(ids)
        return ids

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):  # never the counter's own state, looked up before it is set
            raise AttributeError(name)
        found = getattr(self._inner, name)
        if name != "bulk_load_edges":
            return found

        async def bulk_load_edges(edges: Any, **options: Any) -> Any:
            result = await found(edges, **options)
            self._links.update(result.written)
            return result

        return bulk_load_edges


async def record_seed_load(
    investigation_id: str,
    dataset: SeedDataset,
    *,
    seeder: Principal,
    graph: CountingGraph,
    added: bool = True,
) -> None:
    """The seed's load in the dataset's loads (R208, B5 (a)), as Load data reads it: what `graph`
    counted, written through the Studio loads' own store. A run that added nothing records nothing:
    one that wrote nothing (HMP's "already here"), or one whose own test says it added nothing
    (`added`: Ledger merges its graph again on every run, so its test is the transactions not
    already loaded). Run inside the deployment, where the Conduit's Postgres is."""
    # A run that added nothing reaches no store at all: a rerun needs no Postgres to record nothing.
    if not added or (graph.items == 0 and graph.links == 0):
        print("Nothing was added, so no load is recorded for Load data.")
        return
    from services.api.config import PostgresConfig
    from services.api.dataset_loads import PostgresDatasetLoadStore, SeedRecord, record_a_seed

    store = await PostgresDatasetLoadStore.connect(PostgresConfig.from_env().dsn)
    try:
        load = await record_a_seed(
            store, dataset_id=dataset.id, investigation_id=investigation_id, seeder=seeder,
            seed=SeedRecord(name=dataset.name, items=graph.items, links=graph.links),
        )  # fmt: skip
    finally:
        await store.close()
    if load is None:
        print("Nothing was added, so no load is recorded for Load data.")
    else:
        print(f"Recorded the load for Load data: {graph.items} items and {graph.links} links.")


async def _reads_from_arguments(
    investigation_id: str, dataset: SeedDataset, *, seeder: Principal
) -> None:
    from services.api.config import PostgresConfig
    from services.api.datasets import PostgresDatasetStore

    store = await PostgresDatasetStore.connect(PostgresConfig.from_env().dsn)
    try:
        await ensure_case_reads(store, investigation_id, dataset, seeder=seeder)
    finally:
        await store.close()


async def case_from_arguments(
    *,
    name: str,
    seeder: Principal,
    grant_texts: list[str],
    dataset: SeedDataset,
    domains: Sequence[str] | None = None,
) -> Investigation:
    """`ensure_case` against the Conduit's own database, as a seed run inside the deployment sees
    it, reading the seed's `dataset` (ADR-099). Shared by the dataset seeds so each makes its case
    the same way."""
    from services.api.config import PostgresConfig

    store = await InvestigationStore.connect(PostgresConfig.from_env().dsn)
    try:
        case = await ensure_case(
            store,
            name=name,
            seeder=seeder,
            grants=dict(parse_grant(text) for text in grant_texts),
            # ADR-138: a starter's domains, when the install gives them, else the seed's own.
            domains=list(dataset.domains) if domains is None else list(domains),
        )
    finally:
        await store.close()
    await _reads_from_arguments(case.id, dataset, seeder=seeder)
    return case


def add_case_arguments(parser: argparse.ArgumentParser) -> None:
    """`--investigation-scope` (an existing case) or `--case-name` (make or reuse a named one,
    shared as `--grant account=level` says), as the dataset seeds take them. Use with
    `check_case_arguments` once parsed."""
    parser.add_argument("--investigation-scope", default=None, help="Write into this case.")
    parser.add_argument("--case-name", default=None, help="Make or reuse a case of this name.")
    parser.add_argument("--grant", action="append", default=[], metavar="ACCOUNT=LEVEL")
    parser.add_argument(
        "--case-domains", default=None, metavar="PACKS",
        help="ADR-138: the domain packs the case is set to while nobody has chosen (comma "
        "separated; empty for the POLE core), instead of the seed's own",
    )  # fmt: skip


def check_case_arguments(parser: argparse.ArgumentParser, args: argparse.Namespace) -> None:
    if bool(args.investigation_scope) == bool(args.case_name):
        parser.error("give exactly one of --investigation-scope and --case-name")
    known = set(get_args(DomainPack))
    unknown = sorted(set(case_domain_list(args) or ()) - known)
    if unknown:
        packs = ", ".join(sorted(known))
        parser.error(f"--case-domains: {', '.join(unknown)} is not a domain pack ({packs})")


def case_domain_list(args: argparse.Namespace) -> list[str] | None:
    text = getattr(args, "case_domains", None)
    if text is None:
        return None
    return [d for d in str(text).split(",") if d]


async def scope_for(args: argparse.Namespace, *, seeder: Principal, dataset: SeedDataset) -> str:
    """The case id to write under: the one given, or the named case made now. Either way the case
    reads `dataset` (ADR-099), since the seed is loading it into the case."""
    if args.investigation_scope:
        await _reads_from_arguments(str(args.investigation_scope), dataset, seeder=seeder)
        return str(args.investigation_scope)
    case = await case_from_arguments(
        name=args.case_name,
        seeder=seeder,
        grant_texts=list(args.grant),
        dataset=dataset,
        domains=case_domain_list(args),
    )
    print(f"Case {args.case_name!r} is {case.id}.")
    return case.id
