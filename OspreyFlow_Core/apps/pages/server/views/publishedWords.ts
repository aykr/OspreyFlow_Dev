/**
 * The words of Reports › Published, and its strict readers (FC12; the owner's rulings R98, R100 and R124; the final prototype's
 * `published` screen, 6 December 2026). Report packs are gone (R124, ADR-113 Amendment 6): what is published is a closed dossier's
 * version (FS4) or a report's (FS6, R99), listed together (Amendment 7 decision 5). The lists are
 * `GET /v1/investigations/{case}/published/dossiers` (`PublishedDossierList`) and `GET …/published/reports` (`PublishedReportList`); one
 * publication read is `GET …/published/dossiers/{dossier}` (`DossierView`) or `GET …/published/reports/{report}` (`ReportView`), its newest
 * live version, frozen; a withdrawal is `POST …/dossiers/{dossier}/publications/{version}/withdraw` or
 * `POST …/canvas-reports/{report}/publications/{version}/withdraw`, with its reason.
 *
 * Who published is named as the route sends the name, "someone" otherwise, never the id. Nothing here is a call or a right. Plain
 * words, British English, the prototype's where it has them.
 */
import { formatDay } from "@ospreyflow/glass-shared";

import { STATUS_WORDS } from "./dossiersWords.js";

export const PUBLISHED_PATH = "/reports/published";

export const PUBLISHED_WORDS = {
  title: "Published",
  lede: "Dossiers and reports. A published version is frozen: what it holds does not change. Reports viewers read these. Publish a closed dossier from its page.",
  dossierHead: "Dossier",
  conclusionHead: "Conclusion",
  publishedHead: "Published",
  actionHead: "Action",
  detail: (version: number, marking: string): string => `Dossier · Version ${version} · Marking ${marking}`,
  // A report's row: the prototype's "Report · Version n", and its marking as worked out for this reader, the same as their read of it
  // (the owner's R155, Published 1 (a)).
  reportDetail: (version: number, marking: string): string => `Report · Version ${version} · Marking ${marking}`,
  reportConclusion: "Report",
  // R155, Published 2 (a): the way from a published report to its draft, for an editor.
  editDraft: "Edit the draft",
  withdraw: "Withdraw",
  noPublished: "No dossier has been published in this case yet.",
  // REQ-040's next step: a closed dossier is published from its page.
  noPublishedNext: "Open the case's dossiers",
  someone: "someone",
  // one publication, read as published
  frozenLine: (version: number): string => `Dossier · Version ${version} · Published, so frozen`,
  reportFrozenLine: (version: number): string => `Report · Version ${version} · Published, so frozen`,
  marking: (marking: string): string => `Marking: ${marking}`,
  conclusionHeading: "Conclusion",
  noConclusion: "No conclusion was written.",
  evidence: (side: string, n: number): string => `Evidence ${side} (${n})`,
  forWord: "for",
  againstWord: "against",
  itemHead: "Item",
  commentHead: "Comment",
  noEvidence: "None.",
  gapsHeading: "Gaps",
  noGaps: "No gaps were written.",
  toList: "Back to Published",
  // withdrawing
  withdrawTitle: (version: number, hypothesis: string): string => `Withdraw version ${version} of “${hypothesis}” from Published`,
  reasonLabel: "Why is it being withdrawn?",
  reasonHint: "The version and its publication stay in the case record and its history.",
  withdrawButton: "Withdraw from Published",
  cancel: "Cancel",
  reasonMissing: "Say why it is being withdrawn",
  reasonLong: "The reason is at most 2,000 characters",
  withdrawn: "Withdrawn. Reports viewers no longer see it; the case record keeps it.",
  bannerTitle: "Done",
  errorTitle: "There is a problem",
  // refusals
  rightDoing: "read this case's published dossiers and reports",
  withdrawDoing: "withdraw a publication",
  cannotWithdraw: "Only an editor of this case with the right to record assessments can withdraw a publication.",
  ended: "Your session has ended. Sign in again.",
  unreadable: "Published could not be read just now. Nothing is shown. Try again in a few minutes.",
  writeFailed: "The publication could not be withdrawn just now. Nothing has changed. Try again in a few minutes.",
  back: "Back to Home",
} as const;

