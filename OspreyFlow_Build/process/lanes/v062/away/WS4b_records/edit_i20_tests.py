"""WS4b: WS4a's I20 tests planted GG2a's Sigma 4.0.6 in apps/pages against the workspace's real Sigma, a difference while
the workspace was on 3.0.3 and none now. The window's tests need a real difference, so the plant becomes apps/pages left
on Sigma 3.0.3 (the reverse of GG2a's window); GG2a's own pin gets a case of its own, green with the window empty."""
p = "/home/ospreyflow_build/away-ws4b/OspreyFlow_Build/tests/glass_trees/test_same_drawing_versions.py"
s = open(p).read()


def rep(a, b, count=1):
    global s
    assert s.count(a) == count, (a[:70], s.count(a))
    s = s.replace(a, b)


rep("""pin nested under `apps/pages/node_modules/` (as GG2a's Sigma 4.0.6 is on `away/GG2a`), a plugin's private copy under""",
    """pin nested under `apps/pages/node_modules/` (as GG2a's Sigma 4.0.6 is on `away/GG2a`; since WS4b ported the workspace to
4.0.6, the planted difference is `apps/pages` left on Sigma 3.0.3, `OTHER_SIGMA`), a plugin's private copy under""")
rep("""  on `maplibre-gl` 6.5 while the workspace resolves 6.19) and `test_gg2a_s_sigma_4_pin_fails_with_an_empty_window`;""",
    """  on `maplibre-gl` 6.5 while the workspace resolves 6.19) and `test_a_pages_sigma_pin_fails_with_an_empty_window`;""")
rep('''def gg2a_lock() -> dict:
    """The lockfile as `away/GG2a` has it (read there at `759a45233`): Sigma 4.0.6 and graphology 0.26.0 pinned in
    `apps/pages`, Sigma nested under it, graphology the root's own copy."""
    planted = pages_pins(REAL_LOCK, "sigma", "4.0.6", {"dependencies": {"events": "^3.3.0", "graphology-utils": "^2.5.2"}})
    planted["packages"]["apps/pages"]["devDependencies"]["graphology"] = "0.26.0"
    return planted
''', '''#: The Sigma `apps/pages` is planted at, unlike the workspace's: Sigma 3.0.3, the version the workspace left (WS4b). Until WS4b
#: these tests planted GG2a's 4.0.6, which the workspace now resolves itself (`test_gg2a_s_sigma_4_pin_passes_beside_the_ported_workspace`).
OTHER_SIGMA = "3.0.3"


def gg2a_lock() -> dict:
    """The lockfile as `away/GG2a` has it (read there at `759a45233`): Sigma 4.0.6 and graphology 0.26.0 pinned in
    `apps/pages`, Sigma nested under it, graphology the root's own copy."""
    planted = pages_pins(REAL_LOCK, "sigma", "4.0.6", {"dependencies": {"events": "^3.3.0", "graphology-utils": "^2.5.2"}})
    planted["packages"]["apps/pages"]["devDependencies"]["graphology"] = "0.26.0"
    return planted


def other_sigma_lock() -> dict:
    """`apps/pages` pinning `OTHER_SIGMA` as GG2a pinned its Sigma: nested under it, graphology the root's own copy."""
    planted = pages_pins(REAL_LOCK, "sigma", OTHER_SIGMA, {"dependencies": {"events": "^3.3.0", "graphology-utils": "^2.5.2"}})
    planted["packages"]["apps/pages"]["devDependencies"]["graphology"] = "0.26.0"
    assert real_version("sigma") != OTHER_SIGMA, "the plant must differ from the workspace's own Sigma"
    return planted
''')
rep('''def test_gg2a_s_sigma_4_pin_fails_with_an_empty_window(tmp_path: Path) -> None:
    code, output = run_check(scratch(tmp_path, gg2a_lock()))
    assert code == 1, output
    assert f"sigma: apps/workspace resolves {real_version('sigma')} and apps/pages resolves 4.0.6" in output
    # graphology is the root's copy for both, so it is not named.
    assert "graphology" not in output
''', '''def test_a_pages_sigma_pin_fails_with_an_empty_window(tmp_path: Path) -> None:
    code, output = run_check(scratch(tmp_path, other_sigma_lock()))
    assert code == 1, output
    assert f"sigma: apps/workspace resolves {real_version('sigma')} and apps/pages resolves {OTHER_SIGMA}" in output
    # graphology is the root's copy for both, so it is not named.
    assert "graphology" not in output


def test_gg2a_s_sigma_4_pin_passes_beside_the_ported_workspace(tmp_path: Path) -> None:
    """WS4b: with the workspace on Sigma 4.0.6, GG2a's own pin is no difference, so its window closes in the port's merge."""
    assert real_version("sigma") == "4.0.6"
    code, output = run_check(scratch(tmp_path, gg2a_lock()))
    assert code == 0, output
''')
rep('''entry("sigma", real_version("sigma"), "4.0.6")''', '''entry("sigma", real_version("sigma"), OTHER_SIGMA)''', 4)
rep('''entry("sigma", real_version("sigma"), "4.0.6", opened=None)''', '''entry("sigma", real_version("sigma"), OTHER_SIGMA, opened=None)''')
rep('''entry("sigma", real_version("sigma"), "4.0.6", opened=day)''', '''entry("sigma", real_version("sigma"), OTHER_SIGMA, opened=day)''')
rep('''    """The window names the difference it excuses: Sigma 4.0.7 in `pages` is not the 4.0.6 written down."""
    window = "windows:\\n" + entry("sigma", real_version("sigma"), "4.0.7")''',
    '''    """The window names the difference it excuses: Sigma 3.0.4 written down is not the `OTHER_SIGMA` in `pages`."""
    window = "windows:\\n" + entry("sigma", real_version("sigma"), "3.0.4")''')
rep("scratch(tmp_path, gg2a_lock(), window)", "scratch(tmp_path, other_sigma_lock(), window)", 5)
rep('''    """`pages` on Sigma 4 with a Sigma plugin hoisted to the root, so its peer `sigma` resolves to the root's Sigma 3:
    a window entry for the difference between the front ends does not excuse two renderers inside one."""
    planted = gg2a_lock()''', '''    """`pages` on another Sigma with a Sigma plugin hoisted to the root, so its peer `sigma` resolves to the root's Sigma:
    a window entry for the difference between the front ends does not excuse two renderers inside one."""
    planted = other_sigma_lock()''')
open(p, "w").write(s)
print("ok", s.count("gg2a_lock()"), s.count("OTHER_SIGMA"))
