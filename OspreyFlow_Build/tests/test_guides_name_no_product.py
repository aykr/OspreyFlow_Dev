"""The guides say "the service", never the product's name, outside their title page (FC17 part 3; the owner's ruling
R102: the service name is "used for every name a person sees: header, titles, emails, welcome, guides", and internal
names stay; the adviser's answer of 6 December 2026, option (ii)). The guides are PDFs built once, before a
deployment's service name is known, so they name the service as "the service".

What may name the product:
- the guide's title (its `# ` heading) and its document control (the release it describes), the title page;
- code: a fenced block, an inline code span and a link's target (an internal name: the `ospreyflow` command, a
  folder such as `OspreyFlow_Core`, a path), as R102 keeps them.

Everything else a reader reads is checked. What a mistake would do, and the case that catches it:
- a guide's sentence naming the product (`test_no_guide_names_the_product_outside_its_title_page`);
- the check reading nothing, or the title page, a code span or a link's target read as text
  (`test_the_check_finds_the_product_in_a_sentence_in_the_guides_own_shape`).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

DOCS = Path(__file__).resolve().parents[2] / "OspreyFlow_Core" / "docs"
GUIDES = ("user-guide.md", "administration-guide.md", "architecture-guide.md", "developer-guide.md")
#: The product's name; not a folder (`OspreyFlow_Core`) or the app role's name (`OspreyFlow.Run`), both internal.
PRODUCT = re.compile(r"\bOspreyFlow\b(?!_|\.Run)")


def named_lines(markdown: str) -> list[tuple[int, str]]:
    """Each line, outside the title page and code, that names the product, with its number."""
    found: list[tuple[int, str]] = []
    fenced = False
    control = False
    for number, line in enumerate(markdown.splitlines(), start=1):
        if line.lstrip().startswith(("```", "~~~")):
            fenced = not fenced
            continue
        if "<!-- document-control:begin -->" in line:
            control = True
        if "<!-- document-control:end -->" in line:
            control = False
            continue
        if fenced or control or line.startswith("# "):
            continue
        text = re.sub(r"`[^`]*`", "", line)  # inline code: an internal name
        text = re.sub(r"\]\([^)]*\)", "]", text)  # a link's target
        text = re.sub(r"<[^>]+>", "", text)  # markup's own names
        if PRODUCT.search(text):
            found.append((number, line.strip()))
    return found


@pytest.mark.parametrize("guide", GUIDES)
def test_no_guide_names_the_product_outside_its_title_page(guide: str) -> None:
    lines = named_lines((DOCS / guide).read_text(encoding="utf-8"))
    assert lines == [], f"{guide}: {len(lines)} line(s) name the product, first {lines[:5]}"


def test_the_check_finds_the_product_in_a_sentence_in_the_guides_own_shape() -> None:
    """Rule 15, planted in the guides' own shape: a title, a document control naming the release, a fenced block,
    inline code, a link to a folder, and one sentence naming the product. Only the sentence is found."""
    planted = "\n".join([
        "# OspreyFlow user guide",
        "<!-- document-control:begin -->",
        "| Release | OspreyFlow 0.7.5 |",
        "<!-- document-control:end -->",
        "Run `ospreyflow start` from `OspreyFlow_Core`, as [the README](../OspreyFlow_Core/README.md) says.",
        "```",
        "OspreyFlow_Core/scripts/seed_pid.py",
        "OspreyFlow serves the pages",
        "```",
        "Sign in to OspreyFlow with your account.",
    ])  # fmt: skip
    assert named_lines(planted) == [(10, "Sign in to OspreyFlow with your account.")]
    assert all(named_lines((DOCS / g).read_text(encoding="utf-8")) is not None for g in GUIDES)


def test_the_administration_guide_says_a_new_name_reaches_sign_in_at_repair_sign_in() -> None:
    """The adviser's answer (b), 6 December 2026 (FC17 part 3): the Conduit holds no right over the sign-in realm, so a name saved in
    Admin › Themes reaches the sign-in page and the emails when an operator runs `ospreyflow repair-sign-in`; the guide says so, as
    the Themes page does on a save that changes the name."""
    guide = (DOCS / "administration-guide.md").read_text(encoding="utf-8")
    assert (
        "A name saved in *Admin › Themes* reaches the sign-in page and the emails when an operator runs "
        "`ospreyflow repair-sign-in`" in guide
    )
