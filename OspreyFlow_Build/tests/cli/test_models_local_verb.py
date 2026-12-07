"""`ospreyflow models add <name>` and `ospreyflow models remove <name>` (`06_DECISIONS.md` ADR-114 Amendment 51;
the owner's landing M step 5; C-0433): a local model installed or removed by the server command, through
`apply`'s own path, the operator's `osprey.yaml` edited in its one `models.local` line.

What a mistake would do, and the case that catches it (rule 12):
- the operator's file rewritten, its comments lost (`test_add_edits_the_one_line_and_keeps_the_rest_byte_for_byte`,
  `test_add_under_an_existing_models_block`, `test_remove_takes_the_line_away_when_the_list_empties`);
- a model added but never pulled, or removed but left on the disk
  (`test_add_re_applies_through_apply`, `test_remove_re_applies_then_removes_the_weights`);
- a model that is not permitted installed (`test_add_refuses_in_words_with_nothing_changed`, each case its own
  words);
- a model Ask runs on removed from under it, or one always installed removed
  (`test_remove_refuses_in_words_with_nothing_changed`);
- a file whose shape the command cannot edit edited anyway (`test_a_shape_not_edited_is_refused`).
"""

from __future__ import annotations

import pytest
import yaml

from .conftest import Rig

#: As an operator might keep it: their own comments, and no `models.local` yet.
OPERATORS = (
    "# Our deployment. Ask Sam before changing anything.\n"
    "profile: local-lite\n"
    "components:\n"
    "  storage:\n"
    "    data: /var/lib/osprey/data  # the big disk\n"
    "models:\n"
    "  local_only: true\n"
    "network:\n"
    "  public_origin: https://ospreyflow.localhost\n"
)
SMALL_H = "granite4:small-h"
STATUS = "default:extraction local\n"


def _installed(rig: Rig, text: str = OPERATORS, status: str = STATUS) -> None:
    (rig.product / "osprey.yaml").write_text(text, encoding="utf-8")
    rig.install_deployment()
    rig.responses["status"] = [(0, status)]


def _text(rig: Rig) -> str:
    return (rig.product / "osprey.yaml").read_text(encoding="utf-8")


def _reapplied(rig: Rig) -> bool:
    return any("--reapply" in c.argv for c in rig.runner.calls)


def test_add_edits_the_one_line_and_keeps_the_rest_byte_for_byte(rig: Rig) -> None:
    _installed(rig)
    assert rig("models", "add", SMALL_H) == 0
    expected = OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
    assert _text(rig) == expected


def test_add_under_an_existing_models_block(rig: Rig) -> None:
    with_local = OPERATORS.replace(
        "  local_only: true\n", "  local_only: true\n  local: []  # none yet\n"
    )
    _installed(rig, with_local)
    assert rig("models", "add", SMALL_H) == 0
    assert _text(rig) == with_local.replace(
        "  local: []  # none yet\n", f"  local: [{SMALL_H}]  # none yet\n"
    )
    # And with no `models:` at all: added at the end, the rest as it was.
    no_models = OPERATORS.replace("models:\n  local_only: true\n", "")
    _installed(rig, no_models)
    assert rig("models", "add", SMALL_H) == 0
    assert _text(rig) == no_models + f"models:\n  local: [{SMALL_H}]\n"


def test_add_re_applies_through_apply(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig)
    assert rig("models", "add", SMALL_H) == 0
    assert _reapplied(rig)
    said = capsys.readouterr().out
    assert SMALL_H in said and "19.5 GB" in said, said


@pytest.mark.parametrize(
    ("name", "words"),
    [
        ("llama3.1:8b", "llama3.1:8b is not in the model catalogue"),
        (
            "qwen2.5:7b-instruct",
            "which this release no longer ships; it runs granite4:tiny-h",
        ),
        ("moondream:1.8b-v2-q4_K_M", "cannot do ask or extraction"),
        ("granite4:1b", "cannot do ask or extraction"),
        ("granite4:tiny-h", "is already installed"),
        ("granite4:micro", "is already installed"),
    ],
)
def test_add_refuses_in_words_with_nothing_changed(
    rig: Rig, capsys: pytest.CaptureFixture[str], name: str, words: str
) -> None:
    _installed(rig)
    code = rig("models", "add", name)
    said = capsys.readouterr()
    assert words in said.out + said.err, said
    assert "nothing was changed" in (said.out + said.err).lower()
    assert _text(rig) == OPERATORS
    assert not _reapplied(rig)
    # Already installed is said, not an error; anything else is refused.
    assert code == (0 if "already installed" in words else 1)


