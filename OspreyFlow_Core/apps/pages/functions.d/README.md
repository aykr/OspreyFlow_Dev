# A batch's own function ids (0.7.5, slice L2)

Each later batch adds the ids its pages name in a file of its own named for the batch (for example `studio.yaml`),
in the same shape as `../FUNCTIONS.yaml` (two spaces, `- id: <id>`). They are read after `../FUNCTIONS.yaml`, which
no batch edits; an id given twice anywhere is refused (`server/gathered.ts`).