export const publishedHref = (caseId: string, extra = ""): string => `${PUBLISHED_PATH}?case=${encodeURIComponent(caseId)}${extra}`;
export const publicationHref = (caseId: string, dossierId: string): string => publishedHref(caseId, `&dossier=${encodeURIComponent(dossierId)}`);
export const withdrawHref = (caseId: string, dossierId: string, version: number): string =>
  publishedHref(caseId, `&dossier=${encodeURIComponent(dossierId)}&withdraw=${version}`);
export const reportPublicationHref = (caseId: string, reportId: string): string => publishedHref(caseId, `&report=${encodeURIComponent(reportId)}`);
export const reportWithdrawHref = (caseId: string, reportId: string, version: number): string =>
  publishedHref(caseId, `&report=${encodeURIComponent(reportId)}&withdraw=${version}`);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const day = (v: unknown): v is string => str(v) && !Number.isNaN(new Date(v).getTime());
const plainId = (v: unknown): v is string => str(v) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v);

export interface Publication {
  dossierId: string;
  version: number;
  hypothesis: string;
  /** The status and confidence in words: "Not supported (unlikely)". */
  conclusion: string;
  marking: string;
  by: string;
  day: string;
  /** When it was published, as sent: the order the dossiers and the reports are listed in together, newest first. */
  at: string;
}

/** One live publication of a report, as Reports › Published lists it (`PublishedReport`). */
export interface ReportPublication {
  reportId: string;
  version: number;
  title: string;
  /** Its marking as worked out for this reader (R155, Published 1 (a)). */
  marking: string;
  by: string;
  day: string;
  at: string;
}

/** "Not supported (unlikely)": a closed dossier's status, and its confidence where it has one, as the prototype says them. */
export const conclusionWords = (status: string, confidence: string | null): string =>
  `${STATUS_WORDS[status] ?? status}${confidence === null ? "" : ` (${confidence})`}`;

/** `PublishedDossierList`, strictly, in the order sent (newest first); `undefined` when it is not one. */
export function publicationsOf(body: unknown): Publication[] | undefined {
  if (!isObj(body) || !Array.isArray(body["published"])) return undefined;
  const out: Publication[] = [];
  for (const p of body["published"] as unknown[]) {
    if (!isObj(p) || !plainId(p["dossier_id"]) || !whole(p["version"]) || !str(p["hypothesis"]) || !str(p["status"]) || !str(p["marking"])) return undefined;
    if (!str(p["published_by"]) || !day(p["published_at"])) return undefined;
    if (p["confidence"] !== undefined && p["confidence"] !== null && !str(p["confidence"])) return undefined;
    if (p["published_by_name"] !== undefined && p["published_by_name"] !== null && !str(p["published_by_name"])) return undefined;
    out.push({
      dossierId: p["dossier_id"],
      version: p["version"],
      hypothesis: p["hypothesis"],
      conclusion: conclusionWords(p["status"], str(p["confidence"]) ? p["confidence"] : null),
      marking: p["marking"],
      by: str(p["published_by_name"]) ? p["published_by_name"] : PUBLISHED_WORDS.someone,
      day: formatDay(p["published_at"]),
      at: p["published_at"],
    });
  }
  return out;
}

/** `PublishedReportList`, strictly, in the order sent (newest first); `undefined` when it is not one. */
export function reportPublicationsOf(body: unknown): ReportPublication[] | undefined {
  if (!isObj(body) || !Array.isArray(body["published"])) return undefined;
  const out: ReportPublication[] = [];
  for (const p of body["published"] as unknown[]) {
    if (!isObj(p) || !plainId(p["id"]) || !whole(p["version"]) || !str(p["title"]) || !str(p["marking"]) || !str(p["published_by"]) || !day(p["published_at"]))
      return undefined;
    if (p["published_by_name"] !== undefined && p["published_by_name"] !== null && !str(p["published_by_name"])) return undefined;
    out.push({
      reportId: p["id"],
      version: p["version"],
      title: p["title"],
      marking: p["marking"],
      by: str(p["published_by_name"]) ? p["published_by_name"] : PUBLISHED_WORDS.someone,
      day: formatDay(p["published_at"]),
      at: p["published_at"],
    });
  }
  return out;
}
