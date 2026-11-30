# Slice BUNDLE1 · PL13 · The bundle's docs layer builds on the local workspace image: no `--pull` on that one build (the owner, 30 November 2026)

**Why.** exit-tests run #3 (30 November 2026), `bundle-install-exit-test`: `tools/osprey_bundle.py`'s `_docker_build_docs_layer`
writes `FROM ghcr.io/ospreyflow/workspace:<sha>` (the image this machine has just built) and runs `docker build --pull`. `--pull`
sends Docker to the registry for that base, which is not published there: "failed to fetch anonymous token … ghcr.io … 403
Forbidden". So nobody can build a bundle with images (`python -m tools.osprey_bundle --profile local-lite --images`) until the
image is public, and a client may want an offline bundle. **It holds 0.7.0** (the owner). The `--pull` arrived with `731efd41`
("every image build pulls fresh bases"), right for registry bases and wrong for this one, whose base is our own local image built
moments earlier with `--pull` already.

## The change, and nothing else

1. **The acceptance first, red:** `OspreyFlow_Build/tests/test_bundle_docs_layer_builds_on_the_local_image.py`. With `subprocess.run`
   replaced by a recorder (no Docker), `_docker_build_docs_layer(base, docs_dir, tag)` runs one `docker build` whose arguments do
   **not** contain `--pull`, whose Dockerfile's `FROM` is exactly `base`, and whose context is `docs_dir` alone. Show it red against
   today's code (it holds `--pull`), then green.
2. **`OspreyFlow_Build/tools/osprey_bundle.py`:** drop `--pull` from that one build, with a comment saying why (the base is the local
   image just built; a registry pull of it is refused while it is unpublished, and would fetch a different build if it were).
   Every other build keeps `--pull`: `tests/test_images_built_fresh.py` must stay green.

Run the formatter first, then the checks. **Stop only for** something that stops 0.7.0 installing or starting.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
