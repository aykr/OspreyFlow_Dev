"""DuckDB's `spatial` extension comes over HTTPS, never plain HTTP (DUCK1, the owner's ruling of 1
December 2026): the API image must build, and the Conduit run, where outbound port 80 is closed.

**What the pinned DuckDB (1.5.6, `uv.lock`) really does, measured on 1 December 2026** through a
local proxy that recorded each request and refused it:

- `install_extension('spatial')` — `GET http://extensions.duckdb.org/…/spatial.duckdb_extension.gz`;
- `install_extension('spatial', repository_url='https://…')`, and SQL `INSTALL spatial FROM 'https://…'`
  — `GET http://extensions.duckdb.org/…/httpfs.duckdb_extension.gz`: DuckDB's own installer cannot
  speak HTTPS without its `httpfs` extension, which it first fetches from its default repository;
- `SET custom_extension_repository='https://…'` — fails, needing `httpfs` to fetch `httpfs`.

So an `https://` repository given to DuckDB's installer **relies on the default repository** all the
same, and is refused here. The one form accepted: `load_spatial_extension` fetches the file itself
over HTTPS and hands DuckDB the local file (DuckDB checks the extension's signature when it loads
it). The static half holds the two files to that form; the behaviour half runs the function and
reads what it asks the network and DuckDB for.

Pure: no network and no Docker. urllib's two connection handlers are replaced, DuckDB's queries are
real ones against an empty extension folder, and its install and load are recorded, not run.
"""

from __future__ import annotations

import ast
import gzip
import io
import re
import urllib.error
import urllib.request
import urllib.response
from collections.abc import Iterator
from email.message import Message
from pathlib import Path
from typing import Any

import duckdb
import pytest

from adapters.analytics_duckdb import schema
from tools.layout import CORE

DOCKERFILE = CORE / "services" / "api" / "Dockerfile"
SCHEMA = CORE / "packages" / "adapters" / "analytics_duckdb" / "schema.py"

#: The one function that may install an extension, and only from a file it fetched itself.
LOADER = "load_spatial_extension"

#: SQL that installs: in capitals anywhere, or in any case as a statement handed to DuckDB
#: (lower-case `install` alone is also the shell's `apt-get install`).
SQL_INSTALL = re.compile(
    r"\b(?:FORCE\s+)?INSTALL\s+['\"]?[A-Za-z_]"
    r"|(?i:(?:execute|sql|query)\s*\(\s*[\\'\"]+\s*(?:force\s+)?install\b)"
)
#: Pointing DuckDB's installer somewhere: it still needs `httpfs` from the default repository.
REPOSITORY_SETTING = re.compile(
    r"(?:custom_extension|autoinstall_extension)_repository", re.IGNORECASE
)
PLAIN_HTTP = re.compile(r"http://[^\s'\"]*duckdb", re.IGNORECASE)


def _text_violations(text: str) -> list[str]:
    found = []
    if PLAIN_HTTP.search(text):
        found.append("names a plain-HTTP source")
    if SQL_INSTALL.search(text):
        found.append("installs by SQL, through DuckDB's own installer")
    if REPOSITORY_SETTING.search(text):
        found.append("points DuckDB's installer at a repository")
    return found


def dockerfile_violations(text: str) -> list[str]:
    """What is wrong with the image's install, comments aside. The image installs through the loader
    and in no other way, so the build and the run can never name different sources."""
    code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
    code = re.sub(r"\\\n\s*", " ", code)
    found = _text_violations(code)
    if re.search(r"\binstall_extension\b", code):
        found.append(f"calls install_extension itself, not through {LOADER}")
    if not any(
        line.startswith("RUN ") and f"{LOADER}(duckdb.connect())" in line
        for line in code.splitlines()
    ):
        found.append(f"does not put the extension in the image through {LOADER}")
    return found


def schema_violations(source: str) -> list[str]:
    """What is wrong with the module's install. Docstrings and comments are prose, not read."""
    tree = ast.parse(source)
    prose = {
        id(node.body[0].value)
        for node in ast.walk(tree)
        if isinstance(node, ast.Module | ast.ClassDef | ast.FunctionDef)
        and node.body
        and isinstance(node.body[0], ast.Expr)
    }
    strings = [
        node.value
        for node in ast.walk(tree)
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in prose
    ]
    found = [violation for text in strings for violation in _text_violations(text)]

    in_loader = {
        id(child)
        for node in ast.walk(tree)
        if isinstance(node, ast.FunctionDef) and node.name == LOADER
        for child in ast.walk(node)
    }
    for node in ast.walk(tree):
        if not (isinstance(node, ast.Attribute) and node.attr == "install_extension"):
            continue
        call = next(
            (c for c in ast.walk(tree) if isinstance(c, ast.Call) and c.func is node),
            None,
        )
        if call is None or id(call) not in in_loader:
            found.append(f"uses install_extension outside {LOADER}")
        elif call.keywords:
            found.append("gives install_extension a repository or other option")
        elif len(call.args) != 1 or isinstance(call.args[0], ast.Constant):
            found.append("installs by name, from DuckDB's default repository")

    if not any(s.startswith("https://extensions.duckdb.org/") for s in strings):
        found.append("names no https:// source for the extension")
    return found


