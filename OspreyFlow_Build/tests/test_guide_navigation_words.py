"""The Glass's navigation as the administration, developer and architecture guides and both websites name it (ADR-145
Amendments 12 and 15; the docs lane's step 5 sweep, part 3), held to the page service's Admin sections (rule 12):

- the questions panel is called by its label (*Ask & Chat*), never by a name it had before Amendment 12 ("Questions",
  "Ask the case");
- an Admin section is named as the page service's section modules label it (`apps/pages/server/admin/*.ts`: "Admin →
  Operations", never "Schedules and runs");
- "view" means a saved view alone (ADR-145 Amendment 17, ADR-144 Amendment 6): no guide, the user guide among them,
  names *More views*, *Views in this case*, the graph toolbar's withdrawn *Views* menu or *Clear view*, and nor does
  the Glass, held both ways.

Until 0.7.5 slice D3 the React workspace's `railLayout.ts` and `sections.json` were read too, and a view was never to be said
to be on its rail. The React workspace is deleted (the owner's ruling F3 of 1 December 2026), and the rail with it: the cases
that read it were withdrawn, and what the guides say of the page service's frame is owed a check of its own.
"""

from __future__ import annotations

import re
from pathlib import Path

from tools.layout import PAGES_COPY_ROOTS

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"
DOCS = CORE / "docs"
USER_GUIDE = DOCS / "user-guide.md"
SITES_BUILD = Path(__file__).resolve().parents[1] / "marketing_site" / "sites" / "build.py"
#: Every place held here, by name.
GUIDES = {name: DOCS / f"{name}-guide.md" for name in ("administration", "developer", "architecture")}
GUIDES["demo"] = CORE / "DEMO_GUIDE.md"
#: The names the questions panel had before Amendment 12 renamed it (ADR-145 Amendment 12: "Questions renamed").
OLD_QUESTIONS_NAMES = ("Ask the case", "Questions panel", "Questions and Ask", "<strong>Questions.</strong>",
                       "Questions: an answer")  # the last, the questions figure's caption and alternative text
#: The names "view" had before ADR-145 Amendment 17 kept it for saved views: the other ways to show the case, the case
#: line's button, the graph toolbar's menu (withdrawn, ADR-144 Amendment 6) and the selection's clearing.
OLD_VIEW_NAMES = ("More views", "Views in this case", "**Views ▾**", "**Views** menu", "Clear view",
                  "Nothing in a view changes the case", "**Back to the case**")
#: The same, as the Glass would draw them: a label or text on screen.
OLD_VIEW_WORDS = ("More views", "Views in this case", "Clear view", "Nothing in a view changes the case")


ADMIN_SECTIONS = [
    # The page service's own Admin sections (`apps/pages/server/admin/*.ts`), each labelled as its section declares it.
    m.group(1)
    for p in sorted((CORE / "apps" / "pages" / "server" / "admin").glob("*.ts"))
    for m in re.finditer(r'^  label: "([^"]+)",$', p.read_text(encoding="utf-8"), re.M)
]


def prose(text: str) -> str:
    """A guide without its document-control table (which records what earlier versions said), whitespace folded."""
    text = re.sub(r"<!-- document-control:begin -->.*?<!-- document-control:end -->", " ", text, flags=re.DOTALL)
    return re.sub(r"\s+", " ", text)


def sentences(text: str) -> list[str]:
    return re.split(r"(?<=[.!?])\s+(?=[A-Z*])", text)


def places(guides: dict[str, str]) -> dict[str, str]:
    return {name: prose(text) for name, text in guides.items()}


def read_all() -> dict[str, str]:
    found = {name: path.read_text(encoding="utf-8") for name, path in GUIDES.items()}
    found["sites"] = SITES_BUILD.read_text(encoding="utf-8")
    # The pages as generated too, so a page edited by hand or left unbuilt is read as it would be published.
    pages = sorted(p for site in ("org", "net") for p in (SITES_BUILD.parent / site).glob("*.html"))
    found["pages"] = "\n\n".join(p.read_text(encoding="utf-8") for p in pages)
    return found


