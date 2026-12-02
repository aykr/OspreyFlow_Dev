"""The user guide's §5.5, search, held to the Conduit as v0.5.2's step 3e′ built it (ADR-145 Amendment 15 Part A; spec 02
§2.0c): the over-long query's refusal naming its limit, the Conduit's other refusals, the fallback's one line and what it
cannot do, and the suggestions' limits. The guide's sentence turns red when the Conduit changes (rule 12). Code is matched
with its whitespace folded, so a reflow of the source is not a change of what it does.

Until 0.7.5 slice D3 this file also held §5.5 to the React workspace's results page and search box (`SearchResults.tsx`,
`GlobalSearch.tsx`, `SearchFilters.tsx`, `App.tsx`). The React workspace is deleted (the owner's ruling F3 of 1 December
2026), and those cases and assertions with it: the page service's search page is held by its own scenario
(`glass_trees/test_govuk_search_scenario.py`).
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"
GUIDE = (CORE / "docs" / "user-guide.md").read_text(encoding="utf-8")
API = CORE / "services" / "api"


def fold(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def _read(path: Path) -> str:
    return fold(path.read_text(encoding="utf-8"))


SERVICE = (API / "search_service.py").read_text(encoding="utf-8")
ROUTES = (API / "app.py").read_text(encoding="utf-8")


def results_text(guide: str = GUIDE) -> str:
    """§5.5's paragraphs on the results page, from their bold lead to *Add many from a list*, whitespace folded."""
    start, end = guide.index("**The results page.**"), guide.index("**Add many from a list.**")
    assert guide.index("### 5.5 Search") < start < end < guide.index("### 5.6"), "the results page, in §5.5"
    return fold(guide[start:end])


def _constants(source: str) -> dict[str, object]:
    """A module's top-level constants, read without importing it (the search service imports the index's client)."""
    found: dict[str, object] = {}
    for node in ast.parse(source).body:
        if isinstance(node, ast.AnnAssign):
            target = node.target
        elif isinstance(node, ast.Assign):
            target = node.targets[0]
        else:
            continue
        if isinstance(target, ast.Name) and node.value is not None:
            try:
                found[target.id] = ast.literal_eval(node.value)
            except ValueError:
                pass
    return found


def _function(source: str, name: str) -> str:
    """One function's source, whitespace folded."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return fold(ast.get_source_segment(source, node) or "")
    raise AssertionError(f"no function {name}")


def _template(words: str) -> str:
    """A screen template literal's text with each placeholder written as the guide writes it, '…'."""
    return re.sub(r"\$\{[^}]+\}", "…", words)


SERVICE_CONSTANTS = _constants(SERVICE)


def suggestions_text(guide: str = GUIDE) -> str:
    """§5.5's first paragraph, the box's suggestions, whitespace folded."""
    start = guide.index("Press `/` anywhere (outside a text box) to search.")
    assert guide.index("### 5.5 Search") < start < guide.index("**The results page.**")
    return fold(guide[start : guide.index("\n\n", start)])


def test_section_5_5_gives_the_search_s_limit_and_its_refusal_as_the_schema_does() -> None:
    """A query over `MAX_QUERY_CHARS` is refused by the request's own schema."""
    from schemas.search import MAX_QUERY_CHARS, SearchPageRequest

    limits = [getattr(m, "max_length", None) for m in SearchPageRequest.model_fields["query"].metadata]
    assert limits.count(MAX_QUERY_CHARS) == 1
    text = results_text()
    assert f"A search can be at most {MAX_QUERY_CHARS} characters." in text
    assert "saying the limit and how many characters yours has, and is never cut short: shorten it and press Enter again" in text


def test_section_5_5_quotes_the_conduit_s_other_refusals_in_its_words() -> None:
    check = _function(SERVICE, "_check")
    assert 'raise ValueError("the date filter ends before it starts")' in check
    assert 'f"results are listed {q.MAX_DEPTH} deep at most; narrow the search to see further"' in check
    route = _function(ROUTES, "search_route")
    assert "except ValueError as exc: raise HTTPException(status_code=422, detail=str(exc)) from exc" in route, "the words reach the page as the detail"
    depth = _constants((API / "search_index_query.py").read_text(encoding="utf-8"))["MAX_DEPTH"]
    text = results_text()
    assert '("the date filter ends before it starts")' in text
    assert f'("results are listed {depth} deep at most; narrow the search to see further")' in text


