"""`ospreyflow models add` and `models remove` (`06_DECISIONS.md` ADR-114 Amendment 51): which
local models a deployment installs (`models.local`, ADR-135 Amendment 17), edited in the operator's
`osprey.yaml` by its one line.

The command depends on PyYAML alone (ADR-114 decision 3), so the model catalogue is read as `doctor`
reads it (`doctor._catalogue`), never through the settings' schema.

**The one line.** Nothing before this kept an operator's file as it was: the install's writers dump
it whole and drop its comments. `with_local` changes only the `models.local` line, as a flow list,
added under `models:` where there is none, taken away when the list empties. The result is read back
and must be the old document with `models.local` changed and nothing else; a shape that cannot be
edited so is `ShapeNotEdited`, said in words.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any, cast

import yaml

from .doctor import _catalogue

#: The jobs a local model for Ask may do (ADR-135 Amendment 17 decision 1).
_ASK_JOBS = ("ask", "extraction")
#: Said after every refusal: the operator's file and the deployment are as they were.
NOTHING_CHANGED = "nothing was changed."
BY_HAND = (
    "Write it as one line under models:, for example\n  local: [granite4:small-h]\n"
    "or edit it by hand, then run ospreyflow apply. Nothing was changed."
)

_MODELS = re.compile(r"^models:\s*(#.*)?$")
_INLINE = re.compile(r"^models:\s*[^\s#]")
_TOP = re.compile(r"^\S")
_LOCAL = re.compile(r"^(?P<indent>\s+)local:(?P<value>[^#]*?)(?P<note>\s*#.*)?$")


class ShapeNotEdited(Exception):
    """`osprey.yaml` holds `models.local` in a shape its one line cannot carry."""


def _entry(name: str) -> Mapping[str, Any] | None:
    for model in _catalogue().get("models") or []:
        if isinstance(model, dict) and model.get("name") == name:
            return cast(Mapping[str, Any], model)
    return None


def size_words(name: str) -> str:
    entry = _entry(name)
    size = entry.get("download_bytes") if entry else None
    return f"{name} ({size / 1e9:.1f} GB)" if isinstance(size, int) else name


def refusal_to_add(name: str) -> str | None:
    """Why `name` may not be installed for Ask (in words), or None (Amendment 51 decision 1)."""
    retired = _catalogue().get("retired") or {}
    if name in retired:
        return f"{name}, which this release no longer ships; it runs {retired[name]}"
    entry = _entry(name)
    if entry is None:
        return f"{name} is not in the model catalogue"
    if not set(entry.get("jobs") or []) & set(_ASK_JOBS):
        jobs = ", ".join(entry.get("jobs") or [])
        return f"{name} cannot do ask or extraction (the model catalogue gives it {jobs})"
    return None


def _flow(names: Sequence[str]) -> str:
    return "[" + ", ".join(names) + "]"


def with_local(text: str, names: Sequence[str]) -> str:
    """`text` with `models.local` set to `names` by its one line (none, where `names` is empty)."""
    lines = text.splitlines(keepends=True)
    if any(_INLINE.match(line.rstrip("\n")) for line in lines):
        # `models: {}` and its kind: the one line cannot be added under it (review2's S1).
        raise ShapeNotEdited(f"models: in osprey.yaml holds its settings on one line. {BY_HAND}")
    start = next((i for i, line in enumerate(lines) if _MODELS.match(line.rstrip("\n"))), None)
    if start is None:
        if not names:
            edited = text
        else:
            ending = "" if not text or text.endswith("\n") else "\n"
            edited = f"{text}{ending}models:\n  local: {_flow(names)}\n"
        return _checked(text, edited, names)
    end = next(
        (
            i
            for i in range(start + 1, len(lines))
            if _TOP.match(lines[i]) and not lines[i].startswith("#")
        ),
        len(lines),
    )
    block = lines[start + 1 : end]
    children = [line for line in block if line.strip() and not line.lstrip().startswith("#")]
    indent = re.match(r"^(\s*)", children[0]).group(1) if children else "  "  # type: ignore[union-attr]
    at = next(
        (
            start + 1 + k
            for k, line in enumerate(block)
            if (m := _LOCAL.match(line.rstrip("\n"))) and m.group("indent") == indent
        ),
        None,
    )
    if at is None:
        if not names:
            return _checked(text, text, names)
        lines.insert(start + 1, f"{indent}local: {_flow(names)}\n")
        return _checked(text, "".join(lines), names)
    found = _LOCAL.match(lines[at].rstrip("\n"))
    assert found is not None
    value = found.group("value").strip()
    if not (value.startswith("[") and value.endswith("]")):
        raise ShapeNotEdited(
            f"models.local in osprey.yaml is not one line ({value or 'a block list'}). {BY_HAND}"
        )
    if names:
        lines[at] = f"{indent}local: {_flow(names)}{found.group('note') or ''}\n"
    else:
        del lines[at]
    return _checked(text, "".join(lines), names)


def _checked(before: str, after: str, names: Sequence[str]) -> str:
    """The edit read back: the old document with `models.local` changed, and nothing else."""
    old = yaml.safe_load(before) or {}
    new = yaml.safe_load(after) or {}
    if not isinstance(old, dict) or not isinstance(new, dict):
        raise ShapeNotEdited(f"osprey.yaml is not a mapping of settings. {BY_HAND}")
    expected = dict(old)
    models = dict(old.get("models") or {})
    if names:
        models["local"] = list(names)
    else:
        models.pop("local", None)
    if models or "models" in old:
        expected["models"] = models
    if new != expected:
        raise ShapeNotEdited(
            f"models.local in osprey.yaml could not be edited by its one line. {BY_HAND}"
        )
    return after


def always_installed(config: Mapping[str, Any]) -> dict[str, str]:
    """The extraction model and Ask's model, as the settings decide them
    (`OspreyConfig.extraction_model`, `ask_model`): named, unless retired (ADR-095 Amendment 4);
    else Ask follows a named extraction model; else the catalogue's default, its GPU default on an
    NVIDIA GPU. `tests/cli/test_models_local_verb.py` holds the two to each other."""
    catalogue = _catalogue()
    retired = catalogue.get("retired") or {}
    models = config.get("models") if isinstance(config.get("models"), Mapping) else {}
    resources = config.get("resources") if isinstance(config.get("resources"), Mapping) else {}
    gpu = isinstance(resources, Mapping) and resources.get("gpu") == "nvidia"
    defaults = {
        **(catalogue.get("defaults") or {}),
        **((catalogue.get("gpu_defaults") or {}) if gpu else {}),
    }

    def named(job: str) -> str | None:
        value = models.get(job) if isinstance(models, Mapping) else None
        return str(value) if value and str(value) not in retired else None

    extraction = named("extraction") or str(defaults["extraction"])
    ask = named("ask") or (extraction if named("extraction") else str(defaults["ask"]))
    return {"extraction": extraction, "ask": ask}


def listed(config: Mapping[str, Any]) -> list[str]:
    models = config.get("models")
    local = models.get("local") if isinstance(models, Mapping) else None
    return [str(n) for n in local] if isinstance(local, list) else []
