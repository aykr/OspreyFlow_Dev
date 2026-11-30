"""*Admin › Themes*' command line (`06_DECISIONS.md` ADR-152 Amendment 6 point 10, the owner's answer
9; Scenario TH, row TH26; slice AD4a2): `python -m services.api.appearance_admin show [--json]`,
`reset --by <who>` and `logo <file> --by <who>` / `logo --remove --by <who>`, each answer in fixed
words, exit 0 or 1; the same code and the same checks as *Admin › Themes*, and every change audited
under `command-line:<who>`, so a reader of the audit can tell it from a signed-in change.

The module's `_run` is given the admin it would open in the Conduit's container (`open_admin`), on a
temporary folder with a stand-in audit.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import pytest
from services.api import appearance_admin
from services.api.appearance_admin import AppearanceAdmin, AppearanceFile, command_parser

from schemas.appearance import ThemesSettings
from schemas.deployment import AppearanceConfig
from tests.services.api.test_appearance_admin import InMemoryAudit
from tests.services.api.test_appearance_logo import png, svg

INSTALLED = AppearanceConfig(brand="govuk", service_name="Supplier deliveries", phase="beta")


@pytest.fixture
def admin(tmp_path: Path) -> AppearanceAdmin:
    return AppearanceAdmin(
        installed=INSTALLED,
        settings_file=AppearanceFile(tmp_path / "appearance-settings"),
        audit=InMemoryAudit(),
    )


def _run(admin: AppearanceAdmin, *argv: str) -> int:
    return asyncio.run(appearance_admin.run(admin, list(argv)))


def test_show_says_osprey_yaml_is_in_force_until_the_file_exists(
    admin: AppearanceAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _run(admin, "show") == 0
    out = capsys.readouterr().out
    assert "osprey.yaml's appearance is in force." in out
    assert "service_name: Supplier deliveries" in out
    assert _run(admin, "show", "--json") == 0
    shown = json.loads(capsys.readouterr().out)
    assert shown["in_force_from"] == "osprey.yaml" and shown["changed_on"] is None
    assert shown["themes"]["service_name"] == "Supplier deliveries"
    assert shown["brand"] == "govuk" and shown["logo"] is None


def test_show_says_when_the_file_is_in_force_and_the_day(
    admin: AppearanceAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    asyncio.run(admin.change("admin-1", ThemesSettings(service_name="Order tracking")))
    assert _run(admin, "show", "--json") == 0
    shown = json.loads(capsys.readouterr().out)
    assert shown["in_force_from"] == "Admin › Themes"
    assert len(shown["changed_on"]) == 10 and shown["changed_on"][4] == "-"
    assert shown["themes"] == {"service_name": "Order tracking", "organisation": None,
                               "phase": "none", "banner_text": None,
                               # The wider list (slice AD4e), every key said, unset ones as none.
                               "header_links": None, "footer_links": None, "footer_statement": None,
                               "sign_in_sentence": None, "accessibility_statement": None,
                               "privacy_notice": None, "cookies": None}  # fmt: skip
    assert _run(admin, "show") == 0
    assert f"Admin › Themes changed the appearance on {shown['changed_on']}." in capsys.readouterr().out


def test_reset_puts_osprey_yaml_back_in_force_and_is_audited(
    admin: AppearanceAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    """TH26 (Amendment 6's test): the file and the logo gone; osprey.yaml's keys in force; one
    `appearance_reset` row naming `command-line:test-operator`."""
    asyncio.run(admin.change("admin-1", ThemesSettings(service_name="Order tracking")))
    assert _run(admin, "logo", str(_written(admin, png(20, 20), "logo.png")), "--by", "test-operator") == 0
    folder = admin._file.path.parent
    assert (folder / "appearance-logo.png").exists()
    audit: InMemoryAudit = admin._audit  # type: ignore[assignment]
    rows = len(audit.rows)
    assert _run(admin, "reset", "--by", "test-operator") == 0
    assert "osprey.yaml's appearance is in force again." in capsys.readouterr().out
    assert not (folder / "appearance.yaml").exists()
    assert not list(folder.glob("appearance-logo.*"))
    assert admin.in_force() == INSTALLED and admin.told().logo is None
    reset = audit.rows[rows:]
    assert [r["action"] for r in reset] == ["appearance_reset"]
    assert reset[0]["principal"].id == "command-line:test-operator"
    assert reset[0]["resolved_query"]["previous"]["service_name"] == "Order tracking"
    assert reset[0]["resolved_query"]["previous_logo_sha256"] is not None


def test_reset_with_nothing_to_reset_says_so_and_writes_no_row(
    admin: AppearanceAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _run(admin, "reset", "--by", "test-operator") == 0
    assert "There is nothing to reset: osprey.yaml's appearance is in force." in capsys.readouterr().out
    assert admin._audit.rows == []  # type: ignore[attr-defined]


def test_a_reset_whose_audit_cannot_be_written_does_not_stand(
    admin: AppearanceAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    asyncio.run(admin.change("admin-1", ThemesSettings(service_name="Order tracking")))
    before = admin._file.path.read_bytes()
    admin._audit.failing = True  # type: ignore[attr-defined]
    assert _run(admin, "reset", "--by", "test-operator") == 1
    assert "nothing was changed" in capsys.readouterr().err
    assert admin._file.path.read_bytes() == before


def _written(admin: AppearanceAdmin, data: bytes, name: str) -> Path:
    path = admin._file.path.parent.parent / name
    path.write_bytes(data)
    return path


def test_logo_runs_the_same_checks_and_is_audited_under_the_command_line(
    admin: AppearanceAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    bad = _written(admin, svg('<g><script>alert(1)</script></g>'), "bad.svg")
    assert _run(admin, "logo", str(bad), "--by", "test-operator") == 1
    assert "The logo holds a script element, which is refused." in capsys.readouterr().err
    assert admin.told().logo is None
    good = _written(admin, svg(), "good.svg")
    assert _run(admin, "logo", str(good), "--by", "test-operator") == 0
    assert admin.told().logo is not None
    assert _run(admin, "logo", "--remove", "--by", "test-operator") == 0
    assert admin.told().logo is None
    audit: InMemoryAudit = admin._audit  # type: ignore[assignment]
    assert [r["principal"].id for r in audit.rows] == ["command-line:test-operator"] * 2
    not_one = _written(admin, b"GIF89a", "logo.gif")
    assert _run(admin, "logo", str(not_one), "--by", "test-operator") == 1
    assert "The logo must be a PNG (image/png) or an SVG (image/svg+xml)." in capsys.readouterr().err
    assert _run(admin, "logo", str(admin._file.path.parent / "absent.png"), "--by", "x") == 1


def test_every_change_names_who_made_it() -> None:
    parser = command_parser()
    for argv in (["reset"], ["logo", "a.png"], ["logo", "--remove"]):
        with pytest.raises(SystemExit):
            parser.parse_args(argv)
    assert parser.parse_args(["show"]).verb == "show"
