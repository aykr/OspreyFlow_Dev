"""CO3h: three live tests open the Valkey at `VALKEY_PORT`, not at a fixed `localhost:6379`.

6379 is stack a's Valkey port. The port guard refuses it from any other stack (b to g hold 6380 to
6385), from a pinned run and on the server, so a test that fixes it fails there.

Pure: the three files are read as text and parsed, never imported, and nothing here connects. What
is read is every `Valkey(...)` and `ValkeyConfig(...)` call in them, with the port given by name or
as the second argument. A port left out altogether is not looked for.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

_BUILD = Path(__file__).resolve().parents[1]

_FILES = (
    "tests/resolve/test_trigger.py",
    "tests/scenarios/test_phase6_extraction_and_resolution.py",
    "tests/services/api/test_revoked_principal_precheck.py",
)

_FROM_ENVIRONMENT = 'port=int(os.environ.get("VALKEY_PORT", "6379"))'


def _read(rel: str) -> str:
    return (_BUILD / rel).read_text(encoding="utf-8")


def _constructions(source: str) -> list[tuple[str, ast.Call]]:
    """Every call that builds a Valkey client or a `ValkeyConfig`, with the name it calls."""
    found = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
        if name in ("Valkey", "ValkeyConfig"):
            found.append((name, node))
    return found


def _fixed_ports(rel: str, source: str) -> list[str]:
    """Each construction in `source` whose port is the literal 6379, as `file:line: name`."""
    found = []
    for name, call in _constructions(source):
        port = next((k.value for k in call.keywords if k.arg == "port"), None)
        if port is None and len(call.args) >= 2:
            port = call.args[1]
        if isinstance(port, ast.Constant) and port.value == 6379:
            found.append(f"{rel}:{call.lineno}: {name}(port=6379)")
    return found


def test_no_live_test_builds_valkey_with_a_fixed_6379() -> None:
    found = [site for rel in _FILES for site in _fixed_ports(rel, _read(rel))]
    assert not found, "a fixed 6379, which the port guard refuses off stack a:\n" + "\n".join(found)


@pytest.mark.parametrize("rel", _FILES)
def test_each_file_still_builds_a_valkey_client_to_be_read(rel: str) -> None:
    """Without this, a client built some other way would leave the check above nothing to read."""
    assert _constructions(_read(rel)), f"{rel} builds no Valkey or ValkeyConfig"


@pytest.mark.parametrize("rel", _FILES)
def test_a_fixed_6379_put_back_in_a_file_is_named(rel: str) -> None:
    """The plant, in the file's own text: its read of `VALKEY_PORT` turned back into the literal."""
    planted = _read(rel).replace(_FROM_ENVIRONMENT, "port=6379")
    named = _fixed_ports(rel, planted)
    assert len(named) == 1 and named[0].startswith(f"{rel}:"), named
