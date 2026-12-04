"""The Superset image's Debian fixes cannot be skipped in silence (release gate B3b, 4 December 2026).

`apt-get update` only warns when it cannot fetch an index, and goes on with the image's old lists. On a
builder that refuses outbound HTTP (port 80), as the build server does, every `apt-get upgrade` and
`--only-upgrade` then upgrades nothing, and the build carries on. The PostgreSQL client floor is the
one step that noticed: it refused `libecpg-compat3` at 15.19, which read as "Debian lacks 15.20" when
Debian's security archive had it all along. So the image reaches Debian over HTTPS, and every
`apt-get update` makes a failed fetch an error (`--error-on=any`, apt 2.6 in the pinned base).

Read with `make licence-check`'s own parser (continued lines joined, comments left out)."""

from __future__ import annotations

from pathlib import Path

from tools.licence_check import _instructions

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
SUPERSET = CORE / "deploy" / "superset" / "Dockerfile"


def _runs(text: str) -> list[str]:
    return [
        rest
        for word, _, rest in (i.partition(" ") for i in _instructions(text))
        if word.upper() == "RUN"
    ]


def _updates(text: str) -> list[str]:
    return [run for run in _runs(text) if "apt-get update" in run]


def test_every_apt_update_fails_on_a_fetch_it_cannot_make() -> None:
    updates = _updates(SUPERSET.read_text(encoding="utf-8"))
    assert updates, "the Superset image no longer runs apt-get update"
    for run in updates:
        for part in run.split("apt-get update")[1:]:
            assert part.lstrip().startswith("--error-on=any"), run


def test_debian_is_reached_over_https_before_the_first_update() -> None:
    runs = _runs(SUPERSET.read_text(encoding="utf-8"))
    first = next(i for i, run in enumerate(runs) if "apt-get update" in run)
    before = " ".join(runs[: first + 1]).split("apt-get update")[0]
    assert (
        "https://deb.debian.org" in before
        and "/etc/apt/sources.list.d/debian.sources" in before
    )


def test_the_check_fails_for_an_update_that_only_warns() -> None:
    planted = SUPERSET.read_text(encoding="utf-8").replace(
        "apt-get update --error-on=any", "apt-get update", 1
    )
    assert any(
        not part.lstrip().startswith("--error-on=any")
        for run in _updates(planted)
        for part in run.split("apt-get update")[1:]
    )


def test_the_client_floor_is_kept() -> None:
    assert "ARG PG_CLIENT_FLOOR=15.20-0+deb12u1" in SUPERSET.read_text(encoding="utf-8")
