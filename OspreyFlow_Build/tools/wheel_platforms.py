"""Which platform each hash of a hashed requirements file belongs to (release 0.7.5, 9 December 2026).

`services/ner/requirements.txt` was compiled on x86_64 and held one hash for `markupsafe` 3.0.3, the x86_64
wheel. On an Apple Silicon Mac, Docker Desktop builds the image for linux/arm64, pip picks the aarch64 wheel,
no hash in the file names it, and `--require-hashes` stops the install ("THESE PACKAGES DO NOT MATCH THE
HASHES"). No runner here is arm64, so nothing in CI could build that image.

A hash is only a digest, so the platform it belongs to is looked up from the index (PyPI's JSON API, and
PyTorch's own index for a `+cpu` local version) and written to `tests/fixtures/wheel_platforms.json`, which the
offline test `tests/services/test_requirements_cover_both_platforms.py` reads. Regenerate after any change to
a hashed requirements file, and commit the result:

    cd OspreyFlow_Build && python -m tools.wheel_platforms --write

Without `--write` it prints what the record would hold and exits 1 if the committed record differs.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

BUILD = Path(__file__).resolve().parents[1]
CORE = BUILD.parent / "OspreyFlow_Core"
RECORD = BUILD / "tests" / "fixtures" / "wheel_platforms.json"
PYTORCH_INDEX = "https://download.pytorch.org/whl/cpu/"

#: A hashed requirements file and the Dockerfile that installs it by `--require-hashes`, as `-r <file>`.
#: The test checks this list against the Dockerfiles, so a new hashed install cannot be left out.
SOURCES = (
    "services/ner/requirements.txt",
    "services/ner/licence-gate.txt",
    "services/laurium/requirements.txt",
    "services/laurium/licence-gate.txt",
)


def classify(filename: str, python_minor: int) -> str:
    """`any`, `x86_64` or `aarch64` for a wheel an image on CPython 3.<python_minor> and glibc could
    install; otherwise `other` (another interpreter, musl, macOS, Windows, riscv, s390x...)."""
    if not filename.endswith(".whl"):
        return "other"  # a source archive: `--only-binary :all:` never installs it
    parts = filename[: -len(".whl")].split("-")
    python_tag, abi_tag, platform_tag = parts[-3], parts[-2], parts[-1]
    tags = python_tag.split(".")

    def interpreter_fits() -> bool:
        for tag in tags:
            if tag == f"cp3{python_minor}":
                return True
            if abi_tag == "abi3" and (m := re.fullmatch(r"cp3(\d+)", tag)):
                if int(m.group(1)) <= python_minor:
                    return True
            if tag in ("py3", "py2.py3") or re.fullmatch(r"py3\d*", tag):
                if abi_tag == "none":
                    return True
        return False

    if not interpreter_fits():
        return "other"
    platforms = platform_tag.split(".")
    if platforms == ["any"]:
        return "any"
    for arch, name in (("x86_64", "x86_64"), ("aarch64", "aarch64")):
        if any(p.startswith("manylinux") and p.endswith(arch) for p in platforms):
            return name
    return "other"


def parse(text: str) -> dict[str, tuple[str, set[str]]]:
    """Each `name==version` of a compiled requirements file and the hashes it lists."""
    found: dict[str, tuple[str, set[str]]] = {}
    for block in re.split(r"\n(?=[A-Za-z0-9])", text):
        match = re.match(r"([A-Za-z0-9_.\-]+)==(\S+)", block)
        if match:
            found[match.group(1).lower()] = (
                match.group(2),
                set(re.findall(r"--hash=sha256:([0-9a-f]{64})", block)),
            )
    return found


def python_minor_of(dockerfile: str) -> int:
    match = re.search(r"^FROM python:3\.(\d+)", dockerfile, re.MULTILINE)
    assert match, "no python base image"
    return int(match.group(1))


def _fetch(url: str, accept: str = "application/json") -> str:
    request = urllib.request.Request(url, headers={"Accept": accept})
    with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310
        return str(response.read().decode("utf-8"))


def files_of(name: str, version: str) -> dict[str, str]:
    """`{sha256: filename}` the index holds for a release (source archives too: uv lists their hashes)."""
    if "+" in version:
        from urllib.parse import unquote

        page = _fetch(f"{PYTORCH_INDEX}{name}/", "text/html")
        return {
            m.group(2): unquote(m.group(1))
            for m in re.finditer(r'href="[^"#]*/([^/"#]+\.whl)#sha256=([0-9a-f]{64})"', page)
            if unquote(m.group(1)).startswith(f"{name}-{version}-")
        }
    release = json.loads(_fetch(f"https://pypi.org/pypi/{name}/{version}/json"))
    return {
        f["digests"]["sha256"]: f["filename"]
        for f in release["urls"]
    }


def build_record() -> dict[str, dict[str, str]]:
    """`{source: {hash: class}}` for every source, from the indexes (network)."""
    record: dict[str, dict[str, str]] = {}
    for source in SOURCES:
        folder = (CORE / source).parent
        minor = python_minor_of((folder / "Dockerfile").read_text(encoding="utf-8"))
        classes: dict[str, str] = {}
        for name, (version, hashes) in parse((CORE / source).read_text(encoding="utf-8")).items():
            known = files_of(name, version)
            for digest in sorted(hashes):
                classes[digest] = classify(known[digest], minor) if digest in known else "unknown"
        record[source] = dict(sorted(classes.items()))
    return record


def main(argv: list[str]) -> int:
    text = json.dumps(build_record(), indent=1, sort_keys=True) + "\n"
    if "--write" in argv:
        RECORD.write_text(text, encoding="utf-8")
        print(f"wrote {RECORD}")
        return 0
    if RECORD.read_text(encoding="utf-8") != text:
        print("the committed record differs from the index: run with --write", file=sys.stderr)
        return 1
    print("the committed record matches the index")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
