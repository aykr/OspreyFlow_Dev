"""`python -m ospreyflow` — the command without the installed entry point (run with `PYTHONPATH` at
`cli/`)."""

from .main import main

raise SystemExit(main())
