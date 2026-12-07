/**
 * The FC lines' pages (0.7.5, group 4's frame lane, B1): FC4's one item's provenance (the conductor's ruling C-2135), and a place's
 * Provenance on the case map, resolved on the server (C-2237b).
 */
import { placeProvenancePage } from "../caseMapProvenance.js";
import { itemProvenancePage } from "../itemProvenance.js";
import type { PageModule } from "../pages.js";

export const pages: readonly PageModule[] = [itemProvenancePage, placeProvenancePage];
