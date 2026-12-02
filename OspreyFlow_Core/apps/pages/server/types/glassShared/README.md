# A batch's own shared types (0.7.5, slice L3)

A later batch that imports its own shared code by a subpath (`@ospreyflow/glass-shared/<area>/<file>`, its source
`packages/glass-shared/src/<area>/<file>.ts`) declares what the service uses of it here, in `<area>/<file>.d.ts`.
`tsconfig.build.json` maps the subpath to that file. No batch edits `../glassShared.d.ts` or the package's `src/index.ts`.
