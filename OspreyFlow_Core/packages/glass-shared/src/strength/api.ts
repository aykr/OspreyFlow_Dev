// The Conduit's connection-strength routes (ADR-139; `services/api/app.py`, "connection strength"):
// the case's legend and override, each working-set link's strength, shared-attribute rarity, and the
// installation-wide influencers' maker–checker. Each refusal is said in the Conduit's own words where
// it gave them, never as a bare status.
import type {
  CaseInfluencers,
  CaseInfluencersInput,
  ConnectionStrengths,
  InfluencerSetHistory,
  InfluencerSetInput,
  InfluencerSetVersion,
  RarityResult,
  StrengthInfluencer,
} from "../../../schemas/generated";

export type RarityScope = "dataset" | "case";

/**
 * `bearerToken` null: the caller is a page of the page service, whose `/v1` forwarder holds the person's token on the server and sends it
 * itself (ADR-152 decision 5; slice GG2e2), so no `Authorization` is sent from the browser; `headers` then carries the page's own
 * anti-forgery token (`X-CSRF-Token`), which the forwarder asks of every write.
 */
async function call<T>(url: string, bearerToken: string | null, init: RequestInit = {}, headers: Record<string, string> = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(bearerToken === null ? {} : { Authorization: `Bearer ${bearerToken}` }),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
  });
  if (!response.ok) {
    let said: string | null = null;
    // The status, and a refusal's words where they are a plain string (the GOV.UK page service's own forwarder answers
    // `{"detail": "<words>"}` for an anti-forgery check or an ended session), kept on the error for a caller that says them
    // itself (the live graph page's sort, GRAPH1 review). The error's message is as before.
    let plainDetail: string | undefined;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      if (typeof body.detail === "string") plainDetail = body.detail;
      const detail = (body.detail ?? body) as Record<string, unknown>;
      said = (detail.message ?? detail.reason ?? null) as string | null;
      if (detail.error === "limit_exceeded") {
        said = "There are too many pairs in this view to work out rarity; narrow the view or save a smaller one first.";
      }
      if (detail.error === "own_change") said = (detail.message as string) ?? "You proposed this; a second person must approve it.";
    } catch {
      // No words in the body: the status says it.
    }
    throw Object.assign(new Error(said ?? `The request was refused (${response.status}).`), { status: response.status, plainDetail });
  }
  return (await response.json()) as T;
}

function caseUrl(apiBaseUrl: string, investigationId: string, path: string): string {
  return `${apiBaseUrl}/v1/investigations/${encodeURIComponent(investigationId)}/${path}`;
}

export function fetchCaseInfluencers(apiBaseUrl: string, bearerToken: string, investigationId: string) {
  return call<CaseInfluencers>(caseUrl(apiBaseUrl, investigationId, "strength-influencers"), bearerToken);
}

export function saveCaseInfluencers(
  apiBaseUrl: string,
  bearerToken: string,
  investigationId: string,
  body: CaseInfluencersInput,
) {
  return call<CaseInfluencers>(caseUrl(apiBaseUrl, investigationId, "strength-influencers"), bearerToken, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function fetchConnectionStrengths(
  apiBaseUrl: string,
  bearerToken: string | null,
  investigationId: string,
  edgeIds: string[] | null = null,
  headers: Record<string, string> = {},
) {
  return call<ConnectionStrengths>(
    caseUrl(apiBaseUrl, investigationId, "connection-strength"),
    bearerToken,
    { method: "POST", body: JSON.stringify({ edge_ids: edgeIds }) },
    headers,
  );
}

export function fetchRarity(
  apiBaseUrl: string,
  bearerToken: string | null,
  investigationId: string,
  scope: RarityScope,
  pairs: [string, string][] = [],
  headers: Record<string, string> = {},
) {
  return call<RarityResult>(caseUrl(apiBaseUrl, investigationId, "rarity"), bearerToken, { method: "POST", body: JSON.stringify({ scope, pairs }) }, headers);
}

export function fetchInfluencerHistory(apiBaseUrl: string, bearerToken: string) {
  return call<InfluencerSetHistory>(`${apiBaseUrl}/v1/strength-influencers`, bearerToken);
}

export function proposeInfluencers(
  apiBaseUrl: string,
  bearerToken: string,
  influencers: StrengthInfluencer[],
  words: string,
  choices: Pick<InfluencerSetInput, "composition" | "rarity_measure"> = {},
) {
  return call<InfluencerSetVersion>(`${apiBaseUrl}/v1/strength-influencers`, bearerToken, {
    method: "POST",
    body: JSON.stringify({ influencers, words, ...choices }),
  });
}

export function approveInfluencers(apiBaseUrl: string, bearerToken: string, version: number) {
  return call<InfluencerSetVersion>(`${apiBaseUrl}/v1/strength-influencers/${version}/approve`, bearerToken, {
    method: "POST",
  });
}

export function sendBackInfluencers(apiBaseUrl: string, bearerToken: string, version: number, words: string) {
  return call<InfluencerSetVersion>(`${apiBaseUrl}/v1/strength-influencers/${version}/send-back`, bearerToken, {
    method: "POST",
    body: JSON.stringify({ words }),
  });
}
