"""The real Caddy's fixture publishes its 8443 on a port of 127.0.0.1 it chose free, and retries
once with another when Docker answers "address already in use" (G4's run 47652832107, test (0):
`test_port_80_only_redirects_against_caddy` failed on that answer for a port rootless Docker had
chosen on the shared server). Pure: `docker` is a stand-in that answers as Docker does, its
refusal in Docker's own words; nothing is started.

Which test fails if it is broken (rule 12):
- the port left to Docker (`127.0.0.1::8443`), or not the one the fixture yields -> the first test;
- no retry, a retry on the same port, the refused container left behind, or a retry on any other
  failure -> the second and third.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from . import tls_fixtures
from .tls_fixtures import caddy, write_set

#: Docker's answer, as rootless Docker gave it in the run (its port driver's bind).
IN_USE = (
    "docker: Error response from daemon: driver failed programming external connectivity on "
    "endpoint osprey-test-tls-x: listen tcp4 127.0.0.1:32884: bind: address already in use."
)


class _Docker:
    """`docker` as the fixture calls it: `run` refused with `refusals` in turn, then started."""

    def __init__(self, refusals: list[str]) -> None:
        self.refusals = refusals
        self.calls: list[tuple[str, ...]] = []

    def __call__(
        self, *args: str, check: bool = True, timeout: int = 120
    ) -> subprocess.CompletedProcess[str]:
        self.calls.append(args)
        if args[0] == "run" and self.refusals:
            stderr = self.refusals.pop(0)
            if check:
                raise AssertionError(stderr)
            return subprocess.CompletedProcess(list(args), 125, "", stderr)
        if args[0] == "port":
            published = next(a for a in self._last_run() if a.endswith(":8443"))
            answer = f"{published.rsplit(':', 1)[0]}\n"
            return subprocess.CompletedProcess(list(args), 0, answer, "")
        return subprocess.CompletedProcess(list(args), 0, "", "")

    def _last_run(self) -> tuple[str, ...]:
        return [c for c in self.calls if c[0] == "run"][-1]

    def published(self) -> list[str]:
        return [c[c.index("-p") + 1] for c in self.calls if c[0] == "run"]


def test_the_port_is_chosen_free_by_the_fixture_and_is_the_one_yielded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _Docker([])
    monkeypatch.setattr(tls_fixtures, "docker", fake)
    with caddy("{}", write_set(tmp_path / "tls"), tmp_path) as running:
        (published,) = fake.published()
        host, port, inside = published.split(":")
        assert (host, inside) == ("127.0.0.1", "8443")
        assert port and int(port) == running.https_port


def test_address_in_use_is_retried_once_on_another_port_the_first_container_removed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _Docker([IN_USE])
    monkeypatch.setattr(tls_fixtures, "docker", fake)
    with caddy("{}", write_set(tmp_path / "tls"), tmp_path) as running:
        first, second = fake.published()
        assert first != second
        assert running.https_port == int(second.split(":")[1])
    runs = [i for i, c in enumerate(fake.calls) if c[0] == "run"]
    removed_between = [c for c in fake.calls[runs[0] + 1 : runs[1]] if c[:2] == ("rm", "-f")]
    assert removed_between, "the refused container is left behind before the retry"


@pytest.mark.parametrize(
    "refusals",
    [[IN_USE, IN_USE], ["docker: Error response from daemon: No such image: caddy:x."]],
    ids=["twice-in-use", "another-failure"],
)
def test_a_second_refusal_or_any_other_failure_is_not_retried(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, refusals: list[str]
) -> None:
    fake = _Docker(list(refusals))
    monkeypatch.setattr(tls_fixtures, "docker", fake)
    with pytest.raises(AssertionError):
        with caddy("{}", write_set(tmp_path / "tls"), tmp_path):
            pass
    assert len(fake.published()) == (2 if refusals[0] == IN_USE and len(refusals) == 2 else 1)
