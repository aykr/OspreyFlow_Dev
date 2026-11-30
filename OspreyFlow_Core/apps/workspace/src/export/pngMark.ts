// The PNG text-chunk writer and reader moved to the shared package (slice AE3), so the GOV.UK live graph page marks its chart with the
// same bytes; the workspace imports them back from there, behaviour unchanged (`pngMark.test.ts` here still runs over this file).
export { embedPngTextChunks, readPngTextChunks } from "@ospreyflow/glass-shared";