def test_remove_re_applies_then_removes_the_weights(rig: Rig) -> None:
    listed = OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
    _installed(rig, listed)
    assert rig("models", "remove", SMALL_H) == 0
    argvs = [c.argv for c in rig.runner.calls]
    reapply = next(i for i, a in enumerate(argvs) if "--reapply" in a)
    removed = next(
        i for i, a in enumerate(argvs) if a[-3:] == ["ollama", "rm", SMALL_H]
    )
    assert reapply < removed, argvs
    assert argvs[removed][argvs[removed].index("exec") :][:3] == [
        "exec",
        "-T",
        "ollama",
    ]


def test_remove_takes_the_line_away_when_the_list_empties(rig: Rig) -> None:
    listed = OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
    _installed(rig, listed)
    assert rig("models", "remove", SMALL_H) == 0
    assert _text(rig) == OPERATORS


@pytest.mark.parametrize(
    ("name", "status", "words"),
    [
        ("granite4:small-h", STATUS, "granite4:small-h is not in models.local"),
        (
            "granite4:tiny-h",
            STATUS,
            "granite4:tiny-h is the extraction model, which is always installed",
        ),
        (
            "granite4:micro",
            STATUS,
            "granite4:micro is Ask's model in osprey.yaml, which is always installed",
        ),
        (
            "granite4:small-h",
            STATUS + f"ask:model {SMALL_H}\n",
            "Ask runs on granite4:small-h, chosen in Admin › Models: choose another model there first",
        ),
    ],
    ids=["not-listed", "extraction", "asks-own", "chosen-in-admin"],
)
def test_remove_refuses_in_words_with_nothing_changed(
    rig: Rig, capsys: pytest.CaptureFixture[str], name: str, status: str, words: str
) -> None:
    listed = (
        OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
        if "not in models.local" not in words
        else OPERATORS
    )
    _installed(rig, listed, status)
    assert rig("models", "remove", name) == 1
    said = capsys.readouterr()
    assert words in said.out + said.err, said
    assert "nothing was changed" in (said.out + said.err).lower()
    assert _text(rig) == listed
    assert rig.runner.calls == []