def old_question_names(texts: dict[str, str]) -> list[str]:
    return [f"{name}: {old!r}" for name, text in places(texts).items() for old in OLD_QUESTIONS_NAMES if old in text]


def old_view_names(texts: dict[str, str]) -> list[str]:
    return [f"{name}: {old!r}" for name, text in places(texts).items() for old in OLD_VIEW_NAMES if old in text]


def _screen_text(source: str) -> str:
    """A source file without its comments: what it can put on screen, not what it says about itself."""
    source = re.sub(r"/\*.*?\*/", " ", source, flags=re.DOTALL)
    source = re.sub(r"\{/\*.*?\*/\}", " ", source, flags=re.DOTALL)
    source = re.sub(r"\{#.*?#\}|<!--.*?-->", " ", source, flags=re.DOTALL)  # a template's comments (the pages service)
    return re.sub(r"(?m)(^|[^:\"'`])//.*$", r"\1", source)


def old_view_words_on_screen(sources: dict[str, str]) -> list[str]:
    return [f"{name}: {old!r}" for name, source in sources.items() for old in OLD_VIEW_WORDS
            if old in re.sub(r"\s+", " ", _screen_text(source))]  # fmt: skip


#: The Glass's sources: the shared package (ADR-152 decision 6; the PL4d2 clients return headlines and errors a person reads),
#: and the pages service's templates and modules, which draw the words on the server (IS5a0 brief item 6). A file is named by
#: its place under its root.
GLASS_ROOTS = (CORE / "packages" / "glass-shared" / "src", *(CORE / r for r in PAGES_COPY_ROOTS))


def glass_sources(roots: tuple[Path, ...] = GLASS_ROOTS) -> dict[str, str]:
    """Every source, keyed by its place under its root. A place that two roots both hold is kept under both: the later
    root's copy is keyed `shared:<place>`, so neither hides the other (found in review: a plain dict key dropped four)."""
    found: dict[str, str] = {}
    for root in roots:
        for p in sorted({*root.rglob("*.ts*"), *root.rglob("*.njk")}):
            name = p.relative_to(root).as_posix()
            while name in found:  # a place under two roots is kept under each, never one hiding the other
                name = f"shared:{name}"
            found[name] = p.read_text(encoding="utf-8")
    return {name: text for name, text in found.items()
            if ".test." not in name and not name.startswith("test") and "/test" not in name}  # fmt: skip


def admin_sections_misnamed(texts: dict[str, str]) -> list[str]:
    """Each "Admin → X" or "Admin › X" that names no section by its label: what follows the arrow, a name (a capital
    first), must begin with one of `sections.json`'s labels. A mention inside a quotation is the code's own words,
    which a guide quotes exactly, so it is left to the code ("Admin → the Conduit" is a flow, not a screen)."""
    labels = sorted(ADMIN_SECTIONS, key=len, reverse=True)
    found = []
    for name, text in texts.items():
        text = re.sub(r"<!-- document-control:begin -->.*?<!-- document-control:end -->", " ", text, flags=re.DOTALL)
        # Appendix A is generated from the schema's own descriptions (tools.admin_guide_options, held by
        # test_admin_guide.py): its words are the schema's, changed there.
        text = re.sub(r"^## Appendix A\b.*?(?=^## |\Z)", " ", text, flags=re.DOTALL | re.MULTILINE)
        for paragraph in (" ".join(p.split()) for p in re.split(r"\n\s*\n", text)):
            for m in re.finditer(r"Admin (?:→|›) \*{0,2}(?=[A-Z])", paragraph):
                if paragraph.count('"', 0, m.start()) % 2:
                    continue
                after = paragraph[m.end() :]
                if not any(after.startswith(label) for label in labels):
                    found.append(f"{name}: Admin → {' '.join(after.split()[:3])}")
    return found


# ---------------------------------------------------------------- the rules, against the guides and sites as they are


def test_the_sections_are_read() -> None:
    assert "Operations" in ADMIN_SECTIONS and "Roles and rights" in ADMIN_SECTIONS


