"""`python -m tools.model_names_check` — no model is named in the product's code outside the model
catalogue (`06_DECISIONS.md` ADR-095 Amendment 3; the owner's brief for landing M, step 1: "No model
name left in code outside the catalogue and test fixtures").

**What counts as a model's name.** Every name the catalogue holds (an Ollama tag such as
`granite4:tiny-h`, a Hugging Face id such as `Systran/faster-whisper-tiny.en`), and, catalogued or
not, so a model added by hand is found as well as one moved out of the catalogue: any Ollama tag of
a known model family (`granite4:micro`, `llama3.1:8b`, `qwq:32b`), with its tag or bare (`qwen2.5`,
Ollama's implicit `:latest`); a Hugging Face model pulled through Ollama (`hf.co/<user>/<repo>`);
and a Hugging Face id whose hyphenated repository names a model (`Systran/faster-whisper-large-v3`).
The family list holds the families ADR-154's allow-list exists to stop as well as the product's own
(the clearing review of landing M, S1).

**Where it is looked for.** The product's code under `OspreyFlow_Core`: a Python string (read from
the syntax tree, so a comment or a docstring, which hold the history of a choice, is not code); a
TypeScript or JavaScript string or template (comments blanked by `ui_words_check.strip_comments`);
a YAML, JSON, shell, TOML, Nunjucks or env file's line, or a Dockerfile's, that is not a comment.

**What is left out, and what holds each.**
- The catalogue itself, `packages/schemas/model_catalogue.yaml`.
- A deployment's settings, `osprey.yaml`, where a model is chosen: each name in it is held to the
  catalogue by `schemas.deployment.ModelsConfig` (the clearing review's S2).
- `package-lock.json`, the installed packages' manifest.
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
#: A deployment's own settings, where a model is chosen (ADR-095 Amendment 3: "a catalogue entry
#: and a setting"; `ospreyflow models add` writes its `models.local` line). Each name in it is held
#: to the catalogue by `schemas.deployment.ModelsConfig`, not by this scan (the clearing review's S2).
SETTINGS = Path("osprey.yaml")
#: Model families the product has used or weighed, and those ADR-154's allow-list exists to stop (the
#: clearing review's S1), as Ollama names them.
FAMILIES = (
    "qwen|qwq|codeqwen|llama|codellama|tinyllama|llava|bakllava|granite|mistral|mixtral|gemma|"
    "codegemma|phi|smollm|moondream|deepseek|yi|glm|chatglm|codegeex|internlm|baichuan|minicpm|"
    "aquila|skywork|hunyuan|ernie|kimi|moonshot|starcoder|falcon|command-r|olmo|nemotron|wizardlm|"
    "openchat|vicuna|zephyr|stablelm|bge|nomic-embed|all-minilm|mxbai-embed|snowflake-arctic-embed"
)
#: An Ollama tag of a known family: `<family><version>:<tag>`.
FAMILY_TAG = re.compile(rf"\b(?:{FAMILIES})[\w.-]*:[\w.-]+", re.IGNORECASE)
#: A bare tag (Ollama's implicit `:latest`): a family with its version and no tag, `qwen2.5`.
BARE_TAG = re.compile(
    rf"\b(?:{FAMILIES})\d[\w.]*(?:-[\w.]+)*(?![\w.:-])", re.IGNORECASE
)
#: A Hugging Face model pulled through Ollama: `hf.co/<user>/<repo>[:<quant>]`.
HF_PULL = re.compile(r"\b(?:hf\.co|huggingface\.co)/[\w.-]+/[\w.-]+(?::[\w.-]+)?")
#: A Hugging Face id, `<org>/<repo>`, whose repository names a model: its family, or the words a
#: model's repository carries (whisper, GGUF, instruct, an embedding model's). A repository's name
#: is hyphenated (`faster-whisper-large-v3`), which a path such as `models/whisper` (the service's
#: own folder) or `ollama/ollama` (its image) is not.
HF_ID = re.compile(
    rf"\b[A-Za-z0-9][\w.-]*/(?=[\w.]*-)[\w.-]*(?:{FAMILIES}|whisper|gguf|instruct|minilm)[\w.-]*",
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
        or relative == SETTINGS
        or relative in HELD_BY_TEST
        # Installed packages' manifest: integrity hashes, never a model setting.
        or name == "package-lock.json"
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
            # An env file (`deploy/x.env`, `.env`, `.env.example`), where a deployment sets a model.
            or path.suffix == ".env"
            or path.name == ".env"
            or path.name.startswith(".env.")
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
                m.group(0)
                for rule in (FAMILY_TAG, BARE_TAG, HF_PULL, HF_ID)
                for m in rule.finditer(text)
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
