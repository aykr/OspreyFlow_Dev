"""`tools.model_names_check` (ADR-095 Amendment 3) shown able to fail (rule 15): each name is planted in
a scratch product folder, beside the real catalogue, in the shape the code held it before the
catalogue (a Python table's key, the render's literal pull line, an adapter's constant, a TypeScript
string, a gateway's YAML line) or as a tag no catalogue holds; each is found, and a comment or a
docstring naming one is not. Only then is the real tree's empty answer a result.
"""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from tools import model_names_check as gate
from tools.layout import CORE


def _core(tmp_path: Path, files: dict[str, str]) -> Path:
    core = tmp_path / "OspreyFlow_Core"
    catalogue = core / gate.CATALOGUE
    catalogue.parent.mkdir(parents=True)
    shutil.copy(CORE / gate.CATALOGUE, catalogue)
    for name, text in files.items():
        path = core / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return core


@pytest.mark.parametrize(
    ("name", "text", "found"),
    [
        (
            "packages/schemas/deployment.py",
            'EXTRACTION_MODELS: dict[str, str] = {\n    "qwen2.5:7b-instruct": "845dbda0ea48",\n}\n',
            "qwen2.5:7b-instruct",
        ),
        (
            "harness/render.py",
            'SCRIPT = (\n    "}\\n"\n    "pull_and_verify moondream:1.8b-v2-q4_K_M c865c80afc38\\n"\n)\n',
            "moondream:1.8b-v2-q4_K_M",
        ),
        (
            "packages/adapters/model_litellm/__init__.py",
            'CONFORMANCE_TRANSCRIBE_MODEL = "Systran/faster-whisper-tiny.en"\n',
            "Systran/faster-whisper-tiny.en",
        ),
        (
            "apps/pages/server/views/askWords.ts",
            'export const MODEL = { name: "smollm2:360m" };\n',
            "smollm2:360m",
        ),
        (
            "harness/litellm.yaml",
            "model_list:\n  - model_name: all-minilm:22m-l6-v2-fp16\n",
            "all-minilm:22m-l6-v2-fp16",
        ),
        (
            "services/api/ask.py",
            'DEFAULT = f"{PREFIX}granite4:micro"\n',
            "granite4:micro",
        ),
        ("harness/cluster.py", 'MODEL = "llama3.1:8b"\n', "llama3.1:8b"),
    ],
)
def test_a_model_named_in_code_is_found(
    tmp_path: Path, name: str, text: str, found: str
) -> None:
    findings = gate.findings(_core(tmp_path, {name: text}))
    assert any(
        f.startswith(f"{name}:") and f.endswith(f": {found}") for f in findings
    ), findings


def test_a_comment_or_a_docstring_naming_a_model_is_not_code(tmp_path: Path) -> None:
    files = {
        "harness/history.py": (
            '"""Measured on qwen2.5:14b-instruct, 4 November 2026."""\n'
            "# the 14b (qwen2.5:14b-instruct) used 12 GiB\n"
            "X = 1\n"
        ),
        "apps/pages/server/notes.ts": "// granite4:tiny-h replaced the 7b\nexport const X = 1;\n",
        "deploy/notes.yaml": "# llama3.1:8b was never shipped\nkey: value\n",
    }
    assert gate.findings(_core(tmp_path, files)) == []


def test_the_catalogue_tests_and_the_developer_stack_are_not_scanned(
    tmp_path: Path,
) -> None:
    files = {
        "apps/pages/test/govuk/askWorld.json": '{"model": "qwen2.5:7b-instruct"}\n',
        "services/api/test_x.py": 'M = "qwen2.5:7b-instruct"\n',
        "deploy/compose/dev.yaml": "command: pull_and_verify qwen2.5:0.5b-instruct a8b0c5157701\n",
    }
    assert gate.findings(_core(tmp_path, files)) == []


def test_the_real_product_names_no_model_outside_the_catalogue() -> None:
    assert gate.findings() == []
