# IS4a, round 5: the escaping check shown red (the owner's word, 29 November 2026; a security rule unproven, so fixed before merge)

IS4a's verifier, at `8e2cbce606`, found one gap in a test: in the scenario gate, the branch of `source_problems` that refuses `|safe` or `|length` in a template has never been shown red. It is the check that a page's words are escaped and that it states no count. That leaves a security rule unproven, so under the owner's 09:50 ruling it is fixed before merge, not sent to the backlog. **This round is the one row below and nothing else. No page code.**

| # | Do | Done when |
| --- | --- | --- |
| 1 | **A planted-fault case for `source_problems`' refusal of `|safe` and of `|length`,** each at the real call site (rule 15): the real template sources with one `|safe`, and separately one `|length`, added where a page's words or a count would be drawn. Each must turn the check red for the reason it names, not by a fallthrough. | Both plants are red, and the real tree is green. Give the commands and the failing lines. Your frozen checks are green. |
