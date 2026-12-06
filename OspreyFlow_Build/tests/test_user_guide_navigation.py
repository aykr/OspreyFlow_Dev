"""The user guide's navigation of the Glass (ADR-145 Amendment 15, the owner's navigation decision of 13 November 2026): the
screenshots of the navigation Amendment 15 replaced are marked for a new capture.

Until 0.7.5 slice D3 this file also held §3 and §5 to the lists the React workspace drew its rail, view switch, case line and
selection bar from (`railLayout.ts`, `ContextBanner.tsx`, `selectionActions.ts`, `GlassCanvas.tsx`, `TopBar.tsx`). The React
workspace is deleted (the owner's ruling F3 of 1 December 2026), and those cases with it: the guide's description of the
navigation is owed a rewrite against the page service's frame, which no case here holds yet.
"""

from __future__ import annotations

import re

from tests.test_guides_cloud_platform import USER


def test_the_old_navigation_s_screenshots_are_marked_for_a_new_capture() -> None:
    marked = re.findall(r"<!-- needs a new capture[^>]*-->\n!\[[^\]]*\]\((images/user/[^)]+)\)", USER)
    # The exact set, so a marker dropped or added is a change made here on purpose: Amendment 15's five (04, 05, 06, 12, 16)
    # and the eight 0.7.5's pages marked since (the guides lane, `2627cd48a`, `7411e812e`). A recapture takes its number out: 05 (the
    # live graph) and 17 (the Inspector) were recaptured as group 4 lays them out (`45dc90880`, G4 GRAPH d).
    held = {"04", "06", "09", "12", "13", "16", "22", "23", "24", "25", "26"}
    found = [m.split("/")[-1][:2] for m in marked]
    assert len(found) == len(set(found)), f"a screenshot is marked twice: {sorted(found)}"
    assert set(found) == held, f"no longer marked: {sorted(held - set(found))}; newly marked: {sorted(set(found) - held)}"
