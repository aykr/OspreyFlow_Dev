# Slice CO3m · CO3 · The model settings' exclusive lock never hangs the sweep or a Models request (the owner, 29 November 2026)

**Cut on the owner's word of 29 November 2026, as a Mac part, ahead of the queue's other builds.** It is a possible product fault in a file that holds engine settings and key paths. So it takes the full route: red first, a full verifier round, and **no finding accepted narrower.**

## The owner's word for this round (29 November 2026, about 16:50 UTC): it binds every step below, and supersedes row 2's "stop and hand back"

**The cause is known and reported:** (a), a fault in the product. When a `flock` wait is cancelled, `services/api/model_admin.py` closes the file on the event loop (about :832-833) while a thread is still blocked in `flock` on it. On macOS the loop can then freeze until the lock is released, and permanently if the holder is on the same loop.

1. **Go ahead and fix the product fault.** No further go-ahead is needed for any step in the table. Do not stop to report the cause again.
2. **The wait for the models-file lock is 30 seconds.** After that, a Models request is refused in words. The sentence does not read as a fault: the settings are being changed by someone else, so try again shortly. The refusal changes nothing.
   - A holder can keep the lock legitimately for up to about 30 seconds during a gateway call (`model_admin.py` about :469, `timeout=30.0`), so this refusal can happen with nothing wrong.
   - Record the 30-second limit in your report, as a proposal for ADR-135.
3. **The background sweep skips a pass when it cannot take the lock in time.** It tries again at the next pass, and it never hangs or piles up. A test proves it.
4. **The report gives the Linux answer plainly:** can a cancelled wait freeze the loop on Linux, yes or no, with the evidence. A deployment runs Linux.
5. **Stop only for four kinds of question:** a key, a secret, who can see or change something, or a decision record. For any other question, build to the brief's proposal, list it in your report, and carry on.
6. **When verified, CO3m merges first and alone,** ahead of any waiting train. AD1c follows it.
7. **The acceptance test is deterministic,** never one that needs hundreds of runs to show the hang. Drive the race on purpose, as your reproduction did with a controlled delay in the thread that waits in `flock`: cancel the wait at a known point while a holder on the same loop keeps the lock. Show it red on main every time, and green after the fix every time. The 20 repeated runs of the four files are extra evidence, not the acceptance.
8. **Write and commit as you go.** Your first commit is the acceptance file, red. The line's checks fail while that file does not exist (`file or directory not found`), and that is what stopped this slice six times.

## What was seen

The merge gate's `make test` went silent at 99% and was ended after 1,200 s. This has happened on six proofs since 26 November. On the train of SE9j, AD1c and CO3l (log `~/.ospreyflow/slice-line/trains/train-0c8367f2.log`, from about line 3850), `faulthandler_timeout = 300` (`OspreyFlow_Build/pytest.ini`, the owner's 29 November diff) wrote the stuck worker's stacks:
- **The main thread:** `services/api/model_admin.py`, `_keep_sweeping`, then `sweep_checks` (`async with self._exclusive:`), then `_Exclusive.__aenter__`. The lines are on AD1c's branch; main's are a few lines earlier, and the code is the same on main.
- **A thread-pool worker** was in `concurrent/futures/thread.py` `run`, that is, in `asyncio.to_thread(fcntl.flock, fd, fcntl.LOCK_EX)`, waiting for a file lock that nothing released.
- The test coroutine is not on the stack, so the dump names no test function.

Four test files start the sweep: `tests/services/api/test_model_engine_checks.py`, `test_model_key_paths.py`, `test_model_key_review.py` and `test_stale_engine_keys_are_named.py`.

**Known so far:**
- `flock` locks belong to an open file description, not to a process. Two `_Exclusive` instances on the same folder, in one process, each with their own `asyncio.Lock` and their own `os.open`, can block each other.
- The server's three proofs did not stall.
- The lock code is on main; it is not AD1c's new code.

## The table (each row red first; the planted fault at the real call site: rule 15)

| # | Do | Done when |
| --- | --- | --- |
| 1 | **Reproduce the hang.** Run the four files repeatedly under xdist, as `make test` runs them (`-n` workers, `--dist loadgroup`, `faulthandler_timeout` as in `pytest.ini`), until it shows red, with faulthandler naming the stack. Keep a lower timeout only for the reproduction. Record the command, the number of runs to the first hang, and the stack. | A recorded hang with its stack, in your report. |
| 2 | **Say which it is, with the evidence:**<br>**(a) a product fault:** two holders of the lock in one process, or a holder that never releases (an error path, a cancel while the thread waits in `flock`, an fd kept), can block the sweep or a Models request in a running Conduit;<br>**(b) a test** leaving the lock held between tests on one worker (an app or a `ModelAdmin` not closed, a sweep task left running, a shared folder). | The cause, named with file:line and the trace, in your report. **Done:** the cause is known and reported. Do not stop again for it; see "The owner's word for this round" above. |
| 3 | **If (a): fix it in the product.** Write the acceptance test `OspreyFlow_Build/tests/services/api/test_model_admin_lock_cannot_hang.py` first, red on main, proving:<br>- a second holder in the same process cannot hang the sweep or a Models request: it waits its turn, or is refused in words, never forever;<br>- the lock is always released on error and on cancel, including a cancel while the thread waits in `flock`.<br>**If (b): fix the tests,** with the acceptance test proving the four files leave no lock held and no sweep running after each test. Still say whether a running Conduit could reach the same state, and if it could, row 3 (a) applies too. | The acceptance file red on main and green on your branch. The four files pass 20 runs in a row under xdist with no hang (give the command and the count). Your frozen checks are green. |
| 4 | **Linux.** Say whether the hang can happen on Linux, which is what a deployment runs (`flock` semantics there, the Conduit's process and worker model). Say why the server's three proofs did not stall, if you can tell. | A paragraph with its evidence, in your report. |

## Out of scope

The engines' key handling, ADR-135, AD1c's clear-orphans work, and any other file's lock. A finding that names a key, a credential or a security rule is stopped and reported to the owner.
