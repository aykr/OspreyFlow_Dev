# OspreyFlow — User Guide

The service is an open-source intelligence mapping platform for crime analysis, anti-money-laundering,
fraud detection, and event monitoring and alerting.

For analysts: the people who investigate in the service. It covers signing in, the four places,
cases and their views, the graph, the map, the timeline, drawing boards and the case's figures,
monitoring and alerts, and how the service decides what you can see. It describes what is built, and
says plainly where something is not yet ("coming").

The other guides in this folder are the [administration guide](administration-guide.md), for
whoever installs and runs the service, the [developer guide](developer-guide.md), for data
engineers, and the [architecture guide](architecture-guide.md), for how it is built. The screenshots show the synthetic demonstration cases; no real data appears in them.

## Why the service is built this way

Your work is only as sound as the tool that holds it, so here is what the service is built to and what each
part means for you. The [architecture guide](architecture-guide.md) (its section "Why the service is built
this way") gives the fullest account, with what holds each constraint today and what is "coming".

- **Software sovereignty.** Your organisation can inspect, modify, host and replace the software you work
  in. The software dependencies are under open-source licences, and a gate checks the build's package list
  against an allowlist on every change; it does not yet reach every package inside the images. Model
  weights, map data, fonts and base images are outside that check; a register and a gate for them are coming.
- **Data sovereignty.** The deployment is run by your organisation, on its own network, with no route out
  except the few an install and an administrator set up. A hosted model engine is an opt-in; ask your
  administrator whether one is on.
- **Privacy control.** What you see is meant to be bounded by handling markings and case membership, so a
  record you may not see is meant to be left out of what you are shown, and no count is meant to reveal it
  either. Known gaps on the read side remain, and the architecture guide lists them. One touches you if you
  can build reports: in the boards' editor a builder sees the figures behind every board, for every case and
  clearance, so that right is for people cleared for all of them.
- **Security management.** Case reads, your changes, and your report and assessment exports are
  recorded and traceable to you. Recording every model call, and every sign-in, is coming.
- **Analytical accountability.** A judgement carries its evidence and a probability band, and what a model
  suggests stays *inferred* until you confirm it (section 10).

<!-- document-control:begin -->
## Document control

**Version 2.05** · 2026-12-09 · For OspreyFlow v0.7.0 · Issued

| Version | Date | What changed |
| --- | --- | --- |
| 2.05 | 2026-12-09 | The role table's Data Engineer merges the submitted data analysts have verified (C3), as the role list says; §1.1 names the roles as the role list does ("Reports Viewer", "Data Engineer"). Version set at merge. |
| 2.04 | 2026-12-09 | §7.2 and §7.4: a rule kept just for you is yours alone: nobody else reads it, in the list, its page, the rule audit or the audit, administrators included; only you change, test or retire it; it cannot be shared ("A private rule can't be shared. Make a new rule for the case."); a leaver's is retired at **Transfer and disable**, not handed on (the owner's R202 and R208). §7.6, §7.8, §7.11 and §7.12: a draft's page has **Preview on the last 90 days**, **Test over the last 30 days** and **Deploy the rule**, deployed once tested by another holder of Deploy alert rules, never its writer, with nothing waiting (R113); the sentences saying these pages cannot preview or make a rule live are gone (FE13). Version set at merge. |
| 2.03 | 2026-12-09 | §5.4: the case's timeline page, its three views; **Over time** counts by 7 days when the case has events on more than 60 days ("Counted in 7-day periods, from ‹day›."), and its table pages at 26 periods ("Showing periods 1 to 26 of ‹N›.", **Next page**, **Previous page**), every bar drawn on each page (the owner's R208; the visual sweep's F06b). Version set at merge. |
| 2.02 | 2026-12-09 | §5.2, the timeline strip: when there is nothing to play it says why, of what is known: the case has no dated events only when its own count is none; otherwise the graph is empty, or nothing on it is dated; items drawn later bring **Play** (the visual sweep's F02). Version set at merge. |
| 2.01 | 2026-12-09 | §5.1 and §5.2: an empty graph says so and lists the case's five **Most connected** items you can see, with **Put on graph** for an Editor or Author (R201); the live graph needs the right to investigate, and without it is the same "not found" page as a case you cannot see (it no longer names the tools it leaves out); the case's views include **Submitted data**. §3: Home says what the service is for. Version set at merge. |
| 2.00 | 2026-12-09 | §1.1, **How cases and data work**, the analysts' explainer of the service's page *How this works* (the owner's R91; FE13): your units, role, clearance and codes decide what you see; cases on your units' datasets, with no sharing to set up; what you add is submitted data, verified by another analyst and merged by a data engineer (C3); dossiers and the case record; provenance. §1: you see the cases of your units. Version set at merge. |
| 1.99 | 2026-12-08 | §5.14: **Add to a board** and **Attach evidence…** from the graph's item menu and the Inspector, choosing one of your own boards or a new one; evidence is a file added on the board as submitted data (FC9; the owner's R94 (2)). Numbered at C3's merge. |
| 1.98 | 2026-12-08 | §5.14 and §5.15: a new kind of link is named on a board's link form, and **Same as…** submits two items as the same; the case's *Link types in this case* page and the graph's **Define a new link type** are gone (FC8 part 2; the owner's R94). Numbered at C3's merge. |
| 1.97 | 2026-12-08 | §5.14: what you draw on a board is submitted data, checked by another person; a board has no *Promote…* any more, and drawing needs the right to submit data (FC8; the owner's R94 and R127 Q3). Numbered at C3's merge. |
| 1.96 | 2026-12-07 | §9: the case's Reports tabs begin with **Reports**, the case's reports, then Figures, Trends, Published, Data feeds and Dashboards (FC12; relay 14:41, Q-F2). Version set at merge. |
| 1.95 | 2026-12-07 | §9.1: *Published* lists published reports beside the dossiers, newest first, as "Report · Version n"; a report opens read as it was published, its figures counted for you, and is withdrawn with a reason as a dossier is (ADR-152 Amendment 7 decision 5). |
| 1.94 | 2026-12-07 | Dossiers replace report packs (the owner's ruling R124; ADR-113 Amendment 6): §9's tabs are Figures, Trends, Published and Data feeds; §9.1 is *Published*, the case's published dossiers, read frozen and withdrawn with a reason; an alert trend is cited in a dossier; §11 exports no pack. |
| 1.93 | 2026-12-07 | §5.2: the working set's limit offers two choices, **Expand by one relationship instead** and **Run as a batch job**, and no **Save a smaller view…**; a batch job keeps what it finds with the job, for you alone, for a day, counted again as you are each time you look, and saves no view (the owner's ruling R146: no saved views of any kind in 0.7.5, a slice of a case kept in a dossier; ADR-151 Amendment 1). The graph's scripts-off sentence points to the case's map, the selection bar offers **Remove from the case**, and the case map is the case's own, with no saved view's map (FC1, C-0154). |
| 1.92 | 2026-12-07 | §6: the deployment's own model is IBM's Granite (the owner's R129): an answer's line reads "(granite4:micro)", with a GPU or without, unless your administrator chose another. |
| 1.91 | 2026-12-07 | §7's stopped reason for a watch whose owner is not held on Entra ID reads "Its owner is not held in Admin › People.", the section being called *People* (the conductor's ruling C-0832 of 7 December 2026, following the 6 December prototype's admin frame; ADR-148 Amendment 19). PDF made again. |
| 1.90 | 2026-12-07 | §9: the Figures count held rows for a data engineer who is the case's Editor or Author, not for every Editor; an Analyst sees none (ADR-112 Amendment 13; the owner's ruling R128; the conductor's C-0137a). |
| 1.89 | 2026-12-06 | §7.7: held rows are a data engineer's to see, release and reject, by the rights to read and decide them; an Analyst holds neither (ADR-112 Amendment 13; the owner's ruling R128). |
| 1.88 | 2026-12-06 | The guide says *the service* where it named the product, outside its title page and code (FC17 part 3; the owner's ruling R102: the service name is used for every name a person sees, guides included; the adviser's answer of 6 December 2026, option (ii)): a deployment names the service, and the guide is built before it is named. Internal names (the `ospreyflow` command, folders, packages, `OspreyFlow.Run`) stay. The sign-in page's words are quoted as they now are. Held by `tests/test_guides_name_no_product.py`. |
| 1.87 | 2026-12-06 | §5.2 and §5.6, the live graph as 0.7.5 group 4 lays it out (the owner's ruling R79; the agreed design): the case's views as tabs above it (**Graph**, **Map**, **Timeline**, **Board**), then one title row with the jumps, the rest under **More tools**; the Graph | Map switch replaced by the tabs (FE2, R100); the graph and its side column the window's height, the side column held in view; the legend, zoom and selection bar on the canvas, the legend with how many of each type; the selected item at the top of the Inspector, with its **Provenance**; the timeline open when the case has dated events; each fold under the graph saying what it holds. New captures of the graph and the Inspector. FE1 (R96, and the owner's ruling of 6 December): **Search this case** at the end of the row of links at the top, that row and the marking pinned as you scroll, and the case's name the main heading on its views. |
| 1.86 | 2026-12-05 | The domain packs' table: the demo case reading the crime pack is *Fenwick Moor throw-overs*, its new name. |
| 1.85 | 2026-12-05 | The graph page, the map and the trail, Rules and alerts, and Load data, as 0.7.5's pages build them (`2627cd48a`): a new §6a, *Load data: sources, pipelines and held rows*; §7 is *Rules and alerts*, with *All alert rules*, *Hotlists, and rules over several items*, *Held rows* and *Alerts from the typologies*. The switch between Graph and Map and Play on the map (R62, R68; `7411e812e`) in §5.2, §5.3 and §5.6. PDF made again. |
| 1.84 | 2026-12-03 | The table of places: the places are named for their tasks, as the one glossary has them on screen (0.7.5 slice H1, `b8ab0a2d0`): *Analyse networks*, *Load data* and *Rules and alerts* (were the Glass, the Ingest Studio and Rules and Monitoring). |
| 1.83 | 2026-12-01 | The release: the guide is for OspreyFlow v0.7.0. |
| 1.82 | 2026-11-21 | *Why OspreyFlow is built this way*: the licence line says the gate checks the build's package list against an allowlist on every change and does not yet reach every package inside the images, in place of saying every software dependency is under an open-source licence; model weights, map data, fonts and base images stay outside that check, with a register and a gate for them coming (DC1c, round 5). PDF made again. |
| 1.81 | 2026-11-21 | *Why OspreyFlow is built this way*: the privacy line says what you see is *meant to be* bounded by handling markings and case membership, and no longer states it as fact; it names the one gap that touches an analyst who can build reports, that the boards' editor shows the figures behind every board for every case and clearance (DC1c, the verifier's finding). PDF made again. |
| 1.80 | 2026-11-21 | *Why OspreyFlow is built this way*: the licence line says model weights, map data, fonts and base images are outside the check that holds it, with a register and a gate for them coming (DC1c, verifier's finding). PDF made again. |
| 1.79 | 2026-11-21 | *Why OspreyFlow is built this way*: the privacy line no longer says a count is always hidden; it says the aim and that known gaps on the read side remain (DC1c, verifier's finding). PDF made again. |
| 1.78 | 2026-11-20 | A passage, *Why OspreyFlow is built this way*, after the opening, fitted to an analyst: the five constraints and what each means for the person working in a case (DC1c). Held by `tests/test_intent_in_the_guides.py`. PDF made again. |
| 1.77 | 2026-11-16 | The header names v0.6.1, the patch to v0.6.0 (Ask & Chat a drawer by default, ADR-145 Amendment 20; search on Small and Lite fed by the Conduit, ADR-150 Amendment 4). Held by `tests/test_guides_release_header.py`. Version set at the cut. PDF made by the orchestrator at the cut. |
| 1.76 | 2026-11-16 | §6, Ask & Chat's drawer as reviewed (ADR-145 Amendment 20): Esc closes it as it closes other drawers; a marker or *Show all on graph* shows the graph with the drawer kept beside it; closing returns focus to what you opened it from. |
| 1.75 | 2026-11-16 | v0.6.1 (the owner, 16 Nov): Ask & Chat (§6) opens as a drawer beside the view again, with **Expand** to make it the page and **Show as a drawer** to turn it back, keeping your question, engine and place; Esc closes the drawer, as other drawers; a marker or *Show all on graph* keeps the drawer; each opening is the drawer, and the results' *Ask a question about '…' instead* opens the page; §3's rail row and §5.5's Ask line say so (ADR-145 Amendment 20). |
| 1.74 | 2026-11-16 | v0.6.0 (the owner, 16 Nov; built as v0.6.1's first item), the Glass's rows (ADR-145 Amendment 19, decisions 1 to 4): §3, the case line says what is on the graph, "Whole case" or "Saved view: ‹name›" with its tag, **Details ▾** and **Back to the whole case**, and stays one line on a narrow window; §5.13, no strip over the graph: *Details* holds the count of what could not be shown, that nothing changes the case, where the view came from with **← Back to the alert**, and a merged drawing's notes; focus to the saved view's name. Held by `tests/test_user_guide_navigation.py`, `tests/test_guide_navigation_words.py` and `tests/test_user_guide_saved_views.py`. §5.2, **Match strictness** is a control in the graph's toolbar, and **Hiding the toolbar**: **Hide toolbar** and **Show toolbar**, T with the graph selected, remembered for you in this browser; the Map has the buttons (ADR-145 Amendment 19, decisions 5 and 6). |
| 1.73 | 2026-11-16 | §9's **Reports**: in the boards' editor a builder sees the figures behind every board, for every case and clearance, so the right to manage dashboards is given only to people cleared for all of them (ADR-148 Amendment 21, the owner's ruling of 16 November). |
| 1.72 | 2026-11-15 | Ask & Chat (§6) opens as a page over the view, as the search results do, with **Back to** the view; the results page and the Ask page replace each other; the rail's row in §3 says so (ADR-145 Amendment 18, v0.6.0); *Show all on graph*'s words past the limit say *Save as a view* is under the answer in Ask & Chat, since the page has gone. Held by `tests/test_user_guide_ask_chat.py` and `tests/test_user_guide_ask_items.py`. Version set at merge. PDF made by the orchestrator at merge. |
| 1.71 | 2026-11-15 | §6, *An answer's items* (v0.6.0 item 5, the owner's closed list): **Show all on graph** puts an answer's items on the case's graph, selected, a saved view closed first, what it cannot show a count and past the limit nothing; **Save as a view** names the view from the question and saves it as a saved view of the case. Held by `tests/test_user_guide_ask_items.py`. Version set at merge. PDF made by the orchestrator at merge. |
| 1.70 | 2026-11-15 | §7.5: **What raises alerts** says why a hotlist or watch stopped, in the same words under *Stopped*; a stopped rule says nothing more (v0.6.0 #14, ADR-044 Amendment 1). Held by `tests/test_user_guide_alert_sources_stopped_why.py`. PDF made by the orchestrator at merge. |
| 1.69 | 2026-11-15 | The header names v0.6.0, the one release v0.5.2's work ships in (the owner's plan of 15 November); v0.5.2 is not published. Held by `tests/test_guides_release_header.py`. Version set at merge. PDF made by the orchestrator at merge. |
| 1.68 | 2026-11-15 | Ask & Chat (§6), "Earlier questions": each earlier question collapses to its line, the newest answer open, a closed line counting its proposals to decide (v0.6.0 item 3, the owner, 15 Nov). Version set at merge. PDF made by the orchestrator at merge. |
| 1.67 | 2026-11-15 | Ask & Chat (§6): a marker sits after its words and is named "Show on the graph:" and what it shows; the line under an answer with markers; the engine named in lower case after "Answered by" (the owner, 15 Nov; ADR-129 Amendment 6). Version set at merge. PDF made by the orchestrator at merge. |
| 1.66 | 2026-11-15 | The header names v0.5.2, the release this guide describes (step 5's sweep, §2, at the cut). Held by `tests/test_guides_release_header.py`. Version set at merge. PDF made by the orchestrator at merge. |
| 1.65 | 2026-11-14 | "View" means a saved view alone (ADR-145 Amendment 17, ADR-144 Amendment 6). §3: the case line's **Saved views (n)** (*Saved views* while unread), and "› Saved view: ‹name›" while one is open. §4 and §5: the Cases panel's saved views, **More** in place of More views with its name for a screen reader, the case line's parts in their order; §5.2, **Clear the graph**. §5.13, *Saved views*: the strip's **Back to the whole case** first and its words, the list's **The whole case** row and *Open now*, a view saved under the Glass's default name told apart by its first item and when it was saved, focus to the strip and back, the canvas's notice in a saved view, and the graph toolbar's Views menu gone. §5.12, the client's words gone (studio's V3): the composition is **Rarity plus adds**, its scale the raw-sum scale, the measure the **share of pair links**, and the influencers' "to be confirmed" note struck. Held by `tests/test_user_guide_navigation.py`, `tests/test_guide_navigation_words.py`, `tests/test_user_guide_saved_views.py` and `tests/test_guides_no_client_words.py`. Version set at merge. PDF made by the orchestrator at merge. |
| 1.64 | 2026-11-14 | §5.2: a batch result, and a view, up to the view's limit saved and opened with its links, and *Show links among all* on a large canvas, since the links among a set are found a thousand records at a time (ADR-124 Amendment 20). Held by `tests/test_user_guide_am20.py`. PDF made by the orchestrator at merge. |
| 1.63 | 2026-11-14 | A watch whose owner is not held in *People and roles* quotes the stopped reason's new words ("Its owner is not held in Admin › People and roles.", ADR-148 Amendment 19). Version set at merge. PDF made by the orchestrator at merge. |
| 1.62 | 2026-11-14 | §7.5: a watch stays active through two unreachable evaluations in a row, with a note saying so, and stops at the third (ADR-044 Amendment 2). |
| 1.61 | 2026-11-14 | Step 5's wording sweep. §5.2: records arrive shown as one where they match, worked out for you alone (ADR-124 Amendment 19); *Mark for suppression (hides nothing yet)* as built, a mark that hides nothing, kept for the session that made it, the suppression itself not built; the batch job's limits (the Editor level, the expand right, ten minutes). §5.5: the limited line's reason, a 50-character search refused in the Conduit's words, and each group counting its own records. Then the early part. §2: a refresh keeps you signed in and where you were, for the tab alone, forgotten at sign-out (ADR-050 Amendment 3). §3: under GOV.UK, the slim header and phase banner and the one-row context banner on every screen but Home and sign-in (ADR-132 Amendment 8). §5.5: the box's filters as it labels them (Ignore case, Match, Entity types, Only nodes on screen, Reset filters), its more line, its limited line (a *Starts with* search alone), one character with *Only nodes on screen*, and a *Starts with* search of at most 50 characters where there is an index. §6: Ask & Chat for Ask the case. Held by `tests/test_guides_v051_gaps.py`, `test_user_guide_search_results.py` and `test_guide_navigation_words.py`. PDF made by the orchestrator at merge. |
| 1.60 | 2026-11-14 | §5.2: an expansion past the working set's limit may be **run as a batch job** (ADR-151): run on the server as you, saved as a private view of the case, or refused with its figures past a view's own limit of 50,000 nodes and 250,000 links; its result opens as your private view when it is done, and the job carries on with the panel closed. Held by `tests/test_user_guide_batch_expansion.py`. PDF made by the orchestrator at merge. |
| 1.59 | 2026-11-14 | §5.5: the fallback's depth line as studio's fix words it, "Only the first 100 matches are listed, and the filters apply to those alone.", shown only where the search found more than 100: the fallback asks one past its depth, so exactly 100 matches is a whole list. Held by `tests/test_user_guide_search_results.py`. PDF made by the orchestrator at merge. |
| 1.58 | 2026-11-14 | §5.5: the fallback's paging as studio's fix built it: *Next page* offered only while a further page holds records, and where the search reached the fallback's 100, the last page's line adds, even with a dataset or a group chosen, "Only the first 100 matches are listed: narrow the search to see others." in the Conduit's words. Held by `tests/test_user_guide_search_results.py`. PDF made by the orchestrator at merge. |
| 1.57 | 2026-11-14 | §5.5: the search results page as v0.5.2's step 3e′ built it (ADR-145 Amendment 15 Part A, spec 02 §2.0c): Enter on the typed words opens it over the view, a suggestion moved to still chosen; the heading and the Conduit's count, a group's own once chosen; the groups, the datasets and dates, *Clear filters*; 20 a page; each result's *Show on graph* (the records it stands for, one that could not be read said) and, for a document, *Open* (the results set aside while it is read over the view); *Back to ‹view›*; the empty line; the Ask line; a search over 200 characters refused with its limit named, never cut, and the Conduit's other refusals in its words; the fallback's one line, its first 100 exact matches, counts always marked incomplete, datasets without counts and no dates. §12: Enter in the top bar's search box. Held by `tests/test_user_guide_search_results.py`. PDF made by the orchestrator at merge. |
| 1.56 | 2026-11-14 | §7.5: a *Stopped* hotlist or watch says why beside the word, each reason in the Conduit's words (ADR-044 Amendment 1). PDF made by the orchestrator at merge. |
| 1.55 | 2026-11-14 | §6, Ask & Chat: **Whole case** as v0.5.2's Part D(iii) built it (ADR-098 Amendment 9, ADR-129 Amendment 5, rules-b's wording): the case searched with the question's own words, as you, by names and words, not meaning; a question past 200 characters refused with what to do; a document on the canvas read whole, one elsewhere by its passage; each other record a source, `[S-n]`, selecting its records. Held by `tests/test_user_guide_ask_chat.py`. PDF made by the orchestrator at merge. |
| 1.54 | 2026-11-14 | The Glass's navigation as the owner decided it on 13 November (ADR-145 Amendment 15) and the selection's actions as Part C built them (ADR-078 Amendment 1). §3: the banner is the case line, "Case ‹name› ▾ · Views in this case · reads ‹dataset›", *All cases* opening the Cases panel, the cross-link *Open this case's data in the Ingest Studio ↗*; no mode lines. §4: the case switcher and the Cases panel in place of the rail's Cases drawer; *Roles, teams and Authors* from Admin and the Studio. §5's table: the rail Explore, Ask & Chat and History; the view switch Graph, Map, Drawing board and Reports, with Matrix, Figures, Ownership and Connection strength under More views; *Build a report*. §5.2: the selection bar's words and order, the menu's *Expand by link type*, the fold of types with no links, the selection's actions first, the menu key and Shift+F10. §5.12, §5.13, §5.14, §7.1, §8, §9 and §12 follow. Five screenshots marked for a new capture. Held by `tests/test_user_guide_navigation.py`. PDF made by the orchestrator at merge. |
| 1.53 | 2026-11-14 | §7.5 and §7.11: where people sign in with Entra ID, your watches, hotlists and rules run as you, and a scheduled rule's run acts as you, while you have signed in within the last 24 hours (administration guide §6a.7; ADR-148 Amendment 16). PDF made by the orchestrator at merge. |
| 1.52 | 2026-11-14 | §6, Ask & Chat, as v0.5.2's Part D built it (ADR-098 Amendment 7, rules-b's wording): **Read from** (*Selected items*, *Everything on the graph*, *Whole case* not available yet), the *About* and *Will read* lines and the engine before anything is sent, an answer from links and events when there is no document; *Ask the model about these…* on any selection saves a private view and asks there; asking needs Editor, no longer a document. Held by `tests/test_user_guide_ask_chat.py`. PDF made by the orchestrator at merge. |
| 1.51 | 2026-11-13 | §7.5 and §7.11: where people sign in with Entra ID (a shared platform), a load judges only its starter's rules, hotlists and watches, a watch's own runs do not happen, and a scheduled rule is refused (administration guide §6a.7; docs' v0.5.2 sweep, part one). PDF made by the orchestrator at merge. |
| 1.50 | 2026-11-13 | §3, §4, §5 and §5.13–5.14: the Glass's mode toggle is **Graph · Drawing board** (it was *Case · Boards*), with a line saying what each mode is (ADR-145 Amendment 13); **Views ▾** by the graph lists the case's saved views and opens one, the Cases drawer keeping its list (ADR-144 Amendment 3). PDF reprinted alone. |
| 1.49 | 2026-11-13 | §5 and §6: the rail as the owner ruled (ADR-145 Amendment 12): Cases, Explore, *Ask & Chat* (Questions renamed) and Dashboards on the rail; *⋯ More* is *⋯ Explore Details*, holding History, Ownership and Connection strength; Help (and **?**) opens the keys, with the user guide's link, over any view, and closes again. PDF reprinted alone. |
| 1.48 | 2026-11-13 | §3: Home's *What you can do, and what you answer for* is now *Your access and tasks*, across the page below the two columns (ADR-145 Amendment 11, the owner's ruling): *Waiting for you*, "Nothing is waiting for you.", *Your access to each case*, each line "Editor: Operation Ledger (synthetic demo)". |
| 1.47 | 2026-11-12 | §3: Home's guides. *Read the user guide (PDF)* under the Glass's card, the developer guide under the Ingest Studio's and the administration guide under Admin's, each with its place's card alone, opened in a new tab or saved, as the version this deployment was built with (ADR-145 Amendment 10). PDF made by the orchestrator at merge. |
| 1.46 | 2026-11-11 | The second look at 1.45. §7.10: lists are imported in the Ingest Studio by a data engineer, or anyone holding Load screening lists and Edit pipelines; who here sees a refresh's counts. Captions 23 and 26 say that their pictures still show the former Lists and Watches tabs, to be retaken |
| 1.45 | 2026-11-11 | The review of 1.44, against the code. §7.6: *Make live*, *Approve* and *Reject* need Deploy rules and Rules and Monitoring itself, so an Analyst, not a Data Engineer; *Deploy the sentence* needs Deploy rules and Keep watches. §7.1, §7.2, §7.4, §7.9 and §7.10: a rule kept just for its author is listed as a *Watched pattern*, and a template or pattern rule kept so raises medium alerts whatever its template's severity, stated as a known issue. §7.4: *Retire*, *Use* and *Deploy* need Deploy rules. §7.10: the screening lists are shown read-only under *What raises alerts*, and imported, mapped and refreshed in the Ingest Studio's *2 Sources*. Captions 23, 24 and 26 recaptioned |
| 1.44 | 2026-11-11 | Rules' L2.10 and L2.11 as built (ADR-146 Amendment 6). §7.1: the place's four tabs, the one queue's five kinds and its filters. §7.2: a rule's own severity; who sees an alert, *‹Team› only* among them. §7.3: What fired it, Open the board, the lead's Give to and Suppress until…. §7.4 and §7.5: what raises alerts, hotlists and watched patterns there, Save as a watch, Watch for this, drawn items' watches. §7.6: the rule editor: a dataset chosen once, the sentence, Preview, Save the draft, Test on the last 30 days, Make live (Deploy rules), the second person by the dataset's setting, Show as BPMN; no whole-deployment rule. §7.11 and §7.12 brought in line |
| 1.43 | 2026-11-10 | Describes v0.5.0. §7: the alerts journey, the rule editor included, built and no longer *coming*; the section is still to be rewritten for it. |
| 1.42 | 2026-11-10 | Rules' L2.10, case's L3.6 and L3.H1 as built, no longer *coming*. §4: a rule's alerts routed to one team, read by its members and the home case's Authors, given out or suppressed by its lead. §5.14: a drawn item's watch, the *Drawn items* alert when a load meets it, and the load result's count |
| 1.41 | 2026-11-10 | Admin's L2.7 as built. §3: Home's *What you can do, and what you answer for*, with *Why can I do this?*; *Needs you* in the top bar. |
| 1.40 | 2026-11-10 | Promotion as built (case lane's L3.4). §5.14: *Promote…*, its sheet and its checks, one load into the case's dataset, reviewed where the dataset asks; *Promotions from this board*; the board's Alerts panel and the canvas's alert badge. §7.1: the place's tabs as built, Connection strength in the Glass's rail. Still coming: Figures' Drawing panel (the Conduit does not count it yet). |
| 1.39 | 2026-11-09 | Brought up to the product as built (docs lane, D2a). §1: the four places. §3: Home, the place switcher and the context banner. §4: no branches; the new-case form; home cases, a dataset's Authors, teams; levels and roles in the words the Glass's help uses; views in the Cases drawer. §5: the rail, the view switch and More views; §5.2 *Save as a view*; §5.3 the basemap switch and *Find a place*; new §5.13 case views, §5.14 drawing boards, §5.15 your own link types. §9: the case's Figures tab, Dashboards on the rail, the Alert monitoring board, and the Reports Viewer's journey. §7 and the alerts it describes wait for the alerts journey (one queue, what raises alerts, watches, team routing, Raise an alert, the rule editor); its place is now Rules and Monitoring. Coming, and said so: promoting drawn items, *What you can do* on Home. |
| 1.38 | 2026-11-05 | Describes v0.4.12 (v0.4.11 was not released). No change to its content. |
| 1.37 | 2026-11-05 | Describes v0.4.11. No change to its content. |
| 1.36 | 2026-11-05 | The owner's rulings (build order step 33; ADR-112 Amendment 3): §2, when the sign-in page says your email already belongs to an OspreyFlow account, your administrator can join your organisation account to it, after which your organisation's sign-in takes you straight into that account. |
| 1.35 | 2026-11-04 | The owner's ruling (ADR-091 Amendment 1; build order step 30): §5.6, the Inspector shows no identifier meant for a machine — no node id, no link Type ID, and no internal reference such as a place's site reference; properties are named as you read them ("Prison number"); a link's end that is not on the canvas is named in words. Held rows name their source file by its file name. |
| 1.34 | 2026-11-04 | The owner's rulings (ADR-115 Amendment 5, ADR-050 Amendment 2, ADR-114 Amendment 33; build order step 28): §2, the organisation's sign-in button names the organisation's provider; what it means when the sign-in page says your email already belongs to an OspreyFlow account; staying signed in — a window renews its sign-in only while you are working in it, so one left alone asks you to sign in again when you come back, the page kept. |
| 1.33 | 2026-11-04 | Describes v0.4.10. No change to its content. |
| 1.32 | 2026-11-04 | Describes v0.4.9. No change to its content. |
| 1.31 | 2026-11-04 | The owner's ruling (ADR-132 Amendment 5): §4, under the GOV.UK theme the service's name is in the browser tab's title; the band under the GOV.UK header that named it is gone, giving the workspace its height back. |
| 1.30 | 2026-11-04 | Describes v0.4.8. No change to its content. |
| 1.29 | 2026-11-04 | Describes v0.4.7. No change to its content. |
| 1.28 | 2026-11-04 | §6: on a deployment whose own model has an NVIDIA GPU (ADR-135 Amendment 1), it answers much faster and is the larger qwen2.5:14b-instruct, as its "Answered by" line shows. |
| 1.27 | 2026-11-04 | Describes v0.4.6. No change to its content. |
| 1.26 | 2026-11-04 | Describes v0.4.5. No change to its content. |
| 1.25 | 2026-11-03 | Rehearsal fixes (build order step 18c). §5.2: **Show links among these** within a number of degrees says when the routes are already drawn; a node put back on the canvas brings back its links. §5.5: a search result chosen goes into the case before it is drawn, so a large draw you cancel leaves the node in the case. §5.4: **Cyclical** makes the timeline tall enough to read the grid; the grid draws correctly with cells chosen or the map open. §5.5: *Add many from a list* says how many different records were found ("37 found, naming 36 different records") and how many records are in the view after adding. §5.8: each route names its links, so two routes through the same people read apart. §5.6: a source file is named by its file name. A large expansion names relationships by their labels. §5.12: the strength legend is read again when you come back to the window. §9: the Figures' **Outcomes** has a column for every closing reason (True match, False positive, Duplicate, No further action, Referred) and one for closed with no outcome; an alert closed as Referred is no longer counted open. Ask the case names the person who asked at once. |
| 1.24 | 2026-11-03 | §2: staying signed in — a window renews its sign-in by itself, and when your session has ended it asks you to sign in again where you are, without losing the page. |
| 1.23 | 2026-11-03 | Rehearsal fixes (build order step 15). §5.12: the Matrix's Strength and Rarity fill in as each answer arrives, read *Working out…* meanwhile, and a refused rarity no longer blanks the strengths. §7.3: *Give to* offers people only, never a service account. §9.1: a pack says some items are *not shown* (you may not see something they rest on, or it has since been taken back, as a reverted load takes back its alerts), no longer "withheld from you"; a close reason that ends with a full stop is not given a second. |
| 1.22 | 2026-11-02 | Checked against the Glass end to end (build order step 10). §7.1: Monitoring's tabs include **Lists** and **Connection strength**, and say which levels see Held rows and Audit. §5.12: the legend marks the composition, not the rarity measure, as a case override (a case cannot choose the measure). §7.6: the *For* choices as the builder words them (*just me*). |
| 1.21 | 2026-11-02 | §5.12: shared-attribute rarity is now worked out by the client's own measure (one less a shared value's share of the pairs linked through values of its kind), with the earlier measure still to choose; the two compositions, standard and client parity, and the raw sum on the client's scale; an influencer triggered by a dataset; a case switched to client parity by its Author. §7.6: a strength figure on the client's scale. |
| 1.20 | 2026-11-02 | New §5.12, How connection strength is worked out: a link's strength from its own count and recency, the influencers that change it (direct links, and a boost from a record that evidences the link, such as an assault), shared-attribute rarity, the legend, the two new filters in Metrics, the Matrix's two sorts, the Inspector's explanation, who changes influencers, and why two analysts can see different rarity. §7.6: a rule on connection strength or rarity. |
| 1.19 | 2026-11-02 | §4: the demonstration cases each starter brings, and their domains; a public dataset's case. |
| 1.18 | 2026-11-01 | §7.5: a hotlist can hold an account number, matched on the account however its spaces are written. §7.4: a money-flow rule judges only movements between accounts its author may see. §7.10: the UK Sanctions List (FCDO) among the lists; the closed OFSI list says so. |
| 1.17 | 2026-11-01 | §7.3: closing an alert takes one of five closing reasons (True match, False positive, Duplicate, No further action, Referred) and words. §7.5 and the left rail: watches, and the alert inbox, are in Monitoring's Watches tab; the rail has no Watches entry. §7.10: UN and OpenSanctions are marked "licence not confirmed", and whoever manages lists sees only their own unit's counts. Ask to search answers on the engine you choose when the case's data may leave (the engine choice). The mark on the top bar is read aloud as "Osprey, go to Home". |
| 1.16 | 2026-11-01 | §7.11: a rule that runs on a schedule, every day or every week, and its runs. §7.12: a second person's approval — for a rule for the whole deployment, and for closing a high-severity alert; a rule's versions. §7.3 and §7.10 point to them, and a list may be refreshed on a schedule. |
| 1.15 | 2026-11-01 | §7.9: the four new AML templates (a high-risk jurisdiction, large cash, a dormant account reactivated, a sudden rise in velocity). §7.10: screening lists — the Lists tab, re-screening when a list changes, and a match confirmed by a person. |
| 1.14 | 2026-11-01 | §7.6–7.8: a rule written as a sentence, blank by blank from the ontology, and its drawn pattern; frequency and amount conditions; Preview on the last 90 days. |
| 1.13 | 2026-11-01 | §9.1–9.3: an alert in a report pack (open or closed, inferred or confirmed); alert trends in the Trends tab; the monitoring figures dashboards receive. |
| 1.12 | 2026-11-01 | §7 rewritten as Monitoring and alerts: the Monitoring place and its one queue for every kind of alert; severity, who may see an alert, giving it to a member, and closing it with a reason; the typologies as rule templates; whom a hotlist's alerts reach. §12: the canvas says the node the keyboard is on. |
| 1.11 | 2026-11-01 | §5.11: the Matrix, the graph as two tables a screen reader can walk, with its keys in §12. |
| 1.10 | 2026-11-01 | §6: an engine marked "under contract" or "no contract", and one the case's data may not reach shown not available, with the reason. |
| 1.9 | 2026-11-01 | §6: choosing the model engine in Ask the case and Ask to search, and what an answer's "Answered by" line means. |
| 1.8 | 2026-11-01 | The opening says what OspreyFlow is for: intelligence mapping, for crime analysis, anti-money-laundering, fraud detection, and event monitoring and alerting. |
| 1.7 | 2026-10-29 | Describes v0.4.1: the top bar wraps to a second line when its items do not fit, and the map keeps what it showed when the timeline opens. |
| 1.6 | 2026-10-28 | A source row is counted from 1 everywhere it is shown: the first row after the header is row 1. |
| 1.5 | 2026-10-27 | Add many from a list; Select what is lit and the weekday-by-hour cell brush on the timeline; the case brief; icons by value; a property condition on a pattern node; graph facts in an answer; Ask to search; a hotlist alert that explains itself; and sources withheld where a case does not read their data. |
| 1.4 | 2026-10-18 | §5.3: accounts where they are held, and payments as lines, on the map. |
| 1.3 | 2026-10-18 | §5.2: link types in the legend, left out of the view or brought back, and the custody links of a prison case. |
| 1.2 | 2026-10-15 | A cover page, contents, a list of figures, and this version history. |
| 1.1 | 2026-10-14 | Cases and their branches shown as one tree; a branch renamed or deleted where it is listed. |
| 1.0 | 2026-10-14 | First issue, with screenshots of the synthetic demonstration cases. |

<!-- document-control:end -->

---

## 1. What the service is

The service holds a case's people, organisations, accounts, phones, places, documents and events as
one graph, and gives you one workspace — the **Glass** — in which the network, the map, the
timeline, the Matrix and the case's figures are views of the same working set. Selecting something on
the graph selects it on the map; dimming a period on the timeline dims it everywhere.

The service has **four places**, each with one job. You see only the places your roles open:

| Place | Key | What it is for |
| --- | --- | --- |
| **Analyse networks** | `G` | Investigate a case: search, expand, map, read its figures and its boards. |
| **Load data** | `I` | Bring data in: sources, pipelines, the domain model and held rows (developer guide). |
| **Rules and alerts** | `R` | Work the alerts that rules and watches raise, and see what raises them (section 7). |
| **Admin** | `A` | Run the deployment: people, roles, teams, datasets, models, maps and operations (administration guide). |

Three things about the data run through everything below:

- **What you see is decided for you, and nothing hidden is hinted at.** Every record carries a
  classification and handling codes; you see what your clearance allows, in the cases of your units
  (section 1.1). A record you cannot see is not drawn, not counted in a figure, and cannot be found by its
  links. The status bar says how many items were hidden by handling — never which. The same holds
  for where a record came from: a record's sources are named only when every dataset the record
  belongs to is one this case reads (section 5.6).
- **A model's findings are suggestions.** Anything a model produces is *inferred*, drawn dashed, until
  a person confirms it. Nothing is promoted automatically.
- **Records are never merged.** Records that seem to be one person or organisation are linked with a
  score, and shown as one at the strictness the case is set to. Change the strictness and they come
  apart again; nothing was overwritten.

### 1.1 How cases and data work

You work on your units' datasets through cases. What you add stays in your case until another analyst
verifies it and a data engineer merges it into the dataset.

#### What you can see

- Your units. Every dataset belongs to one unit and a person belongs to one or more. You see only your
  units' datasets and the cases on them. Anything else is not there for you.
- Your role. It decides what you can do with them: an Analyst works cases, a Reports Viewer reads
  reports, a Data Engineer loads the data.
- Your clearance and codes. They decide, item by item, what you see. An item marked above your clearance,
  or carrying a handling code you do not hold, is left out and never hinted at.

#### Two people in one case

Two people in the same case can see different items. Each sees what their own clearance and codes allow.

#### Cases

- Start a case on one of your units' datasets. You become its Author: you name it and hand it over from
  Case settings.
- Every Analyst in the case's unit can work your case, and every Reports Viewer there can read its
  reports. There is no sharing to set up.
- A drawing always belongs to a case. Starting one asks which dataset it is about and makes a case for
  it.
- If work must stay with fewer people, ask an administrator. It can be narrowed with a handling code, or
  worked in its own unit.

#### Adding to the data

A case reads its dataset and never changes it. New items and links are drawn on the case's board, and
each is submitted data: the case's Submitted data tab shows where each one stands. Another analyst
verifies it and a data engineer merges it into the dataset; a rejected item comes back to you with the
reason.

Analyse can add the items a found path turns up to the case, which keeps them. You cannot make a new
dataset: ask a data engineer to load new data.

#### Dossiers and the case record

A dossier is your hypothesis. You gather items for and against it, with your comments, name the gaps, and
give a conclusion with a probability word. It is Working, Supported or Not supported, and every change is
kept as a version.

Dossiers stay in the case and never go to the dataset. The case's dossiers are its case record: a closed
dossier is read-only and stays in it.

#### Where a fact came from

Open an item's Provenance page from the graph. It shows where each fact came from, the steps taken in
this case, and your other cases that hold the item.
The same words are the service's own page **How this works** (*How cases and data work*), linked from **About**.

## 2. Signing in

![The welcome page: sign in from here](images/user/01-welcome.png)

Open your deployment's address. The welcome page never asks for your password: **Sign in** takes you
to the deployment's own sign-in page, at `id.` in front of the same address.

![The sign-in page](images/user/02-sign-in.png)

Your administrator invites you. With email set up, you get a link to choose a password; otherwise
they give you a **one-time code** in person, and you choose your password the first time you sign
in. If you forget it, ask your administrator to reset your sign-in. Where your organisation's own
sign-in is set up, the welcome page offers it first, by its name — for example **Continue with
Example Department account** — and goes straight to your organisation's sign-in page. If that page
comes back saying "This email address already belongs to an account", your administrator
has already made you an account with that address: sign in with it, or ask them to join your organisation account to it — from then on your organisation's
sign-in takes you straight into that account, with everything it holds.

**Staying signed in**: while you are working in a window — typing, clicking, scrolling — it renews
its sign-in by itself, so it never stops you mid-task. A window left alone does not renew, so it does
not keep your session alive for you: after a while away (about half an hour, as your administrator
sets it) you are asked to sign in again when you come back, and the page stays as you left it. When
your session has ended (you have been away, or your administrator has ended it), the window says
**Your session has ended** over the page and offers
**Sign in again**, which signs you in in a small window of its own: the page behind it, with the tab,
the selection, the map and anything you have typed, stays as it is. If the sign-in service cannot be
reached, it says so and offers **Try again**.

**Refreshing the page** keeps you signed in and where you were. It asks the sign-in service's own session
first, without showing you anything, and shows the sign-in page only when that session has ended. Home stays Home, a case stays that case (on the view it had, where that is the graph, the map, the Matrix
or Figures; on any other view, the Glass's first), and Admin, the Ingest Studio and Rules and Monitoring stay
themselves; a place your roles do not open is shown as Home. This is kept for the tab alone, and **Sign out** forgets it, so the next person to sign in there does not start where you were.

**Signing out**: the account button at the top right (your name and clearance) has **Sign out**.

## 3. Home

![Home: the places your roles open, what needs your attention, and your recent cases](images/user/03-start.png)

After signing in you arrive at **Home**. It says what the service is for ("‹service› helps analysts
**stitch intelligence together to support an investigation**: …"), says who you are signed in as, with
your clearance and your roles, and then shows:

- **a card for each place your roles open**, each with **Open ‹place›** and its key (`G`, `I`, `R`,
  `A`). An analyst sees the Glass and Rules and Monitoring. With no place at all it says "Your account
  opens no place yet. Ask an administrator to give you a role.";
- **the guide for each of those places**, under its card's words: **Read the user guide (PDF)** under
  the Glass, **Read the developer guide (PDF)** under the Ingest Studio and **Read the administration
  guide (PDF)** under Admin. Each opens in a new tab (where your browser does not show PDFs, it is
  saved instead, as `ospreyflow-user-guide.pdf` and so on), as the version this deployment was built with.
  A guide appears only with its place's card, and the deployment checks your roles again before it
  sends it;
- **Needs your attention**: what is waiting for you, such as alerts on your cases ("Nothing needs you
  now." when there is none);
- **Recent cases**: up to six, with your level on each, how many entities each holds and when it was
  made;
- **Ways of working**: four short tips.

Below them, across the page, **Your access and tasks** is worked out for you: **Places you can
open**; **Waiting for you** (each case you are an Author of, the datasets whose promotions you
review, and proposed link types waiting for you, each with a *Why:* line), or "Nothing is waiting
for you."; **Your access to each case**, one line a case ("Editor: Operation Ledger (synthetic
demo)"); and, folded, **What you can do, by place**, where each right has **Why can I do this?**
("Given by your Analyst role.").

**Needs you**, in the top bar beside your account, appears when something waits for you: a promotion
waiting past the days your administrator set (for one who may review it), and proposed link types to
decide in a dataset you work on. Choosing one opens where it is decided, when your rights reach it.
It is hidden when nothing waits.

The mark at the top left always brings you back.

**Moving between places.** The **place switcher** in the top bar lists the same places; under the
GOV.UK theme it sits inside the GOV.UK header. Under it, a **context banner** says where you are. In
the Glass it is the **case line**: "You are in the Glass · Case ‹name› ▾ · Saved views (n) · reads
‹dataset›". The case switcher lists your cases, and its last entry, **All cases**, opens the **Cases**
panel; **Saved views (n)**, n being how many saved views you may see (**Saved views** alone while they are still
being read), opens the **Saved views** panel
(section 5.13); then what is on the graph: "Whole case", or, while a saved view is open, "Saved view: ‹name›"
with its tag, **Details ▾** and **Back to the whole case** (section 5.13); and the line names the dataset the case
reads, or says "reads no dataset". On a narrow window the line stays one line: "reads …" and then the saved view's
and the case's names are shortened (their whole words show when you point at them), and "You are in the Glass" is
left out, before anything moves to a second line. Graph, Map, Drawing board and Reports are
in the top bar's view switch, not here (section 5). Elsewhere it says "You are in the Ingest Studio",
"You are in Rules and Monitoring" or "You are in Admin". If you can open both the Glass and the Ingest
Studio, the banner offers **Open this case's data in the Ingest Studio ↗**, and from there **← Back to
case ‹name› in the Glass**, which brings you back to the same case.

**Under the GOV.UK theme**, on every screen but Home and the sign-in page, the GOV.UK header and the
phase banner are slim, and the context banner, a GOV.UK notification banner, is folded into one row,
"You are in …" at its start, so the canvas has more of the window.

## 4. Cases

Everything happens inside a **case**. Your level on a case decides what you may do there:

| Level | What it means |
| --- | --- |
| **Viewer** | Reads the case. Changes nothing in it. |
| **Editor** | Works the case: adds, links, confirms and works its alerts, as their role allows. |
| **Author** | Answers for the case: gives levels, and may remove it. A dataset's Authors are its home case's Authors. |

Whoever creates a case is its first Author. **A level never widens what you can see**: a record above
your clearance stays hidden in a case you author. A case you have no level on does not appear at all.
What you may do in a case is your level and your **roles** together:

| Role | What it is for |
| --- | --- |
| **Analyst** | Investigates cases, works alerts and keeps watches. Reads figures and boards. |
| **Data Engineer** | Builds and runs pipelines, merges the submitted data analysts have verified and decides held rows. |
| **Administrator** | Looks after people, roles, teams, datasets and the deployment. Does not investigate by being one. |
| **Reports Viewer** | Reads a case's figures and the dashboards, and sees the alerts on cases they can read. Never works an alert. |
| **Rule author** | Writes the rules that raise alerts, and works the alerts in the queue. |

Your administrator may also have given you a role of the deployment's own, or the **Super user**
preset (Analyst, Data Engineer and Rule author together, still never the second person on your own
work). *Roles, teams and Authors*, opened from Admin and from the Ingest Studio, says the same in full:
each place, role, right and level.

**Starting a case.** **Create case** asks you to name the case and choose what it reads: **Use an
existing dataset…**, or **Make a new dataset — empty, loaded in the Ingest Studio**. You may tick the
case's domain packs here too. A third way starts from **Drawing board**: a drawing as a case of its own
(section 5.14). **Remove**, for a case's Author or an administrator, asks "Remove this case from every
list? Nothing is deleted."

**One dataset, and its home case.** A case reads one **dataset**: search, paths, Explore and watches
all stay within it. A record can belong to more than one dataset; you may see it through the one the
case reads, but what it says of where it came from (its sources) is shown only when the case reads
all of them (section 5.6). Every dataset also has one **home case**, named for it, which holds the
dataset's own reports and its alerts that belong to no working case. A dataset's **Authors** are the
Authors of its home case: they answer for the dataset. Owning is not acting: reviewing a promotion or
accepting a type also needs that right.

**Teams.** A team is a set of people with a lead, made by an administrator. A dataset's Authors may
be a team as well as people: its members answer for the dataset while they are in the team, and not
after. A rule's alerts can go to one team (**‹Team› only**, under the rule's *Alert goes to*): only its
members, and the Authors of the dataset's home case, read them, and its lead, or their cover, gives
each to a member (**Give to**) or sets it aside with **Suppress until…**. *Coming:* a case level
given to a team.

The case switcher on the case line (section 3) lists your cases. Its last entry, **All cases**, opens
the **Cases** panel, which lists them too, with the case's **saved views** (section 5.13), **Browse all
cases**, and **Who can open this case**, which the Author manages. A link to a case opens it directly.

**The case brief.** The **Cases** panel also holds the case's **Brief**: what the case is for.

- **Priority information requirement** is one statement of the question that matters most.
- **Information requirements** are up to twenty, each of up to 2,000 characters, each marked **Open** or
  **Answered**. **Mark answered** and **Reopen** are done by a person; nothing else changes a status,
  and a model never does.
- **Attach…** links a requirement to what answers it: a **Trend**, a **Saved pattern**, an **Assessment**
  or a **Canvas view**, up to ten to a requirement. Choosing an attachment's name opens it where it
  lives: a canvas view opens as a case, a trend opens Figures on its Trends tab, and a pattern or
  assessment takes you to its panel. **Detach** removes the link only.
- Anyone who may read the case reads the brief. Only the case's **Author** edits it (**Edit the priority
  requirement**, **Add a requirement**, **Edit**, **Remove**). Ctrl/Cmd+Enter saves a box and Esc
  cancels it.
- An attachment you may not read is left out entirely: no title, no placeholder and no count. Two
  people with different access can therefore see different attachments under the same requirement.
- Editing the priority, a requirement's text or status, adding one or removing one puts a step,
  "Edited the brief", in **History**. That step cannot be restored, since a brief is not a canvas.
  Attaching and detaching are recorded, but do not appear in History.

**The demonstration cases a deployment starts with.** Your administrator may have installed
the service from a **starter** (a theme and a domain; administration guide §1a). Each starter brings
the demonstration cases of its domain, all synthetic, each set to its domain's packs (so its reports
and choices fit it). Every pack stays available to the cases you create.

| Starter | The demonstration cases it brings | The cases' domain |
| --- | --- | --- |
| `…-crime` | Fenwick Moor throw-overs; HMP fixture (synthetic demo) | NIEM |
| `…-aml` | Operation Ledger (synthetic demo), with its synthetic screening lists | FIBO |
| `…-fraud` | Fixture Corp (synthetic demo); PaySim only if your administrator downloads and adds it | FIBO |
| `…-cyber` | Cyber intrusion (synthetic demo): a STIX 2.1 threat case | STIX |
| `…-blank` | None, and no demonstration accounts | — |

The theme (`ospreyflow-…` or `govuk-…`) changes only the look: under the GOV.UK theme, the browser
tab's title names the service your administrator chose ("<service> – GOV.UK"), the same on every
case. There is no band under the GOV.UK header naming it, so the workspace has the window's height. A dataset your administrator
added from outside, such as a VAST Challenge dataset, is a case of its own named after the dataset,
"(public dataset)".

## 5. The Glass

<!-- needs a new capture: shows the rail and banner before ADR-145 Amendment 15 -->
![A case with nothing drawn yet: Where to start](images/user/04-case-where-to-start.png)

| Part | What it is |
| --- | --- |
| **Top bar** | The place switcher, search, the view switch (**Graph**, **Map**, **Drawing board** and **Reports**, with **Matrix**, **Figures**, **Ownership** and **Connection strength** under **More**, those your rights allow; for a screen reader **More** is *More ways to show the case*, and while one of its own is open it shows that one's name), **Build a report (opens in new tab)** (section 9), Export, and your account |
| **Context banner** | The case line: the case switcher, **Saved views (n)**, what is on the graph ("Whole case", or the open saved view with **Details ▾** and **Back to the whole case**), and the dataset the case reads (section 3) |
| **Left rail** | **Explore**, **Ask & Chat** and **History**, those your rights allow: Explore, Ask & Chat and History each open their panel beside the view, and Ask & Chat's **Expand** makes it a page over the view (§6); a second press closes each again; **Help** (**?**), which opens the keys and the user guide over any view and closes again with a second press or Esc; and **Show names** |
| **Canvas** | The graph, the map, the Matrix or the case's figures |
| **Right column** | The Inspector, Metrics, the query builder and Find connections, stacked; **Full width** and **Hide** |
| **Timeline** | Under the graph: open when the case has dated events, folded when it has none |
| **Status bar** | How many nodes and links are drawn, how many dimmed by a filter, and how many hidden by handling |

### 5.1 Where to start

**Where to start** (the jump on the graph's title row, or the link in an empty graph's sentence) shows what
the case holds: counts of each type, the most connected entities, the busiest links and days, groups
and the entities that bridge them, what is new since the last loads, and starter questions. **Add…**
on any entity draws it alone, with its 25 or 50 busiest links, or with all of them. **Add many from a
list** (section 5.5) is a fold here too.

### 5.2 The graph

![The live graph: the title row, the toolbar, the canvas with its legend, zoom and selection bar, and the Inspector beside it](images/user/05-canvas.png)

**The live graph** (`/cases/graph`, opened from the case) is headed "Live graph: ‹case›": "See the people,
things and links in this case, follow a link to what is next to it, and add what you find. Anyone's change
to the case appears here without reloading the page." The graph is the case's own, shared by everyone
working on it.

**An empty graph.** While nothing is on the case's graph, the canvas says "Nothing is on this case's graph
yet. Choose Where to start, search this case, or Find connections to put items on it.", its **Where to
start** a link to that page, and lists the case's five **Most connected** items you can see, each as
"‹name› · ‹type› · n links", from the same ranking as Where to start, with **See them all in Where to
start**. An Editor or Author of the case has **Put on graph** on each: it adds that one item to the
case's graph, as **Add to the case's graph** on a search result does (section 5.5), and the graph then
says "It has been put on the case's graph." or "It could not be put on the case's graph. Nothing has
changed, and there is nothing you need to do." A Viewer sees the five with no button. An item you may
not see is never among them (R201).

**The page** uses the window's width. **The title row** holds the page's heading and the jumps to the graph's own pages,
on one line.

**The case's views.** Every page of a case opens with the case's name and its views as tabs. On the views themselves the case's
name is the page's main heading, and the view's own name (the graph's title, say) the heading under it: **Graph**, this page,
**Map**, the case's graph as it stands now, on a map (section 5.3), **Timeline** (section 5.4), **Board** and
**Submitted data** (what this case has added to the board, and where each item stands; it needs the right to
investigate); a screen reader names
them *Views of this case*. Under them, *This case* links to **Where to start**, **Reports** and **Case settings**, with the
case's other pages under **More tools**; each is offered only if your rights open it. Dates chosen on the graph's
timeline go with **Graph** and **Map**. All are plain links, so they work from the keyboard and without scripts.

**Search this case** ("People, numbers, places, documents"; section 5.5) is at the end of the row of links at the top, before
**Your account**; outside a case the same place searches your cases. That row and the protective marking above it stay at the top of
the window as you scroll. **The case bar**, under them, says where you are and has **Ask AI about this case**, which opens Ask
beside the graph (section 6), with "Answers are suggested by AI. Check them against the case before you rely on them.", and
**About this case**.

**The jumps**, on the title row, are the graph's own pages (a screen reader names them *Work with this case's graph*), each a link
that works without scripts. **Where to start**, **Find connections**, **Find paths** and **Saved views** are on the row itself, each
named in full for a screen reader; **More tools** opens the rest, and works without scripts too. In full:
**Where to start: the most connected items and starter questions** (section 5.1), **Build a query, with
measures and cross-filter (query builder)** (section 5.10), **Explore the case**, **Find connections
between two items** (section 5.8), **Find paths between two items**, **Add many items to the graph by
their identifiers** (section 5.5), **Saved views, each with its matrix view** (section 5.13),
**Neighbourhood risk of an item**, **Connection strength** (section 5.12), **History and restore**
(section 5.9). The live graph itself needs the right to investigate: without it, the case's graph is the
same "not found" page as a case you cannot see, with nothing drawn, and none of these pages is opened. The query builder's link promises measures and a cross-filter, which the query builder does
not have.

**The toolbar**, one or two rows across the graph, starts with **Draw your graph**: '"Draw your graph" opens a whiteboard: sketch people,
places and links freely, then turn any of them into case data.' (section 5.14). With scripts on it also
has **Layout** (Organic, Radial around selected node, Hierarchical, Circular, Group by type,
Force-directed tree or Clustered bubbles), **Grid**, **Show previous positions**, **Clear the graph**,
**Bubbles by** (entity type or community), **Labels** and **Icons** (both "Kept in this browser only:
never sent, and not part of the case."), **Show links among the view** and **Export the chart**.

**The canvas** is as tall as the window allows under what is above it on a first view, and grows with a taller window. **The
legend** sits on the canvas, in a corner (**Move the legend** moves it to the next): the item types on the graph, each with how many,
then the link types, each with its count. **Zoom in**, **Zoom out** and **Fit to view** sit at its lower left, and the selection bar
at its foot. The drawing keeps a margin inside the canvas's edges, so an item is not hidden under them.

**The graph needs scripts.** Without them the page says "The live graph needs scripts switched on." and
points to the case's map, which lists every item on the case's graph by name.

**Selecting.** Click an item; Ctrl-click, or Space from the keyboard, adds or removes one. The selection
bar then says how many are selected and offers, as your level allows: **Expand** (one item, an Editor),
**Show links** (two or more, an Editor), **Remove from the case** (an Editor; not for an item drawn on a
whiteboard; it never touches the dataset), **Clear**, and **Undo select what is lit** after a selection made from the
timeline. With exactly two selected, someone who may resolve records, at Editor, also has **Link as the
same** and **Mark as not the same**, each asking "Why?" (required, kept with the change, up to 1,000
characters). **Remove from view** and **Clear the graph** take items off the case's graph for everyone in
the case ("Nothing is deleted from the data."), and **Show hidden links** brings back links you hid.
**The Selected item** box, at the top of the Inspector in the side column, names the item, its type and its group; an Editor who
may edit the graph sets or removes its **Picture** there, with its marking and legal basis.

**Expanding.** Press Enter on an item, or choose from its menu, to draw its links. Every expansion is
counted first. One that would add more than **500** nodes asks first ("Large expansion"): **Add all**,
**Expand by** one type with its count, or **Cancel**. One past the graph's own limit is refused ("This
expansion is too large", "Nothing has been added."), with **Expand by one relationship instead** and
**Run as a batch job**. There are no saved views: a slice of a case is kept in a dossier. Expanding needs
the Editor level and the right to investigate; without either the page says so and adds nothing.

**A batch job** runs the same expansion on the server as you, reading only what you may see, and keeps
what it finds with the job, for you alone, for a day; nothing is added to the case's own graph and no view
is saved. Its page, **Batch expansion**, says where the job has got to, with **Check again**; when it is
done it says how many items and links it found that you may see, counted again as you are each time you
look, so anything you can no longer read is not counted. A result past the graph's own limit, more than
**50,000** nodes or **250,000** links, is refused with its figures and keeps nothing: narrow it by link
type, depth or dates. The links among the records are found a thousand records at a time, so a result up
to that limit is counted with its links. A batch job needs the Editor level on the case, as expanding does, and the right to
expand; without the level the page says "You cannot run a batch job in this case: it needs the Editor
level, as expanding the case's graph does. No job was started." One that would take longer than ten
minutes is stopped and keeps nothing. One batch job of yours runs in a case at a time, and its page says
so: "Closing this page does not stop the job. While it runs, asking for a batch expansion in this case
again follows it."

**An item's menu** opens on the selection with `\`, the menu key or Shift+F10; it has no mouse route yet.
It holds the selection's actions, an expand entry for each kind of link with its count (the kinds with no
links folded into one line, "‹n› types with no links"), **Find paths…**, **Set picture…**, **Why are
these shown as one?**, **Play on the map** on a person or a vehicle (not one drawn by hand), and, for an
Editor who may edit the graph, **Mark for suppression (hides nothing yet)**. **Play on the map** opens the graph's map with
that person or vehicle chosen for the trail (section 5.3). **Find paths…** asks for the other end and lights each route in turn ("Route 1 of 3: 2 links"),
with **Next route**, **Previous route** and **See the route as a table**.

**Mark for suppression (hides nothing yet)** proposes a record for suppression, in the open. It asks first
"Why should it be suppressed?", which is required and kept with the mark. A mark hides nothing and changes
no record: the item is still shown, cited and exported as before, to everyone who may see it. On a marked
item the menu offers **Remove suppression mark** in its place. A suppression that takes effect, once its evidence is
loaded through Load data, is not built yet.

**Link types.** A link's colour says its type where the type has one. The **Legend** lists the types in
view, with how many of each, with **Icons by value** (a type's icon chosen by one of its properties, such as a phone or a keypad
for an Endpoint, or a parcel over a wall for a throw-over incident). Enter on a legend entry leaves that
type out of the drawing, and Enter again brings it back; nothing is removed. A prison or custody case (the
Prison Intelligence Dataset demonstration case is one) carries the links a prison intelligence analyst works
with, such as **shared a cell with**, **co-defendant of**, **in conflict with**, **visited** and a person's
**role in** an incident, beside the phones, calls, accounts and payments any case can hold.

**Records shown as one.** Records the service thinks are one are drawn as one at the case's **match
strictness**. Records drawn into the graph, by a search, an expansion or a list, arrive already shown as one where they
match at the case's strictness. What is shown as one is worked out for you alone, from the records you may see: a record
hidden from you joins nothing. When someone else on the case changes the strictness, your graph shows it in full when
the case is loaded again; an expansion brings it only for the records it adds. Under the graph, **Match
strictness** says which it is; an Editor or Author changes it to **Strict**, **Balanced** (where a case
starts) or **Broad**. **Why are these shown as one?**, on such an item, explains it.

**Groups and ranking.** **Communities** groups closely linked items (**Collapse all**, **Expand all**, or
`G` on an item). **Ranking: measures such as betweenness**, under the graph, ranks what is drawn by a
measure you choose under **Rank by**, and can **Compare with** a second: Degree, Weighted degree,
Betweenness, Eigenvector, PageRank, Clustering coefficient and Clique Metric (these need the right to run
analysis), and Connection strength, Shared-attribute rarity and Mentions, with its **Strength legend**.

**The timeline strip**, under the graph, works with or without scripts. It is open when the case has dated
events and folded when it has none. Its fold says how many dated events the case has and over what dates. **Over time** has **Play**, **Pause**, a **Speed** of 0.5 to 8
times and **Back to the start**; **Choose dates** and **Show these dates on the graph**, which dims, never
removes, what falls outside them; **Show the whole case**; **Compare with another case**; **Select what is
lit** (section 5.4); and **The same figures as tables, on the timeline page**. **By day and hour** has
**Choose cells** (days, from hour, to hour) and **Show these cells on the graph**, **Weekends, all day** and
**Clear the cells**. With scripts on you can drag across the strip or the grid instead.

**When there is nothing to play**, the strip says why, of what is known, and offers no **Play**: "This case has
no dated events, so there is nothing to play." only when the case's own count, the one its fold says, is
none; otherwise it is the graph's: "Nothing is on the graph yet, so there is nothing to play.", or "Nothing
on the graph has a dated event, so there is nothing to play." ("… a dated event in these dates, …" with
dates chosen). If when the case's items were first seen could not be read, it says "When this case's items
were first seen could not be read just now, so there is nothing to play." Items with dated events put on
the graph later bring **Play**, without reading again (the visual sweep's F02).

**The side column** is the window's height, held in view as the page scrolls, and scrolls on its own. It holds four
panels, **Inspector**, **Metrics**, **Query builder** and **Find connections**, each with Hide and Show, Full width and
Normal width, Move up and Move down, and Resize.
Only the Inspector has anything in it yet (section 5.6): the other three say "Nothing to show here yet.",
and their work is on the graph's own pages, under **Work with this case's graph**. Ask beside the graph
sits at the top of the Inspector.

**Under the graph**, three folds, each saying what it holds: **Matrix view: the graph's items and links, as two
tables** (section 5.11), **Match strictness** with its setting ("Match strictness: Balanced") and **Saved views of
this case** with how many ("2 saved views", or "none yet"). **Hide this section** hides them all, so the graph and its
side column are the focus.

**Saving a view** keeps the selection, and the links between it, as a view of this case (section 5.13): give
it a **Name of the view** and **Save the view**. A view holds at most 10,000 items. The case's graph is
unchanged.

**Not on this page yet:** a lasso, a menu by right-click, and a way to select a link with the pointer (from
the keyboard, `L` steps through the focused item's links).

### 5.3 The map

<!-- needs a new capture: shows the React map before 0.7.5's pages -->
![The map, with sites, boundaries and hotspot cells](images/user/06-map.png)

**The graph now, on a map.** The **Map** tab (section 5.2) opens "‹case›: the graph now,
on a map": "The places among the items on this case's graph now, as you may see them, on the case's basemap. Nothing on
this page changes the graph." The **Graph** tab goes back. Under the map, **Items on the graph now** lists every item on the
graph, with its **Type** and whether it is **On the map** ("Yes" or "No map position"). Someone without the right
**Investigate** sees the items listed and no places drawn, and is told which right draws them. The case map
is always the case's own: there is no map of a saved view, as there are no saved views (R146). The case's
parts (**The case map**) open it. A place you may not see is not drawn, not listed and not counted.

**The map.** With scripts on, the map is drawn on the case's basemap, with **Zoom in**, **Zoom out**,
**Turn left**, **Turn right**, **North up, flat**, **3D** and **Fit to the places**. From the keyboard:
"the arrow keys move it, + and - zoom, Shift with left or right turns it, Shift with up or down tilts
it, and ] and [ step from one place to the next and back, saying each one's name. Every action also has
a button." A place with its own outline is drawn as that shape, raised in 3D by its height. Places close
together are drawn as one dark circle with their number: press it to zoom in and split them. Pointing at
a place shows its name, type, where it is and its events. If the basemap has not been built, the map
cannot be drawn just now, or the browser has no WebGL 2, the page says so, and the table below shows the
same places.

**The key, in words.** Beside the map, **Key** says what each mark means: one line for each type on the
map ("‹type›: a circle", or a square, a diamond, a triangle, a pin, a hexagon or a page), "A line: a
link between two places", "A filled outline: a place's own shape" and the dark circle with a number.
**Places are sized by their events**: the key says "Larger: more events". Where the events cannot be
counted it says instead that every place is drawn the same size. Under **Show on the map**, switches
turn **Places**, **Links between places**, **Places' own shapes**, **Buildings**, **Names** and **Heat:
where events are densest** on and off at once, without reloading; only the layers the map has are
offered.

**The places, as tables.** Under the map, **The places in this view** lists each place with a map
position, its **Name**, **Type** and **Where** ("51.5072 N, 0.1276 W"); choose a name to read its type,
where it is, its events and its links in the view. **The links between places in this view** lists each
link's ends, its type, and whether it is drawn on the map or "One end has no map position." Everything
the map shows is in these tables, so the page can be read without the picture, and without scripts.

**Draw a boundary.** Under **Draw a boundary**, type **The boundary's corners**, one a line, as latitude
then longitude ("51.43, -1.14"), 3 to 50 of them in order around the area, then **Draw boundary**. With
scripts on, **Draw on the map** lets you press the map for each corner instead (by keyboard, move the map
and press Space, or **Add a corner at the centre**; Enter finishes, Esc cancels). The page then says how
many places of the view are inside the boundary and names them, with **Show only these places**, **Show
every place**, **Remove the boundary** and **Change the boundary**.

**Hotspot cells** lists the places where the most events happened, busiest first, with each place's
events and its share of the view's events, as a chart and a table; choose one to show it alone with the
map centred on it, and **Show every cell** to go back. **Where events are densest** gives the heat layer
as a table, each area's centre and its count. Both need the right the page names.

**Find a place.** Type at least 2 letters of **Part of a place's name** (at most 100) and press
**Find**. It searches the gazetteers this case reads: "No outside service is asked." Each place found
has **Show on the map**, which centres the map on it; if more match than are listed, it says "More
places match: say more of the name." Under **Gazetteers**, someone who holds the right to run pipelines
adds a gazetteer to the case's dataset, or removes it.

**Site plans.** **Site plans**, on a page of its own, holds pictures of a site placed on the map by four
points, with a grid whose cells are places in the case. **Add a site plan** takes three steps: upload the
plan's picture, place its four corners on the map, then draw its grid (1 to 50 rows and columns). Adding
one needs the right Edit graph and the Editor level on the case.

#### The trail

**The trail** plays where a person or vehicle was seen, in time order, from the sightings the case
holds. Under **Whom to play**, choose up to two of the people and vehicles on the map (the graph's, or the
view's); with neither, it says there is nobody to play. **Play on the map**, from an item on the graph (section 5.2),
arrives with that person or vehicle chosen: "‹name› is chosen, sent from the graph." Choosing anyone yourself takes its
place. Type **From (UTC)** and **To (UTC)** (for example, 8 March 2026 07:20),
or leave both empty for the day of the first sighting, and press **Show the trail**.

The page then gives each one's number of sightings in the slice and the table **Sightings, in time
order**: when, who, where they were seen (the case's place at that position, or "a camera") and the time
since the last. "Between two cameras the position is not known. The broken line joins sightings in time
order. It is not a route." The first person or vehicle is drawn in long dashes, the second in dots. Step
through with **◀ Previous sighting** and **Next sighting ▶**, or choose a time in the table. With scripts
on, **Play the trail** has **Play** and **Pause**, a **Time in the slice** slider, a **Speed** (5 minutes,
15 minutes or 1 hour a second) and **How long the trail stays** (30 minutes, 2 hours or the whole slice).
At most 5,000 sightings are sent at once for one person or vehicle; at that many the page says there may
be more, and to narrow the time slice.

**Seen at the same camera.** With two chosen, the page lists the times both were read at the same
camera within **Seen at the same camera within, in minutes** of each other (1 to 1440; 15 unless you
change it). "Inferred: “seen together” is worked out from the reads' times and places. Nobody has
confirmed it." The first 50 are listed, and the page says how many more there are. Too many reads to
compare at once shows nothing, and asks you to narrow the time slice or choose a smaller tolerance.

#### Who was read near an incident

Once a boundary is drawn, its result offers **Who was read inside this boundary near an incident**:
the people and vehicles read inside the boundary close in time to one of the case's incidents (a
throw-over, say), most incidents first. Choose the **Time either side of an incident, in minutes** (1 to
1440, 15 by default), whether to keep **Only those near more than one incident**, and, if you like, the
incidents' dates, then **Find who was near**. Each row says who, how many incidents they were near on how
many days, and where they were read. "Inferred: near in time and place. It is a reason to look, not
evidence of taking part." The first 50 are listed and the rest counted. Past what one search works
through, nothing is shown, not even part of the answer, and the page says what to narrow.

### 5.4 The timeline

**The case's timeline** is the case's **Timeline** view (`/cases/timeline?case=…`), a page of its own that
works without scripts and needs the right to investigate. Its tabs, *Show the timeline*, are **Over time**,
**By weekday and hour** and **List**; times are in UTC.

- **Over time** counts the case's events by the day ("Counted by the day."), or by the hour when they all
  fall on one day ("Counted by the hour."). When the case has events on more than 60 days it counts them in
  7-day periods, "Counted in 7-day periods, from ‹day›.", and in 30-day or 365-day periods past 400 of
  those; the total is the same either way. A bar is drawn for every period, and a table gives the same
  figures; periods with no events are not listed. Past 26 periods the table shows 26 a page, says
  "Showing periods 1 to 26 of ‹N›.", and has **Next page** and **Previous page** under *Pages of the
  periods*; every bar is still drawn on every page, and the dates, kinds and item you chose are kept from
  page to page (the owner's R208).
- **By weekday and hour** is a grid of the case's events, each cell an hour of a day of the week.
- **List** lists the events, newest first, a page at a time.

**Show a window of dates** (**From** and **To**) narrows each view to those dates; **Show the whole case**
undoes it, and **Show these dates on the graph** takes the window to the graph. A case with no dated
events says "This case has no dated events."

The rest of this section describes the timeline strip as it was drawn in the workspace before 0.7.5's
pages; on these pages the strip under the graph is described in section 5.2.

![The timeline: daily events across the case](images/user/14-timeline.png)

Open the timeline at the bottom. **Drag across the bars** to choose a period: everything outside it
is **dimmed, never removed**, on the graph and the map alike. The slider under the axis zooms the
axis without filtering. **Play** reveals the network as its events happen, at ½× to 8×. The **⋯**
menu sets exact dates, or overlays another case. **Clear filter** removes the period.

**Select what is lit.** With a period chosen, **Select what is lit** replaces your selection with
every node that has a link with at least one event in the period, its two ends included. A link is
*lit* when it has such an event; a node is lit when a lit link touches it. **Undated links are never
lit**: a link with no event has no date to fall in the period, and there is no setting to include it.
The selection bar says so ("Lit in 5 Jan – 30 Apr 2026: undated links are not included") and offers
**Undo select what is lit**, which gives back the selection you had; it is offered while the selection
is still exactly the lit nodes. If nothing is lit, the selection is left alone and it says so. Dates
are UTC. To reach it from the keyboard, set the period with **Set exact dates** in the **⋯** menu.

**Save as a view**, pressed with the lit nodes selected, keeps them as a view of the case
(section 5.13).

![Cyclical: weekday against hour of day](images/user/15-timeline-weekly.png)

**Cyclical** shows the same events as a grid of weekday against hour, for habits and routines. It
always draws the case's whole range. Hours and days are UTC. Choosing it makes the timeline tall enough
to read the grid's seven rows; a timeline you have made taller stays as it is.

**Choosing cells.** Drag across the grid to choose the cells (a weekday and an hour each) you want; they
stay outlined and the rest of the grid stays visible. For the keyboard, open **⋯** (**More timeline
options**) and **Choose cells (UTC)**: tick the days (Mon to Sun), set **From hour** and **To hour**
(0 to 23), or press **Weekend**. A drag sets the hours too. **Clear** removes the choice, as does **Clear
filter**. Once cells are chosen, the map and its hotspot cells count only the events that fall in them,
the canvas dims what does not, and the status bar counts what is dimmed as for a period. **Select what
is lit** honours them as well: it needs a period chosen on the density view, and lights only links
with an event inside the period and the cells. Choosing cells alone, with no period, does not offer
it.

### 5.5 Search

<!-- needs a new capture: shows the rail and banner before ADR-145 Amendment 15 -->
![Search: suggestions after two characters](images/user/16-search.png)

Press `/` anywhere (outside a text box) to search. Suggestions start at two characters (one, with **Only nodes on screen**), across names, identifiers and titles; choosing one puts it in the case and draws it with what is near it (three links
out), counting first and asking if it is a lot. Cancelling a large draw leaves the chosen node in the case
on its own. **Filters** narrow them: **Ignore case**; **Match**, *Starts with*, *Contains* or *Exact*;
**Entity types** (none ticked searches every type); and **Only nodes on screen**. **Reset filters** puts
them back. When more match than are shown, the box says "Showing the first …; more match. Keep typing to
narrow." Where the search index cannot answer a *Starts with* search, the box says why: "Suggestions match only the exact
start of a name or identifier: this deployment has no search index.", or, while the index cannot be reached or
catches up with recent changes, that suggestions are limited just now. A *Starts with* search is at most 50
characters where there is an index; a longer one is refused in the Conduit's words, "a suggestion is at most 50
characters". A phone number or account reference is read the same way
however you type it, so `07700 900640` finds the number held as `+447700900640`.

**The results page.** Press Enter on the words you typed, with no suggestion moved to, and the results
fill the main area over the view you were on, which waits beneath them as it was and cannot be reached
until you leave them; a suggestion moved to with the arrow keys is still chosen by Enter. The page is
headed "Search results for '…'", with the number of records under it as the Conduit counts them: the
total, or a group's own count once you choose one, and "(counts may be incomplete)" when the Conduit
cannot be sure. **All**, then each group with its count, narrows the list. Each group counts its own records, and a record can
be in more than one (a document is both a Document and *Mentioned in documents*), so **All** need not be the groups
added up; the page says so where there is more than one group. Beside it, under the page's
own filters, **Datasets** and **Dates** narrow it again to what the search offers, and **Clear filters**
undoes them. The search box's **Filters** shape its suggestions alone: the page starts at **All** with
no filter. Results come 20 a page, with **Next page** and **Previous page**. Each gives its name as the
canvas names it, its type, why it matched and its date, and for a document the passage with the
matched words marked. **Show on graph** puts the records the result stands for on the graph, selects
the first and takes you there; a record the result names that could not be read is said, as in "1 of
its 2 records could not be read.", never left out in silence. **Open**, for a document, sets the
results aside and reads it over the view; they come back when you close it. **Back to ‹view›** returns
to the view as you left it. With nothing found the page says "No records match '…'.", or "No records
match '…' in this group." once a group is chosen, with **Clear filters** where a filter is on. Where
Ask & Chat is offered to you, a last line, "Ask a question about '…' instead", opens its page with your words
in the question box, sending nothing until you press **Ask**.

A search can be at most 200 characters. A longer one is refused, saying the limit and how many
characters yours has, and is never cut short: shorten it and press Enter again. Other refusals come in
the Conduit's words, as when a date filter's end is before its start ("the date filter ends before it
starts") or a page is asked for past the deepest the search lists ("results are listed 1000 deep at
most; narrow the search to see further").

Where the search index cannot answer, the page says so in one line, such as "Search is limited to
exact identifiers: this deployment has no search index.", and looks no further than the first 100
exact matches. Its counts are of those, and always marked incomplete; the datasets are offered without
counts, and there are no dates to filter by. A date filter already set is not applied, and the line
then adds "The date filter is not applied." **Next page** is offered only while a further
page holds records, and where the search found more than 100, the last page's line adds "Only the
first 100 matches are listed, and the filters apply to those alone.", even when a dataset or a group
has narrowed the list.

**Add many from a list.** The list button beside the search box (**Add many from a list**), and the fold
of that name in **Where to start**, take a list of identifiers and draw what is found. Adding needs
Editor on the case; without it, the box says so.

1. Paste identifiers into the box, or choose a `.txt` or `.csv` file (its first column; a first row that
   is a header such as "identifier" or "prison number" is left out). They may be prison numbers,
   National Insurance numbers, phone numbers or account references, one a line or separated by commas
   or spaces. A number written with spaces, such as `+44 7700 900640`, is one number.
2. Press **Count**. It says, for example, "40 identifiers read. 37 found, naming 36 different records.
   3 matched nothing you can see. 1 repeated." Nothing is on the canvas yet. Changing the text clears the count, so a count is
   always of what you would add.
3. Press **Add** to put the nodes on the canvas without their links; **Show links among all** in the
   canvas toolbar's View group then draws the links. **Add with all links** draws the links among
   the nodes added and those already there instead. For a very large view it adds the nodes without
   looking for links, as Expand does. It then says how many records are in the view ("36 records are
   in the view"): each record once, one already on the canvas included. **Cancel** (or Esc) empties
   the box.

What the figures mean. *Found* counts every identifier that resolved, repeats included. *Matched
nothing you can see* is one figure for an identifier that does not exist and one you may not see: the
words, the counts and the work done are the same either way, so a list cannot be used to test whether a
hidden person exists. *Repeated* counts identifiers that name what an earlier one did, so three
spellings of one number count three times as found, twice as repeated, and as one record; when the
records found are fewer than the identifiers found, the count says how many different records there are. If more records than the lookup reads
share a value, it says so, "could not be told apart", rather than guessing. A number is matched only to a
phone number and an account reference only to an account: a PIN holding the same digits is not a match.

The limit is **5,000** identifiers at once. More is refused, naming the figure, and nothing is added;
split the list. A list that would take the canvas past its limit adds nothing, and says how many it would have been against the limit.
The box is never shown an identifier back, only counts.

### 5.6 The Inspector

![The Inspector on an incident: the selected item, its details, its provenance and its links](images/user/17-inspector.png)

The **Inspector** is the first panel in the live graph's side column (section 5.2). With nothing selected
it says "Select an item or a link on the graph to see it here."

**The selected item** shows its **Details** (its **Type**, its **Marking** and its properties), its
**Provenance** (its **Source** in the Matrix view's words: "Recorded", or "Inferred by a model, not yet confirmed" until a
person confirms it, or "Not yet matched"; **First seen**; **Last confirmed**, when it has been; and **Read from**, how many
source records, never which, or "Not shown: it comes from a dataset this case does not read"), **Its
links in the case's graph** (how many of each type, or "It has no links in the case's graph."), **Who
shares its contacts** and, for someone who may trace ownership, **Neighbourhood risk** ("Its score from
the case's alerts near it, on a page of its own."). Under **Who shares its contacts**, choose **Ask who
shares contacts by ‹type›** for one kind of link at a time: it lists who shares at least two of the item's
contacts, the ten who share most first, with **Show more** up to fifty.

**The selected link** shows its **Details** (**Type**, **From**, **To**, **Marking**, **Dates** and its
properties); its **History** of changes ("This link has not been changed." when there are none); its
events, emails or messages, fifty to a page with **Newer** and **Older**, and **Read** for an email; and
its **Notes**. An Editor who may edit the graph has **Change this link**, except on a drawn link or a
same-as link, and adds a note with **Add a note**; only a note's writer may change or remove it.

**What you read, not what a machine stores.** A property is named as you read it ("Prison number", not
`prison_number`). The Inspector shows no item id and no link type id. A link whose other end is not on the
graph names that end in words rather than by its id.

**Left out for now**, at the end of every selection, says what the Inspector does not show yet: "Left out
of this panel for now: a link's strength explained, judgements and an item's own picture." It shows
no **source file or row** (the file and row a record came from); where a hotlist match came from is on its alert (section 7.5). Without scripts, the page says
"This item's details and links are on the live graph.", and an item opened there has **Play on the map**; the map says
when it is not one of the graph's people or vehicles.

### 5.7 Metrics

![Metrics: a ranking by betweenness](images/user/20-metrics.png)

**Metrics** ranks what is drawn by degree, weighted degree, betweenness, eigenvector, PageRank,
clustering coefficient, the clique metric, connection strength or shared-attribute rarity (§5.12),
and can compare two. Choose a row to go to it. Its filters — relationship strength, a metric's
value — dim, never remove. A metric is shown as size, never as colour.

### 5.8 Find connections

![Find connections: two people, and the routes between them](images/user/18-find-connections.png)

Choose a **From** and a **To** — by search, or the node you have selected — and **Find connections**
says how many degrees apart they are and lists the routes at that distance, then widens one degree
at a time, up to eight. Each route names its people and its links ("Vance, Callum → Fairlop, Dominic →
Skellion, Rory, by passes items to, then associate of"): two routes through the same people by
different links are different routes. Any route can be drawn on the canvas, marking each node with its distance
from From. **Find paths to…** in a node's menu gives the shortest paths between two selected nodes.

### 5.9 History

![History: each named step, with Restore](images/user/11-history.png)

**History** lists what you did to the view as named steps — "Expanded 36 nodes from 1 seed", "Opened
an alert" — with how much each drew. **Restore** goes back to any of them. "Last change" on the
canvas toolbar opens it too. An edit to the case's brief appears as "Edited the brief" and cannot be
restored (section 4).

### 5.10 The query builder

The **query builder** is a page of its own, **Query builder: ‹case›**, opened from the live graph's
**Build a query, with measures and cross-filter (query builder)** (section 5.2); the graph's side column
has a Query builder panel, but it is empty for now. "Draw the pattern you are looking for, part by part. It
is counted before it runs, and nothing is added to the case's graph until you say so." The page works
without scripts. It has no measures and no cross-filter, whatever its link says.

- **Add a part**: choose the **Type of the part**, then **Add the part**. A pattern holds at most 26 parts.
  Under **Find an item to pin**, find an item by its words and **Pin in the pattern** to fix a part to it.
- **Link two parts**: choose **From part**, the **Link** and **To part**, then **Link them**. Every part
  must be linked to the first, or pinned.
- **Count and run**: **Count the matches** says about how many items match ("About 12 items"); **Run the
  pattern** lists them (**Name**, **Type**, **Marking**); **Add these to the case's graph** puts them on
  the live graph, which needs the Editor level. Too many to show says so, and asks you to add a condition
  or pin a part; nothing is cut short.
- **Save this pattern**: give it a **Name for the pattern** and **Save the pattern** (an Editor); **Your
  saved patterns** lists each with its version, and **Load** brings one back.

**A condition on a part.** Under **Add a condition**, choose a property of a part, type a value and press
**Add the condition**: the part then matches only where the property equals the value ("‹type›, where
`niu_area` is “North Wing”").

- It is an equality. There is no "not", no range, no list of values and no "contains".
- A part carries at most three conditions; the value is at most 200 characters.
- Only text properties the case's data model marks as searchable are offered, and never a sensitive one.
  A pattern naming a sensitive or unsupported property is refused with the property named, before anything
  is counted.
- The condition counts and runs inside what you may see, like the rest of the pattern: a hidden item that
  would have matched leaves no trace in the count.

**Ask in words.** Under **Ask in words**, type **Your question** ("Ask about the case in a sentence, and the
model proposes a pattern for it. Nothing runs until you count or run it.") and press **Propose a pattern**.
"The model may take up to 15 minutes to answer. Keep this page open, and press Propose a pattern once." The
model is given only your question and the case's vocabulary, not your data, and it cannot run anything.
Its proposal is drawn as the pattern, with the model's explanation, a count made before anything runs, and
"Proposed by ‹engine›, from your question. Check it before you run it." **Restore the previous pattern**
puts back what you had. Where the question cannot be put as a pattern, the page says "Could not express the
question as a pattern.", with the reason. Asking needs the right to ask the model.

A drawn pattern becomes an alert rule over several items in Rules and alerts (section 7.5).

### 5.11 The Matrix

**Matrix view**, a fold under the live graph (section 5.2; **Matrix view: the graph as two tables** jumps
to it), shows the same graph as two tables: **Items** and **Links**. It is the way to work through the
graph with a screen reader, or whenever a list reads better than a picture. It is drawn from the live
graph, so it needs scripts; without them, each saved view has its own matrix view as tables, on its own
page (section 5.13).

- **Items** has a row for each item on the graph: its **Name**, **Type**, **Marking**, **Source** and how
  many **Links in view** it has. **Links** has a row for each link: the **Link**, **From**, **To**,
  **Marking** and **Source**. **Source** says where it came from in words: **Recorded**, **Inferred by a
  model, not yet confirmed** or **Not yet matched**.
- The tables hold only what the graph holds. What you are not cleared to see is not in them, and they give
  no count of it.
- Choose a column's heading to sort the whole table by it. Each table's caption says how it is sorted and
  which rows are shown ("Rows 101 to 200 of 12,481"); a long table is shown a hundred rows at a time.
  **Sort links by connection strength** and **Sort links by rarity** add that column to **Links**.
- Each row has **Show**, which puts the graph's focus on that item.

From the keyboard: "Each table is a grid: Tab reaches it once. The arrow keys move between cells; Home and
End go to the ends of a row, and with Ctrl to the first and last cell; Page Down and Page Up turn the page;
Enter selects a row on the graph too, and Space adds it to the selection or takes it out; Show puts the
graph's focus on that item."

### 5.12 How connection strength is worked out

How strong a link is drawn rests on three ideas. Each can be seen, filtered and explained on its own.

**1. The link's own evidence.** A link's stored weight comes from that link alone: how often it
occurred, against what is heavy for its type (forty calls, twelve weeks in one cell, six payments),
and how recently, halving every ninety days. A standing link (custody, family, co-defendants, group
membership) has a fixed weight. No other link moves it, so nothing you cannot see changes it.

**2. Influencers.** An influencer changes how strong a kind of link is drawn when you look at it:

| Part | What it says |
| --- | --- |
| **What triggers it** | A record that evidences the link: for example an Incident whose category is assault, disorder or find, at one end of the link or involving both people. Or **a dataset**: every link in that dataset (an assaults table, say), as the client's own code boosts a whole table. **Direct links** have no trigger. |
| **Which links it changes** | Named link types, such as *In conflict with* or *Role in*; or *a pair linked through a shared value* (two people who share a phone, say), which takes an added boost only. |
| **The change** | **Add** a boost (the usual), **multiply**, set a **floor** (at least this strong), or **exclude** (no stronger than its stored weight). |
| **Its size, and a label** | The label is what the legend shows. |

The service ships two. **Direct link**: calls, money transfers, visits and cell shares are drawn
stronger than links that are only inferred or shared. **Evidenced by an assault, disorder or find**:
a role in such an incident, and a conflict, association or cell share between people in one, are drawn
stronger. Their sizes are calibrated so that a boost moves an ordinary link about as far as doubling
its count would. Boosts add up.

**An influencer applies only if you may see the record that evidences the link,** or, for a dataset,
only if your case reads that dataset. An assault report above your clearance never thickens a line
you can see, so it never tells you it exists; a dataset your case does not read is not named in your
legend at all. The stored
weight never changes: influencers are applied as the link is read, so a change takes effect at once.

**3. Shared-attribute rarity.** Two people who share something few others share are more interesting
than two who share what everyone does. A thing two people of one kind share (a cell, a phone number, a
visitor, a report, a group) is a **shared value**. By default rarity is worked out as the **share of pair links**: a value held by *k* people links *k × (k − 1) / 2* pairs, and its rarity is one less its share
of all the pairs linked through values of its kind. A phone two people share, among phones that link
few pairs, scores near 1; the prison everyone is held in scores near 0. Two people take the rarity of
the rarest value they share. Your installation may choose the earlier measure instead, **inverse
frequency**, which adds, for each thing two people share, the logarithm of how many people there are
over how many share it; the legend says which is in force. It is worked out per dataset unless you
choose across the case's datasets, and **only over what you may see**: if two analysts have different
access, they can see different rarity for the same pair, and both are right for what each may see.
Rarity is its own measure, never folded into the strength, except under rarity plus adds (below).

**Two compositions.** How the three ideas make a strength is the installation's choice, shown in the
legend:

| Composition | Strength is | Drawn on |
| --- | --- | --- |
| **Standard** (shipped) | the link's stored weight, from its own count and recency, with the influencers applied | 0 to 1 |
| **Rarity plus adds** | rarity plus the influencers' added boosts, with no count and no recency: a raw sum | 0 to 1, through a curve that keeps the sums' order; the Inspector also shows the **raw sum on the raw-sum scale** |

Under rarity plus adds, a stored link's rarity is that of the link itself among the links of its type you
can see in its dataset (one less one over how many there are), and a pair linked through a shared
value takes that value's rarity. Only added boosts count in the sum: a multiplier, floor or exclusion
is left out, and the legend says so. Because rarity is worked out over what you may see, so is a strength under rarity plus adds. An installation chooses its composition in the same way as its influencers (a
proposal and a second person's approval); a case's Author may switch one case to rarity plus adds, to
compare the two on the same case, and back.

**Where you see it:**
- **The legend** lists, under *Connection strength*: the composition in force (marked **Case
  override** if the case chose it); the rarity measure, which only the installation chooses; every
  influencer in force in the case — what triggers it, the links it changes, the change and its size,
  and where it came from (shipped, installation-wide, or **Case override**); which link types count
  as direct; and the rarity note. It is read again whenever you come back to the window, so a change
  the case's Author made elsewhere shows when you return.
- **Metrics** (§5.7) offers *Connection strength* and *Shared-attribute rarity* to rank by and to
  filter by. Choose one under **Filter** and slide **Metric value at least**: a link below the
  strength, and a person none of whose links reach it, fade; with rarity, a person whose rarest
  pairing in view is below it fades. Nothing is removed.
- **The Matrix** (§5.11) gives each link its **Strength** and the **Rarity** of its two ends, and sorts
  by either. Each column fills in as soon as its answer arrives (the strengths in a second or two, the
  rarity of a large view's every pair can take longer) and reads **Working out…** until then. A link
  with no strength you can see reads **Not worked out**; two ends with nothing rare to share (of
  different kinds, or in no common dataset) read **None**. If the rarity is refused (a view with too
  many pairs) the strengths still show, and the line above the table says why.
- **The Inspector** explains a selected link under **Connection strength**: its count against what is
  heavy for its type, when it was last seen, the rule and weights version it was worked out under,
  each influencer that changed it and the kind of record (or the dataset) that evidenced it, and what
  its two ends share, rarest first, with the measure named. Under rarity plus adds it shows instead the link's rarity term, each boost added, and the **raw sum on the raw-sum scale**, beside the strength
  it is drawn at. With two people selected, **What these two share** does the same for them.

**Who changes influencers.** An installation-wide set is proposed in the Glass's **Connection
strength** (under **More**) by someone holding the right to manage influencers, and takes effect only when **another**
person with that right approves it; the proposer can withdraw it but never approve it, and every
version is kept; a version may also choose the composition and the rarity measure. A case's **Author**
may add influencers for that case, switch off installation-wide ones in it, or choose its composition
under *How strength is worked out in this case*; that needs no second person, because it changes only
that case, and the legend marks it. Both are recorded in the audit.

**Rules on strength.** A rule written as a sentence (§7.6) may say "and the connection strength
between it and … reaches X", or "… the shared-attribute rarity between it and another … reaches X". A
strength figure is on the drawn scale (0 to 1) or **on the raw-sum scale** (the raw sum, which only rarity plus adds has: under the standard composition such a rule raises nothing). It is previewed like
any other, and judged as its author, on what its author may see: it never raises an alert on evidence
its author could not read.

### 5.13 Saved views

A **saved view** is a saved lens on the case: what was drawn, its filters and its period. It is never a
copy: there are no branches, and nothing in a saved view changes the case.

- **Saving.** Select what matters and choose **Save as a view** in the selection bar; name it under
  **View name** and **Save view**. A new saved view is yours alone.
- **Finding them.** **Saved views (n)**, on the case line, opens the **Saved views** panel: on the case's
  own screen it is the one route to them, and the **Cases** panel, from **All cases**, still lists each
  case's saved views. The list starts with **The whole case**,
  marked *Open now* when no saved view is open, and offering **Open** (*Open the whole case*, to a screen
  reader) while one is, which does what **Back to the whole case** does. Then each saved view you may see,
  with its *Private* or *Shared* tag. One saved under the name the Glass gives a selection ("Selection of
  3 nodes") is told apart by a second line: its first item, as you may see it, and when it was saved
  ("‹first item› · saved 14 Nov 2026, 12:01"), or when it was saved alone ("Saved 14 Nov 2026, 12:01").
  The one open now is marked *Open now* and offers no **Open**; the others offer **Open**, and to the
  person who saved them **Share with the case** and **Delete** ("Delete this view? Nothing on the case is
  deleted with it."). Before you have any it says "No views yet. Select nodes on the canvas and choose
  *Save as a view*."
- **Opening one** reads the case through it, read-only. The case line says so: "Saved view: ‹name›", its
  *Private* or *Shared* tag, **Details ▾** and **Back to the whole case** (the GOV.UK back link in that
  look). Nothing is drawn over the graph, so it does not move when a saved view opens or closes.
  **Details** opens over the graph and says how many of its items could not be shown when any could not,
  "Nothing in a saved view changes the case.", and, for a saved view opened from an alert, "From alert
  ‹title›" with **← Back to the alert**; for a merged drawing it offers **Notes from the drawing (n)**. Esc
  closes it. A saved view opened from an alert also offers **← Back to the alert** on the case line itself.
  Focus moves to the saved view's name on the case line; **Details** is the next Tab, then **Back to the
  whole case**, which returns focus to **Saved views (n)**. An action that would change the case says
  instead "This is a saved view: nothing in it changes the case. Go back to the whole case to change it."
  With no saved view open the case line ends "Whole case".

### 5.14 Drawing boards

A **drawing board** is where you write down what you know that the data does not yet say: you
declare a person, an account or a place, and draw the links between them. What you draw goes into
the case's own **analyst layer**: it is read with the case's dataset but never written into it, and
no other case can see it or infer it. The analysis canvas never draws.

**Opening a board.** Choose **Drawing board** in the top bar's view switch: "Drawing boards in case
‹name›", and above the board, "Drawing board: your sketch; it does not change the case's data.";
**Graph**, in the same switch, takes you back to the case's data.
**New board** asks for a **Board name** and where to **Start from**: blank, **From a view of this
case**, or **From the selection** (its items as live references); then **Make the board**. A new board
is yours alone until you **Share with the case**; on a board someone else drew you read it, "Read
only: drawn by ‹name›".

**A drawing as a case of its own.** **New drawing as a case of its own** asks for a **Drawing name**,
the **Highest marking it may hold** and a **Starter model** (the POLE core alone, FIBO, NIEM or
STIX), then **Start the drawing**. It makes a drawn dataset, its case with you as Author, and its
board.

**Drawing.** Each item asks "What do you call it?", its type from the dataset's model, its marking,
its **grading** in the deployment's scheme (5x5x5 by default: source, intelligence and handling) and
where it comes from: a source note, a document the case holds, or both. Without a source it says "Give
a source note or choose a document of the case: where this comes from." **Add to board** places it,
"‹name› added to the board, with a watch for it". Dragging an item moves it. To draw a link, drag its
⟶ handle onto another item, hold Alt while dragging, right-click and choose **Draw a link from
here**, or use **Draw a link…** from the keyboard; a link asks the same questions, then **Draw the
link**. A link may join a drawn item to a loaded one; the loaded item is untouched. When no type
fits, leave the type unchosen, type a name under **Or a new kind of link** and say **Why no kind of link
fits** (section 5.15).

- **The marking ceiling.** A board says the highest marking it may hold. An item, an edit or a
  picture marked above it is refused, in words.
- **Your own items only.** You edit the items you drew, and **Withdraw the item** (or **Keep it**)
  instead of deleting it; withdrawing ends its watch, and the record of it is kept.
- **Pictures.** **Add the picture** takes an upload, with **The picture's marking** and **Where the
  picture comes from**, or an image document already on the board. A reader not cleared for the
  picture sees none.
- **Looks like a loaded item.** Where a drawn item resembles something loaded, the board lists the
  pair: **Same: X is Y** keeps a link in this case ("Marked as the same: a link is kept in this
  case, nothing is merged"), and **Not the same** says the opposite. Neither changes the loaded item.
- **Same as….** With two items or more on the board, **Same as…** asks for a **First item** and a
  **Second item**, then **Submit as the same**: "Submitted as the same, for another person to check."
  Each stays as it is; nothing is merged.
- **Who may draw.** You need the rights to submit data and to investigate, and only a board's
  creator draws on it.

**What you draw is submitted data.** Each item you draw on a board is submitted data: another person checks it, and it is merged into the dataset from Load data. A board has no **Promote…** any more. **Promotions from this board** still lists a promotion sent before submitted data began, as *Waiting for review*, *Committed*, *Rejected* or *Reverted*, and one waiting is still reviewed by one of the dataset's Authors who may review promotions, never by you.

- **Alerts on a board.** A board shows an **Alerts** panel: the case's open alerts by source and age,
  and the newest, counted for you. Nothing is opened from it. On the canvas, an entity with open
  alerts carries a badge: **!** for one, **!3** for three.

**From the graph: Add to a board and Attach evidence.** On the case's graph, an item's menu (open it with \\ on the
selected item) and an item open in the Inspector offer **Add to a board** and **Attach evidence…**; a link offers **Add to
a board**, which places both of its items. Each asks **Which board**: your own boards, the one you opened last first, or
**A new board** with its name. **Add to the board** places the item as it is in the data ("‹name› added to the board.");
nothing about it changes. **Attach evidence…** opens the chosen board's form: the **File** (a picture, a video or a text
file), **What it shows**, its marking and its grade, then **Attach**. The file is added on that board as Evidence of the
item, with the item placed beside it, and both are submitted data, *Added* with your name ("Evidence attached to ‹name›.
It's in Submitted data as Added."). Evidence is attached to items, not links, for now. You need the right to submit data.

**When new data meets a drawn item.** What you draw is watched in the case's dataset, with nothing to
set. When a load writes something that looks like a drawn item (the same identifier, or a like name
of the same type), a **Drawn items** alert, "A load met a drawn item", reaches Rules and Monitoring ›
Alerts, with **Open the board**, and the Ingest Studio's load result says how many it raised for you.
The watch holds while you keep a level on the case. *Coming:* a list of your drawn items' watches,
and a drawn link meeting new data.

### 5.15 Your own link types

When no type fits a link you draw on a drawing board (section 5.14), name a new one on the link form:
**Or a new kind of link**, with **Why no kind of link fits**, then **Draw the link**. The new kind is
submitted for another person to check and used on this case at once, marked proposed, while a data
engineer of the dataset decides it in the Ingest Studio's **1 Model** (added to the draft domain
model, or declined); the person who proposed it never decides it. The case has no page of its own for
link types any more, and the graph no longer offers **Define a new link type**.

## 6. Ask & Chat: questions to the model

<!-- needs a new capture: shows the rail and banner before ADR-145 Amendment 15, and the drawer without its Expand (ADR-145 Amendment 20) -->
![Ask & Chat (named Questions in this picture): ask about the documents in this case](images/user/12-questions.png)

**Ask & Chat** (on the rail; it was named *Questions*) asks the deployment's model about what you choose
under **Read from**: **Selected items** (what you have selected, everything one link from it, and the
documents among them; the choice when something is selected), **Everything on the graph** (every item,
link and document you can see), or **Whole case** (the case searched with your question's own words, as
you, so it finds things by their names and words, not by what they mean; a question of more than 200
characters is refused, with what to do instead). Above the question it says what that is about ("About:
Tarbuck, Kyle and 1 other"), what will be read ("Will read: 1 document, 3 items and 2 links") and which
engine will answer, before anything is sent. It answers from the documents and **graph facts** only,
citing each — **Draws on** opens a document. Under *Whole case*, a document on the canvas is read whole
and one elsewhere in the case by the passage the search found; each other record found is a source,
cited as `[S-n]`, which selects its records on the canvas. With no document to read it answers from the
links and events, and says so under the answer. What it
proposes, you **Accept** or **Reject**; an accepted proposal enters the graph as *inferred*.
**Ask the model about these…** on any selection saves it as a private view and asks there. Asking
needs Editor.

**An answer's items.** Under an answer whose markers stand for items, **Show all on graph** puts every
item they stand for on the case's graph and selects them together, the view moved to the first; a saved
view that is open is closed first, since the items go on the case. What it cannot show, a record you may
not see or no longer held, or a link whose two ends you cannot both see, is told only as a count ("3 of
this answer's items could not be shown."), never which. Past the graph's limit it adds nothing and says
so ("Too many for the canvas: … Nothing was added; Save as a view, under the answer in Ask & Chat, keeps them all.").
**Save as a view**
opens the *Save as a view* form under the answer, named "Answer: " and the question (cut at a word after
72 characters), or "Answer from Ask & Chat" when there is no question; saving says "Saved as a view:
‹name›. Open it from Saved views." It is a saved view of the case, private to you until shared, and
**Saved views (n)** counts it (section 5.13). An answer whose markers stand for links alone offers only
**Show all on graph**.

**Earlier questions.** The questions asked in the case (or in a view) are listed in the order asked, the
newest open with its answer and each earlier one closed to its question's line. Choose a line, or press
Enter on it, to open that answer, and again to close it; opening one closes no other. Asking a new question
closes every earlier one. A closed answer's markers and buttons are not reached by Tab until it is open; if
it holds proposals you have not yet accepted or rejected, its line says so: "2 proposals to decide".

**A drawer, or a page.** Ask & Chat opens as a drawer at the right of the screen, beside the view, which
you can go on using. **Expand**, at the top of the drawer, turns it into a page filling the main area, as
the search results do, with the view you left kept beneath it, unchanged; the question you were typing,
the engine you chose and your place in the conversation go with it. On the page, **Show as a drawer**,
beside its heading, turns it back. Each time you open Ask & Chat it opens as the drawer. **Close**, Esc,
or pressing Ask & Chat on the rail again closes it; focus returns to what you opened it from, or to Ask &
Chat on the rail. On the page, **Back to** the view (*Back to Map*, say) is its first link and puts that view back,
as does pressing Ask & Chat on the rail again. A search from the page shows the results in its place, and
the results' *Ask a question about '…' instead* opens the page in theirs; Back from either goes to the
view, not to the other. Choosing a view, a saved view or another place leaves the page too; the drawer
stays beside a view or a search you choose, and closes when you go to another place. Selecting a marker
in an answer, or **Show all on graph** under it, shows the graph with those items in view; the drawer
stays beside it, while the page closes.

**Graph facts.** Along with the documents, the model is given a numbered, plain account of the graph
around what you have selected and one link beyond it (the whole view when nothing is selected). A
timeline period, if one is set, limits the links and events to it. The account lists each entity by type
and name; each link among them as a fact, `[G-1]`, `[G-2]`, with its type, its two ends by name, its first
and last date, how often it occurred, its dataset's label and whether it is direct or inferred; and the
events for each month. It holds only what you may see, and never an identifier of the system. It has no
path facts: a question about a connection is answered from the links it holds.

In an answer, each `[G-n]` and `[S-n]` is a short marker, one space after the words it follows. Its name,
read aloud and shown when you point at it, says what choosing it shows: "Show on the graph: SHAH, Rohan –
associated with – MERCER, Dana" for a fact, its two ends as the canvas names them, or "Show on the graph:
KESTREL, Ann" for a source. A line under the answer says "Select a marker to show that item on the graph."
Choosing a fact's marker selects what the fact stands for and brings it into view: the link if one drawn
link is meant, otherwise its nodes. An answer kept from before facts were described names a fact by its
number, "Show on the graph: graph fact 1". Read aloud, each name ends with the marker itself, "…, [G-1]", so
you can say the marker you see to choose it. A fact the model
cites that was not in the account it was given is dropped and counted among the items left out.

The documents and the graph facts share one limit. Over it, the question is refused, saying how many
characters each came to and the limit, and that nothing was sent: narrow the selection, narrow the timeline
window, or open a smaller view of the case, then ask again. Your question stays in the box. Nothing is trimmed. An
answer is shown later only to someone who could see every item it was built from, so a reader cleared
lower does not see an answer built on events above their clearance. An answer kept before that was
recorded may still be shown as before.

**Choosing the engine.** Where the deployment offers more than one model engine, a **Model engine**
choice sits above your question: the deployment's own model, and any provider your administrator has
enabled, such as Gemini. The one your administrator chose is selected; change it before you ask to use
another. Where only the deployment's own model is offered,
there is no choice to make, and none is shown. Choosing an engine is a request, not a promise: material
your deployment may not send outside is always answered by its own model, whatever you choose. If an
engine cannot be used — it is no longer enabled, or has no key — the question is refused in words and
nothing is sent; choose another and ask again.

**Engines you cannot choose, and why.** Beside each provider the choice says **under contract** or
**no contract**: whether your organisation holds a privacy agreement with that provider. Your
administrator also decides, for each dataset, whether its material may be sent to a provider at all:
never, only to one under contract, or to any. An engine your case's data may not reach is still listed,
marked **not available**, and cannot be chosen; the reason is written beneath the choice, for example
"Gemini: Not available for this case: “Enron corpus” is set to egress none, never sent to a hosted
engine such as Gemini." If the engine your administrator made the default is one of these, the
deployment's own model is chosen instead. Every dataset starts at "never", so until your administrator
changes yours, every question is answered by the deployment's own model.

**"Answered by …".** Under each answer, a small line says which engine and model produced it, for
example "Answered by Gemini (gemini/gemini-2.5-flash)" or "Answered by this deployment's own model
(granite4:micro)". It is what the deployment says it used, not what you chose. An answer kept
before engines were named has no such line. **Ask to search** shows the same choice and line, and the
choice applies there too: your question is about the case, so it goes under the case's handling and
from the case's datasets, through the same two checks as Ask & Chat. It reaches the engine you chose
only when the case's material, as you see it, may leave the deployment and every dataset of the case
allows that engine; otherwise the deployment's own model answers, and its line says so.

**On a deployment with a GPU.** Where your administrator has given the deployment's own model an
NVIDIA graphics card (GPU), that model answers much faster than on a computer's processors alone.
It is the same model, so its line reads "(granite4:micro)" as before, unless your administrator chose
another. Nothing else changes:
the same material stays in the deployment, and the same checks decide which engine answers.

To ask in words for a pattern rather than an answer, use **Ask to search** in the query builder (section
5.10).

## 6a. Load data: sources, pipelines and held rows

**Load data** (key `I`) is the place where data is brought in: "Declare the domain model and the sources,
then build pipelines on the dataset map. Each pipeline is tested before it loads." It is for data
engineers: it opens to whoever holds **Edit pipelines** (in the built-in roles, the Data Engineer, and the
Super user preset), and each page checks again the right its own work needs, saying which right is missing
("‹What› needs ‹right›. Ask an administrator to give it to you."). The [developer guide](developer-guide.md)
goes further into the domain model and what each step of a pipeline does.

### 6a.1 Opening Load data on a case

Load data works through a case, on the dataset the case loads into. Open it from the case: a new case's
banner has **Open Load data for this case**, and a case's empty timeline has **Load data for this case**.
Opened from the top bar or from Home, with no case, it says only "Open a case to load data: it works on the
dataset the case loads into."; it has no way yet to choose a case from there, so go to the case first.

Each page is headed "Load data · ‹dataset›", with a line saying where the dataset stands: its domain model,
its sources, how many pipelines it has and how many are untested, its last run, and how many of the model's
types are mapped. "Working through the case “‹case›”: what loads here goes into ‹dataset›." **Dataset**
and **Switch dataset** move to another dataset one of your cases loads into. A case that loads into no
dataset says "This case loads into no dataset".

Load data's places are numbered in the order the work is done: **1 Model**, **2 Sources**, **3
Pipelines**, **4 Runs** and **5 Releases**. **1 Model** says how many link types are proposed and waiting
(section 5.15). **Roles, teams and Authors** lists your roles and your rights.

### 6a.2 Sources: bringing data in

**2 Sources**: "Each source is registered once, with its marking, legal basis and refresh; every pipeline
that reads it inherits them." **Source tables** lists each source with its **File**, **Marking**, **Legal
basis**, **Version** and **Refresh** ("By hand", "When a file matching … arrives", or "Paused: ‹why›").
Reading it needs the right to add files.

- **Register a source** takes four steps: **Connection** (a file, or an SQL database, an API, JSON files,
  an S3 bucket or Athena), **File** or **What to read**, **Governance and refresh**, and **Check and
  register**: "Nothing is written until you register. The source is then profiled, masked by its marking."
  Governance asks for the **Classification**, **Handling code**, **Originator**, **Owning unit**, the
  units its rows may name and the **Legal basis**, and the refresh: **By hand**, or **When a new file
  arrives (folder watch)**, as the whole file each time or only rows past a watermark column.
- **Files loaded but not registered**: "These files are in the dataset's folder, but no source reads them
  yet. A pipeline can read a file, but it carries no marking until it is registered." **Register these
  files** asks each file's name, marking and legal basis, then **Register the files**.
- **Start a pipeline from a file** opens **Connect**: "Connect asks three things of every source: where
  the data is, the handling marking on it, and the legal basis for processing it." Choose the
  **Connector** (a format with no reader yet is marked "(not yet available)"), and where the data is: a file
  already on the server, a path or address, or one **From your computer** with **Upload the file** (at most
  512 MB unless your administrator set another limit). Answer the **Handling marking** and **Legal basis**,
  then **Create draft**. **Skip rows this case has already loaded** sets key columns that keep a row from
  loading twice. **Continue to Profile** shows the rows sampled, each column's inferred type, its empty and
  distinct values and samples, and **What will hurt later** (a ragged row, say).
- **A source's page** has its **Profile** and **Lineage** (the pipelines that read it), **Edit
  governance**, **Pause the refresh** and **Resume the refresh** (the right to schedule pipelines) and
  **Refresh now**.
- **Files added to the dataset**: images, video and text added straight to the dataset, each a Document
  with its own marking, with **Add files**.
- **Screening lists**: **Subscribe this dataset**, **Stop reading this list**, **Import a list**, **Refresh
  now** and **Schedule**. Rules and alerts shows the lists read-only (section 7.10).

**Not there yet:** **Re-profile** on a source's page only reloads the page, and **Open in a pipeline**
opens the list of pipelines without making one from the source. **Profile** leads nowhere further: go on
from **3 Pipelines**.

### 6a.3 Pipelines

A **pipeline** is a set of steps that loads one source into a dataset. **3 Pipelines** lists the pipelines
loading the dataset, each with its **Status** (*draft* or *deployed*) and **Version**; choose one to see
its steps. **Add a pipeline**, on the **Dataset map**, starts one from **Connect** (section 6a.2). The
**Dataset map** also sets the **Run order**, and **Load this dataset** runs each deployed pipeline in that
order, one at a time, as you: "A Pipeline that fails stops the Pipelines that run after it. The rest carry
on." That needs the right to run pipelines.

**Building a pipeline.** A draft opens in the editor, for someone above Viewer on the case. Its steps are
boxes: **Source**, **Lookup**, **Join**, **Filter**, **Derive**, **Union**, **Dedupe**, **SQL transform**,
**Fuzzy match**, **Map**, **Load** and **Domain model**. **Add to the pipeline** adds one; **Join two
boxes** and **Add the line** connect them; **Apply step settings**; **Remove from the canvas**; then **Save
the pipeline** or **Discard changes**. A deployed pipeline is not changed in the editor: "open a new
version of it to change it", with **Reopen for editing** on Deploy.

- **What this pipeline makes**: each **Entity type** it writes, and what to do **When a record matches**
  (**Use it, or create**, **Use it only**, or **Create**) and on what. The **Map** step binds each field to
  the domain model, with suggestions to **Use this suggestion**. A pipeline that writes nothing says so: "A
  pipeline must finish in at least one item or link of the domain model."
- **A preview** shows at most ten rows: "A preview is not Test: nothing is marked tested and nothing is
  written."
- **SQL**: **Edit as SQL** and **Check SQL** take "One SELECT over the tables it reads, carrying each row's
  _ref. You write it; the Studio never writes or translates it." Writing SQL, and the **Fuzzy match** step,
  need the right to write SQL transforms. There is no other expression or scripting language.

**Test, then deploy.** **Test**, **Deploy as v‹n›** and **Deploy and run now** are offered once the
pipeline is saved ("Save the pipeline first: Test and Deploy use what is saved."). Nothing is deployed until
**Test** passes; **Run the test** needs the right to verify pipelines. **Deploy** sets a deployed pipeline's
schedule and folder watch, with **Run now**. **Load rules** chooses which of the case's rules judge this
pipeline's loads and what a hit does, with **Save the load rules**.

**Not there yet:** the **3 Pipelines** page is drawn without Load data's heading and places, and says
"This page only shows pipelines. Changing a pipeline on these pages comes with Load data's pages." even
above the editor, which does change it.

### 6a.4 Runs and promotions

**4 Runs**: "One row per deployed pipeline, one cell per day. Choose a cell for that day's run reports."
Each cell says whether the day's run succeeded, needs a person, is running, was scheduled and not yet run,
was skipped or missed, or did not happen, and how many rows it held. From here: **Run now or schedule**
each pipeline (on Deploy), **External orchestration and quota** (to mark a pipeline owned by an outside
orchestrator, **Mark owned externally**, and **Take it back**), **Analyst promotions** and, for someone who
may merge datasets, **Merge this drawing into a dataset**.

- **Analyst promotions**: what analysts promoted from a whiteboard (section 5.14), each *Waiting for
  review*, *Committed*, *Rejected* or *Reverted*, decided with **Approve and commit** or **Reject with a
  reason** by someone who may review promotions.
- **Reverting a load is not a button.** Someone who may revert loads is shown the command an operator runs,
  with the Conduit stopped (developer guide, section 6.4).

### 6a.5 Held rows

A rule that runs before each load commits may hold the rows it hits for a person to review. Load data's
card on Home counts them ("3 rows held for review"), and a run's cell says how many it held. They are
decided in Rules and alerts, under a rule's **Held rows** (section 7.7): **Release and load** or
**Reject**, with a reason. Only rows at or below your marking are listed.

### 6a.6 The domain model and releases

**1 Model** holds the dataset's domain model: **Open a draft**, **Save draft**, **Discard draft** and
**Make this draft live**, with **See the version history** and **Reference lists**. A link type an analyst
proposed (section 5.15) is decided there: added to the draft model, or declined.

**5 Releases**: "A release carries this dataset's domain model, its published pipelines and its reference
lists' definitions to another environment, as YAML. It never carries a credential, loaded data, case
membership, an owner, or a licensed screening list's rows." **Read the folder**, **Check the release** and
**Import as drafts** bring one in: "Everything imported is a draft." Exporting needs Edit domain model and
Publish pipelines; importing needs Edit domain model and Edit pipelines.

## 7. Rules and alerts

> **Alerts are worked in Rules and alerts**, the third place (key `R`), "For analysts and rule authors".
> Its pages work on one case: **Alert rules**, **Alerts** and **Reports**, in a list down the side of
> every page. An alert has its own address; **Show on the graph** puts what it matched on the case's graph.
> Every alert you may see is in one queue (7.1); a rule is written on a dataset in the rule editor (7.6)
> and saved as a draft.

### 7.1 The Rules and alerts place

<!-- needs a new capture: shows the React place before 0.7.5's pages -->
![Rules and alerts: the alerts, with a hotlist alert open](images/user/09-monitoring.png)

**Rules and alerts** (key `R`) is the place for alerts. "Rules and alerts is open to people with the right"
it names; without it, the page says which rights would open it. Opened from the top bar, with no case, it
says "Choose a case to see its alert queue." and lists your cases. Every other page in it works on the
case you chose. The first page says what raises an alert: "An alert rule raises an alert when the case's
data matches a pattern. A watch is a saved pattern of yours, checked as new data loads and on a schedule if
you set one. A hotlist raises an alert when a value you are watching appears in the case's data."

Down the side of every page:

- **Alert rules**: **One kind of item** (the rule editor, §7.6), **Several items** (rules drawn as a
  pattern, §7.5), **Hotlists** (§7.5), **Screening lists** (§7.10) and **All alert rules** (§7.4);
- **Alerts**: **Open alerts**, the queue (below), and **Closed alerts**;
- **Reports**: **Figures**, **Trends**, **Published**, **Data feeds** and **Dashboards**
  (section 9).

**One queue holds every alert you may see.** The **Alert queue**: "The alerts the service sends you for
this case. This page only shows them." **An alert concerning anything you cannot see is neither shown nor
counted**, whatever its kind. Under **Filter the queue**, five choices say which alerts to list, then
**Filter**:

- **Whose alerts**: **All, suppressed included**, **Mine**, **My teams'** or **Unassigned**. Only
  **All, suppressed included** lists an alert that is suppressed (§7.3);
- **Older than, in days**: a whole number from 1 to 3,650, or empty for any age;
- **Show which alerts**: **Open, claimed and closing**, **Closed** or **All**;
- **Kind of alert**: **Every kind**, **Rules**, **Hotlists**, **Watched patterns**, **Raised by an
  analyst** or **Drawn items**;
- **Severity**: **Any**, **High**, **Medium** or **Low**.

The server makes the choice. Each row gives the **Alert**, its **Kind** (what a rule looks for, such as
"Structuring", or "Hotlist", "Watched pattern", "Raised by an analyst", "Dataset alert" or "A load met a
drawn item"), its **State** (Open, Claimed, "Claimed by ‹name›", Closing or Closed, with ", suppressed"
where it is), **When** it was raised and its **Case**. The queue gives no count. With nothing to list it
says "There are no alerts for you to see in this case.", with **Set up alert rules**, or, with a filter
on, "No alerts here.", with **Show every alert**.

### 7.2 Severity and who sees an alert

Every alert is **high**, **medium** or **low**. A rule written in the rule editor sets its own severity
(§7.6). So does whoever raises an alert by hand. Every other alert takes its kind's:

| Alert | Severity |
| --- | --- |
| A hotlist match | High |
| A screening match (a case's rule from the template) | High |
| Shared contact details (a case's rule from the template) | Low |
| Any other template's case rule, a watched pattern, a drawn item | Medium |
| A rule made from a template or a saved pattern, kept just for its author | Medium, whatever its template |

**Known issue: a rule kept just for its author is listed as a watched pattern.** Every alert from a rule
made from a template or a saved pattern and kept just for its author is listed as **Watched pattern**,
under **Kind of alert: Watched patterns**, not under **Rules**, and is **medium**, whatever its template
says: a screening match from it, high from a case's rule, is medium. A rule for the case is not affected.

Who may see an alert is said at the top of its page, after its kind and severity ("Hotlist · High severity
· The case team"):

- **The case team**: a rule's alert, and one raised to the case, reaches every member of the case.
- **Team ‹name› only**: a rule whose alerts go to a team (§7.6). Only that team's members who hold the
  case, and the Authors of the dataset's home case, read it. This is enforced in the query that reads the
  queue, not by hiding rows: to anyone else, the alert is not there and is not counted.
- **Shared with team …**: a watched pattern's alert, and a hotlist's alert when its owner has shared it,
  reach the owner and the people of the owner's **unit**.
- **Only its owner**: a hotlist kept to its owner, a drawn item's alert, and a rule kept just for its
  author.

**A rule kept just for you is yours alone** (the owner's R202 and R208). Nobody else in the case reads it:
to them it is not there, in the list, on its page, in **Changes to this case's rules** or in the audit,
administrators included, and its alerts and counts are yours alone. Only you change it, test it or retire
it; another person who tries is told "A rule kept just for one person is changed, tested or retired by them
alone." It cannot be shared: a change that would send its alerts to the case or a team is refused, "A
private rule can't be shared. Make a new rule for the case." When an administrator hands on a leaver's work
with **Transfer and disable**, a rule kept just for the leaver is retired, not handed on.

### 7.3 Working an alert, and closing it

Open an alert from the queue. Its page is headed with its kind, then its severity and who sees it, and
says **What it found**, where it stands ("Raised ‹when›", "Suppressed until ‹day›: ‹reason›", or a close
waiting for a second person), **What fired it** (for a hotlist, §7.5), **What matched** ("3 items:", each
with its type), **The links it cites** and **The transactions this alert cites** (When, From, To and
Amount). An alert from a typology has **See the trend**. **Back to the queue** returns to the queue.

**Show on the graph.** On an alert that matched items, someone who holds the right to investigate has
**Show on the graph**. It first says what it will do: "Show on the graph adds these 3 items to the case's
graph, which everyone working on this case shares. Anything already on it stays as it is, and nothing is
taken off.", with **Show on the graph** and **Cancel**. It then puts exactly the items the alert matched
on the case's live graph, without their links, and opens it, saying "What the alert matched: 3 items put on
the case's graph.", and how many could not be shown, never which. It needs the Editor level ("You need
the Editor level on this case to change its graph. Nothing was added."), and adds nothing past the graph's
limit. *Open the evidence*, which saved a private view of the alert's evidence, is not on these pages.

**Working it** needs the right to triage alerts:

- **Claim** it to work on it. **Release** gives it back.
- **Give to (a member of the case)**, then **Give**: an alert for the case team can be given to a member
  of the case. A person is offered, never an account a service or a loading script uses.

**A team's own alerts** (*Team ‹name› only*) have a lead. The team's lead, or their cover while the cover
lasts, gives each to a member with **Give to (a member of the team)**, and may set one aside: **Suppress
until (at most 90 days ahead)**, a day, month and year, and **Why, in words: the reason for suppressing
it**, then **Suppress until…**. The alert stays open and is listed under **All, suppressed included**
until that day.

**Closing needs a reason, in two parts.** Under **Close this alert**, choose one **Closing reason** —
**True match** ("What it found will be confirmed."), **False positive**, **Duplicate**, **No further
action** or **Referred** — and fill **Why, in words: the reason for closing** (at most 2,000 characters),
then **Close the alert**. **True match** confirms what the alert found ("Closed as True match; what it
found is now confirmed."); every other reason leaves it a suggestion ("Closed: what it found stays a
suggestion."). The service accepts no reason outside this list. After a close, the page opens the next open
alert in the queue, or the queue itself.

**Closing a high-severity alert that someone else may see needs a second person** (§7.12): the button reads
**Propose the close**, and another member approves it.

### 7.4 All alert rules

**All alert rules** is one table of the case's rules and watches: **Name**, **About**, **Maker**,
**Source**, **Dataset**, **Owner**, **Draft or live**, **Expires**, **Last fired**, **Alerts, 30 days**
and **Not of interest** (the share closed as not of interest). Six columns have a filter ("Filter by …");
under them it says how many are shown, and "Counts are of the alerts you can see." **Write a new rule**
opens the rule editor (§7.6).

**A rule's page** says **About this rule**: **What it looks for**, **When it runs**, **Draft or live**,
**Dataset**, **Made** and **Whose alerts** (a rule just for its author: "Its alerts are for its author
alone."). **What it looks for** reads the rule as a sentence, with any conditions it was made with before these pages:
on the item's properties; linked by a link type, within a number of steps, at a location in an area, on one of its
author's hotlists or on a screening list; how often (a number of times, a total amount, or a first time, within some
days); and how strongly connected, where *the connection strength* reaches a figure up to 1, or *on the raw-sum scale* a
raw sum up to 10 (met only under rarity plus adds), or *the shared-attribute rarity* reaches a figure (section 5.12).
It lists its **Versions** ("It has no versions yet." for a new one), and a scheduled rule has
**Schedule and runs** (§7.11). **The rule's files**: "The rule as the standards write it: BPMN 2.0 for the
steps, DMN for the decision.", with **Download as BPMN** and **Download as DMN**, each recorded in the
export ledger; only a rule written as a sentence, for one dataset, has them. **Show its alerts** opens the
case's queue. **Changes to this case's rules**, the rule audit, is offered to the case's Authors and
administrators who may read it (it never shows another person's rule kept just for them), and **Held rows** (§7.7) to an Editor or Author who may read them.

Rules made from the typology templates (§7.9) and rules for the whole deployment, made before these pages,
are listed here and still run; these pages make neither.

### 7.5 Hotlists, and rules over several items

<!-- needs a new capture: shows the React Watches tab before 0.7.5's pages -->
![Watches: hotlists, monitors, and the alerts they raise](images/user/13-watches.png)

**Your watches are kept in Alert rules**, and their alerts are in the one queue.

**Hotlists.** "A hotlist raises an alert when a value you are watching appears in the case's data." Under
**Add a value to a hotlist**:

- **Value**: the value to watch for: a phone number, an email address, an account number, a vehicle's
  registration or any other identifier the case holds.
- **How to match it**: **Exactly this value**, **Starts with this value**, **Contains this value** or
  **Matches a pattern (regular expression)**. "Exact and starts-with compare the value as the case stores
  it, so "07700 900 418" and "+44 7700 900418" are the same number. Contains ignores case, spaces and
  dashes. A pattern runs on the value as the case stores it (a phone number as +447700900418),
  case-sensitively unless it starts with (?i), at most 200 characters."
- **Look in**: **Any identifier**, or one kind of item. The kinds offered are those the dataset's domain
  model gives an identifier: in the core model, a device, an endpoint (a phone number or account), a
  location, an organisation, a person and a vehicle.
- **Review date**, in the future, and **Who its alerts reach**: **Only me** or **Me and my team**. Where
  your deployment fixes this, the page says "This deployment fixes who a hotlist's alerts reach." and offers
  no choice.

**Check what it matches** adds nothing: it says "Would match 3 values in this case today." ("at least",
where the case is too large to count them all), with **See them**, and "Nothing has been added." **Add to
the hotlist** keeps it: "‹value› is on your hotlists. Its alerts reach whom you chose." **Your hotlists**
lists each value with its **Match**, **Look in**, who sees it, its **Review date** and its state, and
**Change who its alerts reach**. Adding a value needs the Editor level on the case ("Only an Editor of
this case may add a value to a hotlist here."). A hotlist takes one value at a time; there is no import.

**A match on something you may not see.** A hotlist matches inside what its owner may see, and a match on
an item hidden from its owner names nothing. Where the deployment is set to tell owners of such a match
(it is not, unless an administrator has set it), only an **Exactly this value** entry raises one, "A hotlisted identifier
matched data you cannot see.", which names no item and has no **Show on the graph**; a starts-with,
contains or pattern entry raises nothing for it. Otherwise no such alert is raised at all.

**Rules over several items** (**Several items**): "A rule over several items is drawn as a pattern: the
items, their types and the links between them. Draw the pattern in the query builder, then save it here as
a rule." Under **Save a saved pattern as a rule**, choose the **Saved pattern** and **Save as a rule**:
"Saved as a rule. It runs as data loads, and every day at 06:00." **Your rules over several items** lists
each with when it runs ("Daily at 06:00, and as data loads", "Weekly, and as data loads" or "Only as data
loads"), its state and its schedule; change it with **How often it runs on its own** and **Set the
schedule**. Saving one needs the Editor level on the case. A rule over several items cannot yet say a time
between its items ("within 30 minutes of an incident"), and none is ended from these pages. Its alerts are
listed as **Watched pattern**.

**A watch that is *Stopped* says why**, beside the word ("Stopped: ‹why›"), in these words (ADR-044
Amendment 1):

- its owner was disabled, or, as a guest, is no longer admitted: "Its owner can no longer sign in to
  the service."
- on a deployment signing in with Entra ID, its owner's access is out of date: "Its owner has not
  signed in to the service within the last 24 hours, so their clearance and unit are out of date. It
  is active again at the first load after they sign in."
- on Entra ID, its owner is not in *People*: "Its owner is not held in
  Admin › People."
- the identity provider refused: "The identity provider refused to act as its owner."
- its owner's sign-in could not be checked at three loads in a row: "Its owner's sign-in could not be
  checked at three loads in a row. It is tried again at the next." One or two such loads leave it
  *Active*, matching nothing, and say so beside the word: "Its owner's sign-in could not be checked at
  the last load. It stops if that happens at three loads in a row." or "Its owner's sign-in could not
  be checked at the last two loads. It stops if the next is the third in a row." (ADR-044 Amendment 2)
- its owner could not be acted as, for no reason given: "Its owner could not be acted as at the last
  load."
- a rule over several items whose saved pattern is no longer its owner's: "Its saved pattern is no longer
  its owner's."
- a hotlist whose value is no longer one the matching takes: "Its value is no longer one the service can
  match, so it finds nothing. Keep it again in a form that is taken."

A hotlist or watch stopped because its owner could not be acted as is active again at the first load
that can act as them. One whose saved pattern is no longer its owner's stays stopped until it is. A
hotlist whose value is not taken is active again at the first load that takes it.

**What raises alerts** says the same words under *Stopped* beside each of your stopped hotlists and
watched patterns. On these pages, what raises alerts is **All alert rules**, **Hotlists** and **Several
items**. A rule there that is *Stopped* says nothing more, as a rule's retirement records no reason.

**A hotlist alert explains itself.** Under **What fired it** it reads, for example:

- "Your hotlist entry 07700 900640 (kept as written), reviewed by 31 Jan 2027": the value **as you typed
  it**, and the hotlist's review date. Only the hotlist's owner sees this line.
- the files the matched record came from, and the row in each: "pid_seized_comms_batch2.csv, row 3".

**Row numbers count data rows from 1**: the first row after the header is row 1, so "row 3" is the third
data row, the fourth line of the file. **Where a matched record belongs to data this case does not read**,
the alert says "read from data this case does not read", with no file and no row: a file name is as much a
source as a row. An alert on another analyst's hotlist is listed to you only when its owner shares it with
your team.

**Drawn items.** Drawing an item on a whiteboard sets a watch for it on the case's dataset; there is no
button. When a load writes something that looks like the drawn item, an alert, "A load met a drawn item",
lands in the queue for whoever drew it.

**Where people sign in with Entra ID** (a deployment on a shared platform), your rules, hotlists and
watches are judged at another person's load, and your watch's own runs happen, only while you have
used the service within the last 24 hours. Otherwise, at a load your hotlists and watches are marked
*Stopped*, with that reason beside it, until the first load after you sign in again: the
administration guide, §6a.7, says why.

### 7.6 The rule editor: a rule written as a sentence

<!-- needs a new capture: shows the React rule editor before 0.7.5's pages -->
![A rule written as a sentence, its drawn pattern, and its preview on the last 90 days](images/user/22-rule-sentences.png)

**One kind of item**, or **Write a new rule** on **All alert rules**, opens the rule editor, **Write a new
rule**. Saving a rule needs an Author of the case who may write rules: "Only an Author of this case who may
write rules can save a rule."

**1. The dataset.** "Which dataset does this rule watch?": "A rule watches one dataset, chosen first and
never changed." Choose it, then **Continue**. A case with none says "This case has no dataset a rule can
watch yet."

**2. The sentence.** The editor reads as a sentence, each blank a choice:

- **Rule name**: up to 120 characters. It names the rule and its alerts.
- **When a …**: the kind of item the rule is about, from "Any kind of item the domain model declares for
  this dataset".
- **… raise an alert of severity**: **Low**, **Medium** or **High**.
- **… for**: **This case's team**, or a team by name; each says who will see its alerts ("Its alerts will
  appear in Alerts, seen by the 6 members of ‹Team› and the home case's Authors.").
- **It runs**: **After each load commits**, **Before each load commits** (then what a hit does: **Load the
  rows, with the alert**, or **Hold the rows for a person to review**, §7.7), or **On a schedule**
  (§7.11).
- **Whose rule**: **This case: its alerts reach the case's queue**, or **Just me: its alerts reach me
  alone**.

**3. Save as a draft.** **Save as a draft**: "“‹name›” is saved as a draft. A draft never runs." It is in
**All alert rules**, under its name.

**Not in the editor yet.** The editor has no blank for conditions on the item, its links, how often or how
strongly connected; a rule's page shows such conditions on a rule made before these pages (§7.4), but
nothing here writes them, and the editor's hint that "Its conditions are offered from that dataset's
model" offers none yet. There is no template.

**4. Preview, test and deploy.** A draft's page has **Preview on the last 90 days** ("Over the last 90 days,
in ‹dataset›, this rule would have raised n alerts."), **Test over the last 30 days** ("Over the last 30 days
it would have raised n alerts.") and **Deploy the rule**. A draft is deployed once it is tested, by another
holder of Deploy alert rules at Editor level or above: its writer is told "You wrote this draft, so another
holder of Deploy alert rules deploys it.", and the one who deploys it is the second person, so nothing
waits ("“‹name›” is deployed. It now runs, and its alerts reach the case's queue."; R113). A draft does not
run until it is deployed. A rule over several items, from a saved pattern, has **Test the pattern now**
instead of a preview.

### 7.7 Held rows

A rule that runs before each load commits may hold the rows it hits for a person to review. **Held rows**,
offered to whoever may read held rows, a data engineer (an Analyst does not hold that right): "Rows a rule could not
judge before its load committed, held out of the graph for a person to review. A release loads them now,
as they would have been; a rejection keeps them as the record of what was refused. Only rows at or below
your marking are listed."

Each load's rows are headed with how many there are, their source and when they were held, with why and
each row. **Release and load** loads them now, after a page asking "Release and load …?" ("They are loaded
now, as they would have been; the case's rules judge them again."), and needs the right to decide held rows
and to load data. **Reject** needs **Reason (required to reject)** and the right to decide held rows; the
rows are kept as the record of what was refused. "Nothing is held for review." when nothing is. Load data's
tile on Home counts the rows held for review (section 6a.5).

### 7.8 Preview on the last 90 days

A draft's **Preview on the last 90 days** (§7.6) counts the alerts it would have raised in the rule's
dataset; it changes nothing. "The preview found more than can be counted at once, so no number is given.
Narrow the rule with a condition and preview again." when it finds too many to count.

### 7.9 Alerts from the typologies

<!-- needs a new capture: shows the React templates form before 0.7.5's pages, which make no rule from a template -->
![What raises alerts: the AML templates, and the form filled from "High-risk jurisdiction"](images/user/24-aml-templates.png)

Rules made earlier from the typology templates still run and raise alerts named for what they look for:
structuring, rapid movement, circular flow, screening matches, shared contact details, unverified
customers, and the four AML templates (**High-risk jurisdiction**, **Large cash**, **Dormant account
reactivated** and **Sudden rise in velocity**). Each is named in the queue's **Kind** column, and its alert
page has **See the trend**. The money-flow templates judge only movements whose two accounts the rule's
author may see. These pages offer no template to make a new rule from.

### 7.10 Screening lists, re-screened when they change

<!-- needs a new capture: shows the former Lists tab -->
![The former Lists tab, before the lists moved to Load data (this picture is to be retaken): each list's version, entries, last update and state, the latest refreshes, and subscribing](images/user/23-screening-lists.png)

**Screening lists**, under **Alert rules**, shows each list the case's dataset reads, read-only: the
**List**, its **Version**, how many **Entries**, its **Last update**, its **State** and its **Schedule**
("By hand only", or when it was refreshed and when it is next). "Lists are subscribed to and refreshed in
Load data's Sources, not here." (section 6a.2). With none, it says "No screening list is subscribed yet."

When a list changes, the service re-screens every customer in every case that has a screening rule against
**the entries that changed only**: those added and those whose names, date of birth or country changed.
Each new match raises a screening alert in that case's queue, naming the customer and the list entry, with
its score. Like every screening match, it is a suggestion: the link between the customer and the listed
party is inferred until a person confirms it, by closing the alert as a **True match** (§7.3). Customers
are screened as the rule's deployer and within the case's datasets.

### 7.11 A rule that runs on a schedule

<!-- needs a new capture: shows the React rule editor before 0.7.5's pages -->
![A rule written to run every day: its schedule, its runs, and the versions it has had](images/user/25-scheduled-rule.png)

In the rule editor (§7.6), **It runs: On a schedule** asks **When a scheduled rule runs**: **How often**
(**Every day** or **Every week**), **At** (an hour, "Europe/London time") and, for a weekly rule, **On** a
day. At each run the rule looks at what is already stored over the last day or week, as its author sees
it, and raises an alert for each new finding, once.

- **It runs as its author**, never as the system: it judges only what they may see, and only while they
  may still sign in, still hold the right to write or deploy rules, and are still an Author of the case (an
  Editor, for a rule just for them).
- **Schedule and runs**, on the rule's page, says when it runs next ("Next run ‹when›.") and what each run
  did, or "It has not run yet."
- **If it is refused three times in a row**, it stops, and says why.
- **Where people sign in with Entra ID**, a rule's scheduled run acts as its author only while they have
  used the service within the last 24 hours. Otherwise it is recorded as not run, and runs at its next slot
  after they sign in (the administration guide, §6a.7).

A rule saved as a draft does not run, on a schedule or otherwise, until it is deployed (§7.6).

### 7.12 A second person's approval

<!-- needs a new capture: shows the former Lists and Watches tabs -->
![A high-severity alert whose close waits for a second person's approval (taken before the tabs of §7.1: it still shows the former Lists and Watches tabs, and is to be retaken)](images/user/26-second-person.png)

**Closing a high-severity alert** that someone else may see needs a second person who may triage alerts,
and the person who proposed the close can never approve it. Choosing a closing reason, writing why and
**Propose the close** proposes it: the alert stays in the queue as *Closing*. Its page then says "A second
person decides this close", and another member chooses **Approve**, or **Send back** with **Why send it
back**. You see "You proposed this close; another member with the right approves it. You may withdraw it.",
with **Withdraw the close**. An alert only you can see has no second reader, and you close it alone.

**A rule waiting for a second person.** A rule's page says when a version of it is waiting for a second
person's approval, and lists who approved or rejected each version under **Versions**. A tested draft never
waits: the one who deploys it, never its writer, is the second person (§7.6). Only a change to a rule for
the whole deployment, made before these pages, waits for an administrator's approval, which these pages do
not offer.

## 8. Ownership and due diligence

![Ownership: who stands behind an organisation, and its due diligence](images/user/10-ownership-due-diligence.png)

**Ownership**, under **More** in the Glass, traces who stands behind an organisation or account: every beneficial owner
at or above the threshold (25% by default), their cumulative share through each chain, and anyone
holding control whatever their share. A circle of cross-holdings is traced once, and said so. **Due
diligence** gives the verification status, risk band and score with each factor's weight, and the
verifying documents. All of it is worked out as you read, from what you can see, and stored nowhere.
**Show the structure on the canvas** needs Editor.

## 9. Figures and dashboards

![The case's Figures](images/user/07-reports-figures.png)

**Figures** (under **More** in the view switch)
shows the case's own counts over a **Period** of the last 4, 12, 26 or 52 weeks: an **Alerts** panel
(open alerts by source and age, and the newest), alerts raised each week, open alerts by age,
outcomes (open, claimed, each closing reason, and closed with no outcome), customers by KYC status, a
summary of the case's people, objects, locations and events, and held rows (for a data engineer who is
the case's Editor or Author; an Analyst does not see them).
**Download the figures (CSV)** is there for whoever may read the case's feed. Every figure is
**counted for you**: anything you cannot see is in no figure. A period too long to count says to
choose a shorter one; it never shows part of a chart. *Coming:* a **Drawing** panel (drawn, promoted,
awaiting review, withdrawn): the Glass has it, but the Conduit does not count it yet, so it is not shown.

The case's Reports tabs are **Reports** (the case's reports, which you build and read; for whoever may investigate the case), **Figures**, then, as your rights allow, **Trends**, **Published** (§9.1), **Data feeds** and **Dashboards**.

![Dashboards: a board drawn inside the Glass](images/user/08-reports-dashboard.png)

**Reports**, in the view switch (it was named *Dashboards*), is the one door to the deployment's
boards, drawn inside the Glass and showing only those you may open. Where the deployment has its
reporting, **Build a report (opens in new tab)**, beside the switch, opens the boards' own editor at
`bi.`, for whoever may manage dashboards. There a builder sees the figures behind every board, for
every case and clearance: a board's rows are kept to its own cases only when it is shown in the Glass,
so this right is given only to people cleared for all of them. The same boards are at `bi.` in front of the deployment's address,
signed in the same way. The first is **Alert monitoring**: alerts raised each week and by rule,
closed by outcome, time to close, hotlist matches, and the team view.

**For a Reports Viewer.** Home lists the alerts on the cases you can read, each with **Open in its
case** and **Open the dashboard**; you never work an alert. **Open in its case** opens the case's
Figures with the panel the alert concerns outlined; **Open the dashboard** opens Alert monitoring,
filtered to the alert's rule and period. Both say "From alert: ‹title›", with **← Back to your
alerts** to return Home.

### 9.1 Published

**Published** lists the case's dossiers and reports that have been published, newest first:
"Dossiers and reports. A published version is frozen: what it holds does not change. Reports viewers
read these. Publish a closed dossier from its page." A dossier's row gives its hypothesis, its version
and marking, its conclusion with its confidence, and who published it and when. A report's row says
"Report · Version n", and who published it and when. Open either to read it as it was published,
read-only; a report's figures are counted from what you may see, and it says when some are withheld.
You need only the right to read reports to read them.

A dossier is published from its own page once it is closed, and a report from its own page when you
edit it (**Publish this version**). An editor of the case with the right to record assessments can
**Withdraw** a publication, saying why: it leaves Published, and the version and its publication stay
in the case record and its history. A dossier that cites anything you may not see is not listed for
you at all.

### 9.2 Alert trends

In **Trends**, **What to count** offers **Events** or **Alerts**. An alert trend counts the alerts
raised each week or month that you may see. Split it by **rule** (each typology rule by its name,
hotlists together, monitors together), **typology**, **severity** or **outcome**, and narrow it with
up to five filters on the same fields. Alerts are counted, never summed. An alert on something you
cannot see is in no bar and no total. Save an alert trend and cite it in a dossier as any trend; it
is bounded in the same way (104 periods and 12 series), and past that you are asked to narrow it.

### 9.3 The monitoring dashboard

The figures dashboards read now include monitoring figures for every kind of alert: alerts raised
per week by rule, alerts closed per week by outcome, how long alerts took to close, and hotlist
matches per week. They are counted as the dashboard's own account may see them, case by case. A
hotlist kept "only me" is counted for its owner alone, so it never appears on a shared board. An
administrator sets the board up (administration guide §12).

## 10. Judgements

The Inspector's **Judgements** records what you conclude: a statement, how likely it is on the
probability yardstick, and the evidence for and against. A judgement cannot be saved without at least
one supporting reference. Gaps (open, tasked, answered, closed) and assumptions (with what follows if
one is false) are recorded the same way. A judgement is hidden from anyone who cannot read all of its
supporting evidence, and flagged for review when something it cites is corrected or split.

## 11. Export

![Export: the subgraph on the canvas](images/user/19-export.png)

**Export** (on the Graph view) saves what is on the canvas:

| Artefact | File |
| --- | --- |
| **Subgraph** | JSON |
| **Chart** | PNG |
| **Report** | A self-contained HTML page |

Each export is marked — the handling level and the time — and says how many items it left out for
handling. Items that cannot leave are named, with the reason. An item marked *consult originator*
needs a justification and the originator's reference before **Export** is enabled. Every export is
recorded.

## 12. Keys

| Where | Key | Does |
| --- | --- | --- |
| Home | `G`, `I`, `R`, `A` | Open the Glass, the Ingest Studio, Rules and Monitoring or Admin, as your roles allow |
| Anywhere | `/` | Search |
| The top bar's search box | Enter | The search results page for the words typed; with a suggestion moved to by the arrows, that suggestion |
| Anywhere in the Glass | `?` | Opens or closes the welcome panel, with keys worth knowing and the user guide, over any view (as the rail's **Help** does) |
| Canvas | Tab, Shift+Tab | Move into and out of the canvas |
| Canvas | Arrows | Step to the next or previous neighbour; a screen reader hears its name, type and links |
| Canvas | Ctrl/Cmd+Arrows | Step within the selection; with Shift, through every node |
| Canvas | Space | Add or remove the focused node from the selection |
| Canvas | Enter | Expand the focused node, or read a document |
| Canvas | `\`, the menu key, Shift+F10 | The focused node's or the selected link's menu |
| Canvas | `L`, Shift+`L` | The next or previous link of the focused node |
| Canvas | `G` | Fold or unfold the focused node's group |
| Canvas | `F` | Fit the graph to the view |
| Canvas | Shift+Arrows | Move the selection; with Alt, further |
| Canvas | Delete | Hide the selected link, or remove the selection from view |
| Matrix | Arrows, Home, End | Move between cells; with Ctrl, Home and End go to the first and last cell |
| Matrix | Page Down, Page Up | The next or previous page of rows |
| Matrix | Enter | Select the row's node or link |
| Matrix | Space | Add the row's node to the selection, or take it out |
| Anywhere | Esc | Clear the selection; close a menu, drawer or reader |
| Forms | Ctrl/Cmd+Enter | Confirm a reason, save a change or a note, ask a question |
| Side panels | Alt+Up, Alt+Down | Move a panel up or down the column |

Every action in the Glass can be reached from the keyboard. Panning, zooming and the lasso are by
pointer only, by design: the arrows, Space and `F` do the same work from the keyboard.