def test_the_questions_panel_is_called_by_its_label() -> None:
    assert old_question_names(read_all()) == []


def test_view_means_a_saved_view_in_every_guide_and_in_the_glass() -> None:
    texts = {**read_all(), "user": USER_GUIDE.read_text(encoding="utf-8")}
    assert old_view_names(texts) == []
    sources = glass_sources()
    assert len(sources) > 100 and "home.njk" in sources, "the Glass's sources are read"
    assert old_view_words_on_screen(sources) == []


#: The six clients that moved: a folder, then each file's stem. Never written as a path (the old-path scan in
#: `glass_trees/test_glass_shared_clients.py` reads this file too, and only the package's own place may name them).
_MOVED = {"ingest": ("api",), "ingest/sources": ("api",), "ingest/releases": ("releasesApi",),
          "admin/sections": ("MapsApi", "ModelsApi"), "admin": ("updateNotice",)}  # fmt: skip
MOVED_CLIENTS = tuple(f"{folder}/{stem}.ts" for folder, stems in _MOVED.items() for stem in stems)


def test_the_glass_s_sources_include_the_clients_that_moved_to_the_shared_package() -> None:
    """The six clients moved to the shared package in PL4d2; this guard once read only the folder they left (found in review)."""
    sources = glass_sources()
    for client in MOVED_CLIENTS:
        assert client in sources, client


def test_an_old_view_word_planted_in_a_moved_client_is_found(tmp_path: Path) -> None:
    """Each moved client, copied; the same copy clean finds nothing, with a word on screen it is found, and in a comment
    (which a person never sees) it is not."""
    for client in MOVED_CLIENTS:
        real = (GLASS_ROOTS[0] / client).read_text(encoding="utf-8")
        copy = tmp_path / "src" / client
        copy.parent.mkdir(parents=True, exist_ok=True)
        copy.write_text(real, encoding="utf-8")
        assert old_view_words_on_screen(glass_sources((tmp_path / "src",))) == []
        copy.write_text(real + '\nexport const planted = "Clear view";\n', encoding="utf-8")
        assert old_view_words_on_screen(glass_sources((tmp_path / "src",))) == [f"{client}: 'Clear view'"]
        copy.write_text(real + "\n// Clear view, a comment\n", encoding="utf-8")
        assert old_view_words_on_screen(glass_sources((tmp_path / "src",))) == []
        copy.unlink()


def test_the_glass_s_sources_include_the_pages_roots() -> None:
    """The pages service's templates and modules are on-screen copy too (ADR-152 decision 6; IS5a0 brief item 6): each
    pages root is read, and the GOV.UK tree's own templates are among the sources (the Default tree's went in slice D4)."""
    assert set(PAGES_COPY_ROOTS) <= {p.relative_to(CORE).as_posix() for p in GLASS_ROOTS}
    assert {"home.njk", "error.njk", "help.njk"} <= set(glass_sources())


def test_an_old_view_word_planted_in_a_pages_root_is_found(tmp_path: Path) -> None:
    """Rule 15, one plant in each pages root: the word on screen is found, in a comment (a template's `{# #}` or an
    HTML comment, or a module's `//`) it is not, and the same file clean finds nothing."""
    for root in PAGES_COPY_ROOTS:
        folder = tmp_path / root
        folder.mkdir(parents=True)
        page = folder / ("x.ts" if root.endswith("modules") else "x.njk")
        page.write_text("<p>Clear the selection.</p>\n", encoding="utf-8")
        assert old_view_words_on_screen(glass_sources((folder,))) == []
        page.write_text("<p>Use Clear view to start again.</p>\n", encoding="utf-8")
        assert old_view_words_on_screen(glass_sources((folder,))) == [f"{page.name}: 'Clear view'"]
        comment = "// Clear view, a comment\n" if page.suffix == ".ts" else "{# Clear view #}<!-- More views -->\n"
        page.write_text(comment, encoding="utf-8")
        assert old_view_words_on_screen(glass_sources((folder,))) == []
        page.unlink()


