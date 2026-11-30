"""Write the GOV.UK pages' goldens again: each registered Conduit route run in process over its
synthetic worlds, and what it answers written to `apps/pages/test/goldens/<route-id>/` (slice GR3b1;
the owner's ruling of 25 November 2026: the drift check runs in `make test`, and regenerating is a
separate step a builder runs on purpose, never automatic).

    python -m scripts.page_goldens --write                 every registered route
    python -m scripts.page_goldens --write report-route    one route
    python -m scripts.page_goldens --check [<route-id>]    say what has drifted, write nothing

Run from `OspreyFlow_Core`, with no store running: the routes answer from memory, and any
connection is refused. The worlds and the registry are the build record's
`tests/glass_trees/page_goldens/`, found on `PYTHONPATH` (set it to the build record's folder); the
drift check is its `tests/glass_trees/test_page_goldens.py`. A golden that changes is a change to
what a page test is served: read the diff before committing it.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

CORE = Path(__file__).resolve().parents[1]


def _paths() -> None:
    """The pure suite's import paths (the build record's `pytest.ini`), so the registry and its
    harness import as they do there. The registry itself comes from `PYTHONPATH`: Core names no
    folder outside itself."""
    for path in (CORE / "cli", CORE / "packages", CORE):
        if str(path) not in sys.path:
            sys.path.insert(0, str(path))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m scripts.page_goldens", description=__doc__.split("\n\n")[0]
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true", help="write the goldens again")
    mode.add_argument("--check", action="store_true", help="say what has drifted; write nothing")
    parser.add_argument("routes", nargs="*", help="route ids (default: every registered route)")
    args = parser.parse_args(argv)
    _paths()
    try:
        from tests.glass_trees import page_goldens
    except ModuleNotFoundError:
        parser.error("the goldens registry is not on the path: set PYTHONPATH to the build record")

    registered = sorted(page_goldens.ROUTES)
    routes = args.routes or registered
    unknown = [r for r in routes if r not in page_goldens.ROUTES]
    if unknown:
        parser.error(f"no such route: {', '.join(unknown)} (registered: {', '.join(registered)})")
    drifted = False
    for route in routes:
        if args.write:
            changed = page_goldens.write(route)
            listed = "".join(f"\n  {name}" for name in changed)
            print(f"{route}: {len(changed)} golden(s) written or removed{listed}")
            continue
        now = page_goldens.compute(route)
        problems = page_goldens.drift(route, now, page_goldens.on_disk(route))
        drifted = drifted or bool(problems)
        said = "\n  ".join(["drifted", *problems]) if problems else "as the route answers now"
        print(f"{route}: {said}")
    return 1 if drifted else 0


if __name__ == "__main__":
    raise SystemExit(main())