CHECKS = {DOCKERFILE: dockerfile_violations, SCHEMA: schema_violations}


@pytest.mark.parametrize("path", CHECKS, ids=lambda p: p.name)
def test_no_install_takes_plain_http_or_the_default_repository(path: Path) -> None:
    assert CHECKS[path](path.read_text(encoding="utf-8")) == []


# --- the planted violations: the real file with its fixed form swapped for a wrong one ------------

#: Today's line before DUCK1, as it stood, and the other wrong forms in the same shape.
_RUN = 'RUN /app/.venv/bin/python -c "import duckdb; {}" \\'
_FIXED_RUN = _RUN.format(
    "from adapters.analytics_duckdb.schema import load_spatial_extension; "
    "load_spatial_extension(duckdb.connect())"
)
_DOCKER_PLANTS = {
    "the default repository, as it was": "duckdb.connect().install_extension('spatial')",
    "an explicit plain-HTTP repository": (
        "duckdb.connect().install_extension('spatial', "
        "repository_url='http://extensions.duckdb.org')"
    ),
    "an https repository, which fetches httpfs over plain HTTP": (
        "duckdb.connect().install_extension('spatial', "
        "repository_url='https://extensions.duckdb.org')"
    ),
    "SQL INSTALL": "duckdb.connect().execute('INSTALL spatial')",
    "lower-case SQL install": "duckdb.connect().sql('install spatial')",
    "a repository setting": (
        'c = duckdb.connect(); c.execute(\\"SET custom_extension_repository='
        "'https://extensions.duckdb.org'\\\")"
    ),
    "nothing put in the image": "duckdb.connect()",
}


@pytest.mark.parametrize("plant", _DOCKER_PLANTS)
def test_the_dockerfile_check_goes_red_for(plant: str) -> None:
    real = DOCKERFILE.read_text(encoding="utf-8")
    assert real.count(_FIXED_RUN) == 1, "the plant has its anchor"
    planted = real.replace(_FIXED_RUN, _RUN.format(_DOCKER_PLANTS[plant]))
    assert dockerfile_violations(planted) != []


_FIXED_CALL = "con.install_extension(str(local))"
_FIXED_SOURCE = '"https://extensions.duckdb.org/'
_SCHEMA_PLANTS = {
    "the default repository, as it was": (
        _FIXED_CALL,
        'con.install_extension("spatial")',
    ),
    "an explicit plain-HTTP repository": (
        _FIXED_CALL,
        'con.install_extension("spatial", repository_url="http://extensions.duckdb.org")',
    ),
    "an https repository, which fetches httpfs over plain HTTP": (
        _FIXED_CALL,
        'con.install_extension("spatial", repository_url="https://extensions.duckdb.org")',
    ),
    "SQL INSTALL": (_FIXED_CALL, 'con.execute("INSTALL spatial")'),
    "a plain-HTTP source for the fetch": (
        _FIXED_SOURCE,
        '"http://extensions.duckdb.org/',
    ),
}


@pytest.mark.parametrize("plant", _SCHEMA_PLANTS)
def test_the_schema_check_goes_red_for(plant: str) -> None:
    real = SCHEMA.read_text(encoding="utf-8")
    fixed, wrong = _SCHEMA_PLANTS[plant]
    assert real.count(fixed) == 1, "the plant has its anchor"
    assert schema_violations(real.replace(fixed, wrong)) != []


def test_a_second_install_elsewhere_in_the_module_is_red() -> None:
    real = SCHEMA.read_text(encoding="utf-8")
    planted = real + '\n\ndef another(con):\n    con.install_extension("httpfs")\n'
    assert schema_violations(planted) != []


# --- what the loader does when it is run ---------------------------------------------------------

_BYTES = b"stands for the extension's file"


class _Recorded:
    """A real DuckDB connection, over an extension folder of this test's own, for every query; its
    install and load are recorded. It keeps the real one's refusals the loader could meet: a path
    that is no file is not installed, and an extension that is not installed does not load."""

    def __init__(self, real: duckdb.DuckDBPyConnection) -> None:
        self.real = real
        self.installs: list[tuple[str, dict[str, Any], bytes | None]] = []
        self.loads: list[str] = []

    def install_extension(self, name: str, **options: Any) -> None:
        path = Path(name)
        self.installs.append((name, options, path.read_bytes() if path.is_file() else None))
        if "/" in name and not path.is_file():
            raise duckdb.IOException(f"no file at {name}")

    def load_extension(self, name: str) -> None:
        installed = self.real.execute(
            "SELECT installed FROM duckdb_extensions() WHERE extension_name = ?", [name]
        ).fetchone()
        if not self.installs and installed != (True,):
            raise duckdb.IOException(f"extension {name} is not installed")
        self.loads.append(name)

    def __getattr__(self, attribute: str) -> Any:
        return getattr(self.real, attribute)


