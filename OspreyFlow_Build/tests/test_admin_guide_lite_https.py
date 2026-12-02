"""The administration guide's §1 and §1a.1 say the address a Lite install writes (B20; the owner's
ruling R2 of 1 December 2026; rule 12).

Lite is served over HTTPS with a certificate authority the install makes on the computer: the
install writes `https://ospreyflow.localhost` (`ospreyflow.home.LITE_ORIGIN`), and a named
deployment `https://<name>.localhost:<port>` (`ospreyflow.deployments.default_address`). The guide said "Lite
serves plain HTTP" and "Lite has no HTTPS option" after both had stopped being true. Each address is
read from the code, so the guide and the install cannot disagree again unseen.
"""

from __future__ import annotations

from pathlib import Path

from ospreyflow.deployments import default_address
from ospreyflow.home import LITE_ORIGIN

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"
GUIDE = (CORE / "docs" / "administration-guide.md").read_text(encoding="utf-8")


def _section(heading: str, following: str) -> str:
    start = GUIDE.index(heading)
    return GUIDE[start : GUIDE.index(following, start)]


SECTION_1 = _section("## 1. Choosing a mode\n", "### 1a.1 ")
SECTION_1A1 = _section("### 1a.1 ", "\n## ")


def test_section_1_gives_lite_the_address_the_install_writes() -> None:
    assert LITE_ORIGIN.startswith("https://")
    (row,) = [line for line in SECTION_1.splitlines() if line.startswith("| Its address |")]
    assert f"`{LITE_ORIGIN}`" in row.split("|")[2], row
    assert "**Lite serves HTTPS**" in SECTION_1


def test_section_1_no_longer_says_lite_is_plain_http_alone() -> None:
    gone = ("Lite serves plain HTTP", "Lite has no HTTPS option", "`http://ospreyflow.localhost`")
    for words in gone:
        assert words not in SECTION_1, words


def test_section_1a1_gives_a_named_deployment_the_address_the_install_writes() -> None:
    shape = default_address("<name>", 1).replace(":1", ":<the next free port>")
    assert f"by default `{shape}`" in SECTION_1A1, shape
