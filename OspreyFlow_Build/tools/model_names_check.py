"""`python -m tools.model_names_check` — no model is named in the product's code outside the model
catalogue (`06_DECISIONS.md` ADR-095 Amendment 3; the owner's brief for landing M, step 1: "No model
name left in code outside the catalogue and test fixtures").

**What counts as a model's name.** Every name the catalogue holds (an Ollama tag such as
`qwen2.5:7b-instruct`, a Hugging Face id such as `Systran/faster-whisper-tiny.en`), and any Ollama
tag of a known model family (`granite4:micro`, `llama3.1:8b`), catalogued or not, so a model added
by hand is found as well as one moved out of the catalogue.

**Where it is looked for.** The product's code under `OspreyFlow_Core`: a Python string (read from
the syntax tree, so a comment or a docstring, which hold the history of a choice, is not code); a
TypeScript or JavaScript string or template (comments blanked by `ui_words_check.strip_comments`);
a YAML, JSON, shell, TOML or Nunjucks line, or a Dockerfile's, that is not a comment.

**What is left out, and what holds each.**
- The catalogue itself, `packages/schemas/model_catalogue.yaml`.
- Tests and their fixtures (`tests/`, `test/`, `*.test.*`, `*.spec.*`, `test_*.py`), the generated
  types, `docs/` (the guides' prose changes with each model) and installed packages.
- The developer stack's two hand-written files, `deploy/compose/dev.yaml` and
  `deploy/compose/litellm_config.yaml`, which are compose and gateway files no code renders: each
  name and pin they hold is held to the catalogue by `tests/schemas/test_model_catalogue.py`
  (`test_the_developer_stack_is_the_catalogues`).

Non-vacuous (rule 15): `tests/test_model_names_check.py` plants a name in the shapes the code held
before the catalogue (a Python table's key, a render's literal pull line, a constant, a TypeScript
string, a gateway YAML line) and an uncatalogued tag, and asserts each is found; and a comment and a
docstring naming one, and asserts neither is.
"""

from __future__ import annotations

import ast
import re
import sys
from collections.abc import Iterator
from pathlib import Path

import yaml

from tools.layout import CORE
from tools.ui_words_check import strip_comments

CATALOGUE = Path("packages/schemas/model_catalogue.yaml")
#: The developer stack's own files, held to the catalogue by a test rather than scanned.
HELD_BY_TEST = frozenset(
    {Path("deploy/compose/dev.yaml"), Path("deploy/compose/litellm_config.yaml")}
)
#: An Ollama tag of a model family the product has used or weighed: `<family><version>:<tag>`.
FAMILY_TAG = re.compile(
    r"\b(?:qwen|llama|granite|mistral|mixtral|gemma|phi|smollm|moondream|deepseek|nomic-embed|"
    r"all-minilm|mxbai-embed)[\w.-]*:[\w.-]+",
    re.IGNORECASE,
)
SKIPPED_PARTS = frozenset(
    {
        "node_modules",
        ".venv",
        "__pycache__",
        "generated",
        "dist",
        "docs",
        "test",
        "tests",
        "golden",
    }
)
CODE_SUFFIXES = frozenset({".ts", ".tsx", ".js", ".jsx", ".mjs"})
LINE_SUFFIXES = frozenset({".yaml", ".yml", ".json", ".sh", ".toml", ".njk"})


def _names(core: Path) -> list[str]:
    document = yaml.safe_load((core / CATALOGUE).read_text(encoding="utf-8"))
    return [entry["name"] for entry in document["models"]]


def _skipped(relative: Path) -> bool:
    name = relative.name
    return (
        relative == CATALOGUE
        or relative in HELD_BY_TEST
        or any(part in SKIPPED_PARTS for part in relative.parts)
        or name.startswith("test_")
        or ".test." in name
        or ".spec." in name
    )


def _python_strings(source: str) -> Iterator[tuple[int, str]]:
    """Each string constant's line and text, docstrings left out (a comment is no token here)."""
    tree = ast.parse(source)
    docstrings: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(
            node, ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef
        ):
            body = node.body
            if (
                body
                and isinstance(body[0], ast.Expr)
                and isinstance(body[0].value, ast.Constant)
            ):
                docstrings.add(id(body[0].value))
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Constant)
            and isinstance(node.value, str)
            and id(node) not in docstrings
        ):
            yield node.lineno, node.value


def _texts(path: Path) -> Iterator[tuple[int, str]]:
    text = path.read_text(encoding="utf-8", errors="replace")
    if path.suffix == ".py":
        try:
            yield from _python_strings(text)
        except SyntaxError:
            yield from enumerate(text.splitlines(), 1)
        return
    if path.suffix in CODE_SUFFIXES:
        text = strip_comments(text)
    for number, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith(("#", "{#")):
            continue
        yield number, line


def _scanned(core: Path) -> Iterator[Path]:
    for path in sorted(core.rglob("*")):
        if not path.is_file():
            continue
        if not (
            path.suffix in CODE_SUFFIXES | LINE_SUFFIXES | {".py"}
            or path.name.startswith("Dockerfile")
        ):
            continue
        if not _skipped(path.relative_to(core)):
            yield path


def findings(core: Path = CORE) -> list[str]:
    """Each model's name in the product's code outside the catalogue, as `file:line: name`."""
    names = _names(core)
    found: list[str] = []
    for path in _scanned(core):
        relative = path.relative_to(core)
        for number, text in _texts(path):
            named = {n for n in names if n in text} | {
                m.group(0) for m in FAMILY_TAG.finditer(text)
            }
            found += [f"{relative}:{number}: {name}" for name in sorted(named)]
    return found


def main() -> int:
    found = findings()
    if found:
        print("model-names-check: a model named in code outside the model catalogue")
        print("(packages/schemas/model_catalogue.yaml; ADR-095 Amendment 3):")
        for line in found:
            print(f"  {line}")
        return 1
    print("model-names-check: no model named in code outside the model catalogue.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