@pytest.fixture
def extensions(tmp_path: Path) -> Iterator[tuple[_Recorded, Path]]:
    folder = tmp_path / "extensions"
    folder.mkdir()
    real = duckdb.connect(config={"extension_directory": str(folder)})
    yield _Recorded(real), folder
    real.close()


def _platform_and_version(con: _Recorded) -> tuple[str, str]:
    version = con.real.execute("SELECT library_version FROM pragma_version()").fetchone()
    platform = con.real.execute("PRAGMA platform").fetchone()
    assert version is not None and platform is not None
    return str(platform[0]), str(version[0])


def _network(
    monkeypatch: pytest.MonkeyPatch, status: int, headers: dict[str, str], body: bytes
) -> tuple[list[urllib.request.Request], list[str]]:
    """urllib with its two connection handlers replaced: every HTTPS request gets this answer, and
    any plain-HTTP one is recorded and refused. Redirects and statuses are urllib's own."""
    secure: list[urllib.request.Request] = []
    plain: list[str] = []

    def https_open(_self: object, request: urllib.request.Request) -> Any:
        secure.append(request)
        message = Message()
        for key, value in headers.items():
            message[key] = value
        answer = urllib.response.addinfourl(io.BytesIO(body), message, request.full_url, status)
        answer.msg = "answered"  # type: ignore[attr-defined]
        return answer

    def http_open(_self: object, request: urllib.request.Request) -> Any:
        plain.append(request.full_url)
        raise urllib.error.URLError("outbound port 80 is closed")

    monkeypatch.setattr(urllib.request.HTTPSHandler, "https_open", https_open)
    monkeypatch.setattr(urllib.request.HTTPHandler, "http_open", http_open)
    return secure, plain


def test_a_missing_extension_is_fetched_over_https_and_installed_from_the_file(
    monkeypatch: pytest.MonkeyPatch, extensions: tuple[_Recorded, Path]
) -> None:
    con, _folder = extensions
    secure, plain = _network(monkeypatch, 200, {}, gzip.compress(_BYTES))

    schema.load_spatial_extension(con)  # type: ignore[arg-type]

    platform, version = _platform_and_version(con)
    assert [r.full_url for r in secure] == [
        f"https://extensions.duckdb.org/{version}/{platform}/spatial.duckdb_extension.gz"
    ]
    # The extension host refuses Python's own client name with 403, so the fetch names another.
    agent = secure[0].get_header("User-agent")
    assert agent and not agent.lower().startswith("python-urllib")
    assert plain == []
    [(name, options, contents)] = con.installs
    # DuckDB takes the extension's name from the file's.
    assert Path(name).name == "spatial.duckdb_extension"
    assert (options, contents) == ({}, _BYTES)
    assert not Path(name).exists(), "the fetched file is not left behind"
    assert con.loads == ["spatial"]


def test_a_copy_already_there_is_only_loaded(
    monkeypatch: pytest.MonkeyPatch, extensions: tuple[_Recorded, Path]
) -> None:
    """The running Conduit: its image holds the extension, so nothing is asked of the network."""
    con, folder = extensions
    platform, version = _platform_and_version(con)
    (folder / version / platform).mkdir(parents=True)
    (folder / version / platform / "spatial.duckdb_extension").write_bytes(_BYTES)
    secure, plain = _network(monkeypatch, 200, {}, gzip.compress(_BYTES))

    schema.load_spatial_extension(con)  # type: ignore[arg-type]

    assert (secure, plain, con.installs) == ([], [], [])
    assert con.loads == ["spatial"]


def test_a_redirect_to_plain_http_is_refused_before_it_is_followed(
    monkeypatch: pytest.MonkeyPatch, extensions: tuple[_Recorded, Path]
) -> None:
    con, _folder = extensions
    elsewhere = "http://extensions.duckdb.org/spatial.duckdb_extension.gz"
    _secure, plain = _network(monkeypatch, 302, {"Location": elsewhere}, b"")

    with pytest.raises(urllib.error.URLError, match="HTTPS"):
        schema.load_spatial_extension(con)  # type: ignore[arg-type]

    assert (plain, con.installs, con.loads) == ([], [], [])


def test_a_refused_fetch_fails_with_nothing_installed_or_tried_elsewhere(
    monkeypatch: pytest.MonkeyPatch, extensions: tuple[_Recorded, Path]
) -> None:
    con, _folder = extensions
    secure, plain = _network(monkeypatch, 403, {}, b"")

    with pytest.raises(urllib.error.HTTPError):
        schema.load_spatial_extension(con)  # type: ignore[arg-type]

    assert (len(secure), plain, con.installs, con.loads) == (1, [], [], [])