def test_section_5_5_quotes_the_fallback_s_line_and_says_what_it_cannot_do() -> None:
    reasons, dates_line = SERVICE_CONSTANTS["LIMITED_REASONS"], SERVICE_CONSTANTS["DATES_NOT_APPLIED"]
    depth = SERVICE_CONSTANTS["FALLBACK_DEPTH"]
    fallback = _function(SERVICE, "_from_graph")
    for code in (
        "one_past = SearchRequest.model_construct(query=request.query, limit=FALLBACK_DEPTH + 1)",
        "found = (await search(graph, one_past, principal)).nodes",
        "found = found[:FALLBACK_DEPTH]",
        "limited=True,",
        "counts_exact=False,",
        "DatasetFilter(id=d, name=n, count=None)",
        "dates=None,",
        "if request.filters.date_from or request.filters.date_to: reason += DATES_NOT_APPLIED",
    ):
        assert code in fallback, code
    text = results_text()
    assert f'the page says so in one line, such as "{reasons["no_index"]}"' in text
    assert f"looks no further than the first {depth} exact matches" in text
    assert "Its counts are of those, and always marked incomplete; the datasets are offered without counts, and there are no dates to filter by." in text
    assert f'A date filter already set is not applied, and the line then adds "{dates_line.strip()}"' in text


def test_section_5_5_says_the_fallback_pages_only_while_records_remain_and_where_its_depth_ends_the_list() -> None:
    """Studio's paging fix: `more` only when a further page holds records, and the depth's line on the page that ends
    a list the fallback's depth cut short."""
    depth, line = SERVICE_CONSTANTS["FALLBACK_DEPTH"], SERVICE_CONSTANTS["DEPTH_REACHED"]
    fallback = _function(SERVICE, "_from_graph")
    for code in (
        "reached = len(found) > FALLBACK_DEPTH",  # one past the depth: exactly the depth is a whole list
        "more = len(found) > start + size reason = LIMITED_REASONS[why]",  # the whole statement: nothing or-ed on
        "if reached and not more: reason += DEPTH_REACHED.format(depth=FALLBACK_DEPTH)",
        "more=more,",
    ):
        assert code in fallback, code
    function = next(n for n in ast.walk(ast.parse(SERVICE)) if isinstance(n, ast.AsyncFunctionDef) and n.name == "_from_graph")
    sets_more = [
        n for n in ast.walk(function)
        if (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "more" for t in n.targets))
        or (isinstance(n, (ast.AugAssign, ast.AnnAssign, ast.NamedExpr)) and getattr(n.target, "id", None) == "more")
    ]
    assert len(sets_more) == 1, "more set once, so nothing later offers a page past the records"
    # The cut is known only before the list is cut to the depth: reached first, then the cut.
    assert fallback.index("reached = len(found) > FALLBACK_DEPTH") < fallback.index("found = found[:FALLBACK_DEPTH]")
    # Today's search hands the graph the limit it is given, uncut, so the one past the depth can come back.
    today = _function((API / "search.py").read_text(encoding="utf-8"), "search")
    assert "nodes = await graph.search_nodes(request.query, principal, limit=request.limit)" in today
    assert "nodes = _merged(nodes, more)[: request.limit]" in today and "min(" not in today
    # `reached` is of the 100 before the dataset and group filters: the line stands on a narrowed list's last page too.
    assert fallback.index("reached = len(found) > FALLBACK_DEPTH") < fallback.index("if wanted: found = [")
    text = results_text()
    assert "**Next page** is offered only while a further page holds records" in text
    assert f"where the search found more than {depth}, the last page's line adds \"{line.format(depth=depth).strip()}\", even when a dataset or a group has narrowed the list." in text


def test_section_5_5_gives_the_box_s_limits_as_the_code_holds_them() -> None:
    """With an index, a *Starts with* prefix of at most `PREFIX_MAX_CHARS`, a longer one refused in the Conduit's own words;
    the limited line for a *Starts with* the graph answered, never for *Contains* or *Exact*."""
    mapping = (CORE / "services" / "search_index" / "mapping.py").read_text(encoding="utf-8")
    limit = re.search(r"^PREFIX_MAX_CHARS = (\d+)$", mapping, re.MULTILINE)
    query = fold((API / "search_index_query.py").read_text(encoding="utf-8"))
    refusal = 'raise ValueError(f"a suggestion is at most {PREFIX_MAX_CHARS} characters")'
    assert limit and "if len(prefix) > PREFIX_MAX_CHARS: " in query and refusal in query
    # The route sends the words as the 422's detail.
    assert "except ValueError as exc: raise HTTPException(status_code=422, detail=str(exc)) from exc" in fold(
        (API / "app.py").read_text(encoding="utf-8")
    )
    assert (f"A *Starts with* search is at most {limit.group(1)} characters where there is an index; a longer one is "
            f'refused in the Conduit\'s words, "a suggestion is at most {limit.group(1)} characters".') in suggestions_text()  # fmt: skip
    assert 'limited = request.mode == "starts_with"' in SERVICE
    assert "Where the search index cannot answer a *Starts with* search, the box says why" in suggestions_text()