def test_a_shape_not_edited_is_refused(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    """A block list under `local:` cannot be edited by its one line: refused, naming what to write."""
    block = OPERATORS.replace(
        "  local_only: true\n", f"  local_only: true\n  local:\n    - {SMALL_H}\n"
    )
    _installed(rig, block)
    assert (
        rig("models", "add", "granite4:small-h") == 0
    )  # already installed: said, nothing changed
    assert rig("models", "remove", SMALL_H) == 1
    said = capsys.readouterr()
    assert "local: [" in said.out + said.err and "by hand" in said.out + said.err, said
    assert _text(rig) == block
    assert rig.runner.calls == []


def test_the_edited_file_is_still_the_settings_the_schema_reads(rig: Rig) -> None:
    from schemas.deployment import OspreyConfig

    _installed(rig)
    assert rig("models", "add", SMALL_H) == 0
    config = OspreyConfig.model_validate(yaml.safe_load(_text(rig)))
    assert config.installed_models[-1] == SMALL_H


@pytest.mark.parametrize(
    "raw",
    [
        {},
        {"resources": {"gpu": "nvidia"}},
        {"models": {"extraction": "granite4:small-h"}},
        {"models": {"ask": "granite4:small-h"}},
        {"models": {"extraction": "qwen2.5:14b-instruct"}},
        {"models": {"ask": "qwen2.5:7b-instruct", "extraction": "granite4:micro"}},
        {"models": {"extraction": "granite4:small-h"}, "resources": {"gpu": "nvidia"}},
    ],
)
def test_the_always_installed_models_are_the_schemas(raw: dict[str, object]) -> None:
    """The command reads `osprey.yaml` with PyYAML alone; it must reach the schema's own extraction and Ask
    models, or `remove` would take away a model the deployment runs on."""
    from ospreyflow.local_models import always_installed
    from schemas.deployment import OspreyConfig

    config = OspreyConfig.model_validate(raw)
    assert always_installed(raw) == {
        "extraction": config.extraction_model,
        "ask": config.ask_model,
    }


def test_remove_refuses_when_asks_choice_cannot_be_read(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review2's M1 of step 5a: with the Conduit down or unhealthy, Ask's choice cannot be read. `remove`
    refuses, changing nothing and running nothing, rather than delete the model Ask may run on. No flag
    overrides it."""
    listed = OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
    _installed(rig, listed)
    rig.responses["status"] = [(1, "no such service: api")]
    assert rig("models", "remove", SMALL_H) == 1
    said = capsys.readouterr()
    words = said.out + said.err
    assert "which model ask runs on could not be read" in words.lower(), words
    assert "ospreyflow start" in words and "Admin › Models" in words, words
    assert "nothing was changed" in words.lower()
    assert _text(rig) == listed
    assert rig.runner.calls == []


def test_an_engine_named_like_the_line_is_not_asks_choice(rig: Rig) -> None:
    """Review2's S3: the line is `ask:model <name>`, prefixed as `default:<role>` is, so an engine named
    `ask-model` (its state printed `ask-model set`) is never read as Ask's choice."""
    listed = OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
    _installed(rig, listed, STATUS + "ask-model set\n")
    assert rig("models", "remove", SMALL_H) == 0


def test_an_inline_models_mapping_is_a_shape_not_edited(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review2's S1: `models: {}` once passed the read-back with a second `models:` block appended."""
    inline = OPERATORS.replace("models:\n  local_only: true\n", "models: {}\n")
    _installed(rig, inline)
    assert rig("models", "add", SMALL_H) == 1
    said = capsys.readouterr()
    assert "by hand" in said.out + said.err, said
    assert _text(rig) == inline
    assert rig.runner.calls == []


@pytest.mark.parametrize("action", ["add", "remove"])
def test_a_failed_apply_says_what_is_left_and_what_to_run(
    rig: Rig, capsys: pytest.CaptureFixture[str], action: str
) -> None:
    """Review2's S2: `osprey.yaml` is edited before the apply; if the apply fails, it says so."""
    listed = OPERATORS.replace("models:\n", f"models:\n  local: [{SMALL_H}]\n", 1)
    _installed(rig, OPERATORS if action == "add" else listed)
    rig.runner.fail["--reapply"] = 3
    assert rig("models", action, SMALL_H) != 0
    said = capsys.readouterr()
    words = said.out + said.err
    state = "now lists" if action == "add" else "no longer lists"
    assert (
        f"osprey.yaml {state} {SMALL_H}" in words
        and "run ospreyflow apply again" in words
    ), words
    assert not any(c.argv[-2:] == ["rm", SMALL_H] for c in rig.runner.calls)


def test_a_refused_gpu_check_after_the_edit_says_what_was_done(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review2's S of step 5a r2: `osprey.yaml` is edited before `apply`'s GPU check; when that check refuses, the
    words are true to it: the file lists the model, the apply did not run, and what to do. Never "Nothing was
    changed"."""
    gpu = OPERATORS.replace("network:\n", "resources:\n  gpu: nvidia\nnetwork:\n")
    _installed(rig, gpu)
    rig.probes.missing.add("nvidia-smi")
    assert rig("models", "add", SMALL_H) == 1
    said = capsys.readouterr()
    words = said.out + said.err
    assert "Nothing was changed" not in words, words
    assert (
        f"osprey.yaml now lists {SMALL_H}" in words and "ospreyflow apply" in words
    ), words
    assert not any("--reapply" in c.argv for c in rig.runner.calls)
