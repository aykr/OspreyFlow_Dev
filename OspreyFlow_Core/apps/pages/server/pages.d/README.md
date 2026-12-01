# A batch's own pages (0.7.5, slice L1)

Each later batch adds its pages here, in a module of its own named for the batch (for example `studio.ts`),
exporting `pages: readonly PageModule[]`. The service gathers every module here after the base list
(`../pageList.ts`, which no batch edits), in name order (`../allPages.ts`). Two batches never edit the same file.