def test_a_place_both_roots_hold_is_read_from_both(tmp_path: Path) -> None:
    """One place under two roots (as the React workspace's `layout/panelOrder.ts` hook and the package's plain half were, until
    0.7.5 slice D3): an old word on screen in either is found."""
    for planted_in in (0, 1):
        roots = (tmp_path / f"a{planted_in}", tmp_path / f"b{planted_in}")
        for n, root in enumerate(roots):
            (root / "layout").mkdir(parents=True)
            (root / "layout" / "panelOrder.ts").write_text(
                'export const word = "Clear view";\n' if n == planted_in else "export const word = 1;\n", encoding="utf-8")
        expected = "layout/panelOrder.ts" if planted_in == 0 else "shared:layout/panelOrder.ts"
        assert old_view_words_on_screen(glass_sources(roots)) == [f"{expected}: 'Clear view'"]


def test_each_admin_section_is_named_as_admin_labels_it() -> None:
    assert admin_sections_misnamed(read_all()) == []


# ---------------------------------------------------------------- each check flags what it is for (rule 15)


def test_an_old_name_for_the_questions_panel_is_flagged() -> None:
    planted = {"administration": "which also answers Ask the case and Ask to search on the local engine"}
    assert old_question_names(planted) == ["administration: 'Ask the case'"]


def test_an_old_name_for_view_is_flagged_in_a_guide() -> None:
    """The user guide's own words before ADR-145 Amendment 17 (§3, §5.2, §5.13)."""
    planted = {"user": "· Views in this case · reads ‹dataset›. **Remove from view** and **Clear view** take nodes off. "
               "**Views ▾** in the graph's toolbar, beside *Clear view*. **Ownership**, under **More views** in the Glass."}  # fmt: skip
    assert old_view_names(planted) == ["user: 'More views'", "user: 'Views in this case'", "user: '**Views ▾**'", "user: 'Clear view'"]


def test_an_old_name_for_view_on_screen_is_flagged_and_a_comment_is_not() -> None:
    """Main's own code before Amendment 17: `TopBar.tsx`'s button and `ViewLensBanner.tsx`'s note."""
    planted = {"shell/TopBar.tsx": '// under More views\n          label={moreOpen ? moreOpen.label : "More views"}',
               "views/ViewLensBanner.tsx": '{/* Views in this case */}<span>Nothing in a view changes the case.</span>',
               "views/ViewsPanel.tsx": "/* *Views in this case* (ADR-144) */ const x = 1;"}  # fmt: skip
    assert old_view_words_on_screen(planted) == [
        "shell/TopBar.tsx: 'More views'", "views/ViewLensBanner.tsx: 'Nothing in a view changes the case'"]  # fmt: skip


def test_an_admin_section_under_an_old_name_is_flagged() -> None:
    planted = {"administration": "Admin → Schedules and runs lists every one. Admin → Operations lists them too."}
    assert admin_sections_misnamed(planted) == ["administration: Admin → Schedules and runs"]


def test_a_short_name_for_a_section_is_flagged_and_a_quotation_is_not() -> None:
    """The administration guide's own shapes before the 6 December frame (ADM-FR): the section is *Roles and rights*,
    *Dashboard identities* is *Dashboards*; a refusal quoted in the code's words is the code's to change."""
    planted = {"administration": "Roles are made in *Admin › Roles*, which keeps them.\n\n"
               'An owner is refused ("is not a role Admin › Roles holds"). In *Admin › Dashboard identities* by its id.'}  # fmt: skip
    assert admin_sections_misnamed(planted) == [
        "administration: Admin → Roles*, which keeps", "administration: Admin → Dashboard identities* by"]  # fmt: skip


def test_the_document_control_table_is_not_read() -> None:
    """What an earlier version said is the record of it, not a claim about the screen."""
    planted = {"administration": "<!-- document-control:begin -->| 1.0 | Admin → Schedules and runs |"
               "<!-- document-control:end --> Admin → Operations."}  # fmt: skip
    assert admin_sections_misnamed(planted) == []
