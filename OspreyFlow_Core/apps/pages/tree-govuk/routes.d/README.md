# A batch's own routes (0.7.5, slice L2)

Each later batch lists the GOV.UK paths of its pages in a file of its own named for the batch (for example
`studio.yaml`), in the same shape as `../routes.yaml` (a `routes:` list, two spaces, `- /path`). They are read after
`../routes.yaml`, which no batch edits; a path given twice anywhere is refused (`server/gathered.ts`).
