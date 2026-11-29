// A batch expansion followed in place (slice GG2f2; ADR-151 decision 4, "The Glass polls every two seconds"; scenario GW): loaded by
// `tree-govuk/batch-expansion.njk` alone while the job is not final. It reads `GET …/batch-expansions/{job}` through the page service's
// `/v1` forwarder (same origin, no credential: the forwarder adds the person's bearer on the server) every two seconds and puts the job's
// words in the page's polite status region, stopping at `done`, `refused`, `failed` or a 404. Nothing reloads the page. Text is set with
// `textContent`; the link to the view is the server's markup, its address set here once the job is done.
interface PageData {
  page: string;
  case: string;
  job: string;
  words: { nothingSaved: string; open: string };
}

export const POLL_MS = 2_000;
const FINAL = new Set(["done", "refused", "failed"]);

function pageData(): PageData | undefined {
  try {
    const data = JSON.parse(document.getElementById("page-data")?.textContent ?? "") as PageData;
    return data.page === "batch-expansion" && typeof data.case === "string" && typeof data.job === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

function start(): void {
  const data = pageData();
  const status = document.getElementById("batch-status");
  if (!data || !status) return;
  const show = (id: string, on: boolean): void => {
    const element = document.getElementById(id);
    if (element) element.hidden = !on;
  };
  const url = `/v1/investigations/${encodeURIComponent(data.case)}/batch-expansions/${encodeURIComponent(data.job)}`;
  const read = async (): Promise<void> => {
    let answer: Response;
    try {
      answer = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
    } catch {
      window.setTimeout(() => void read(), POLL_MS);
      return;
    }
    // Gone, or no longer the reader's to read: stop asking; the page says what it last knew.
    if (answer.status === 404 || answer.status === 401 || answer.status === 403) return;
    const body = answer.ok ? ((await answer.json().catch(() => undefined)) as { state?: unknown; words?: unknown; view?: { id?: unknown } | null; nodes?: unknown; links?: unknown } | undefined) : undefined;
    const state = typeof body?.state === "string" ? body.state : undefined;
    if (state !== undefined && typeof body?.words === "string" && body.words !== "") {
      const words = state === "refused" && !/nothing was saved/i.test(body.words) ? `${body.words} ${data.words.nothingSaved}` : body.words;
      if (status.textContent !== words) status.textContent = words;
      status.setAttribute("data-state", state);
    }
    if (state !== undefined && FINAL.has(state)) {
      show("batch-check", false);
      show("batch-closing", false);
      show("batch-again", state === "failed");
      const viewId = body?.view && typeof body.view.id === "string" ? body.view.id : undefined;
      if (state === "done" && viewId !== undefined) {
        const link = document.querySelector<HTMLAnchorElement>("#batch-open a");
        if (link) link.href = `/cases/views?case=${encodeURIComponent(data.case)}&view=${encodeURIComponent(viewId)}`;
        show("batch-open", true);
      }
      return;
    }
    window.setTimeout(() => void read(), POLL_MS);
  };
  if (status.getAttribute("data-state") === "done" || status.getAttribute("data-state") === "refused") return;
  window.setTimeout(() => void read(), POLL_MS);
}

start();
