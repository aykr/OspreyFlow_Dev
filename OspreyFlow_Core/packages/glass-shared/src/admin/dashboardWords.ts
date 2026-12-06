// Admin › Dashboard identities' words, kept once for both front ends (ADR-152 decision 6; slice AD3g moved them, byte for byte but for
// one name, out of the React `admin/sections/Dashboards.tsx`, which imports them back): how fresh a dashboard's figures are, and what is
// said when one is registered on Entra ID, where its own app registration holds its secret.
import type { DashboardIdentity } from "../../../schemas/generated";

const utc = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

/** ADR-148 Amendment 10: on Entra ID the dashboard's own app registration holds its secret, and needs
 * this API's application permission before its token is a dashboard's. */
export const ENTRA_DASHBOARD_ROLE = "Dashboard.Read";
export const entraRegistered = (applicationId: string) =>
  `${applicationId} is registered. Its secret stays with its app registration in Entra ID. Ask your Entra ` +
  `administrator to grant that registration this API's ${ENTRA_DASHBOARD_ROLE} application permission (with ` +
  "admin consent), then give the report sync its application id and secret.";

/** How fresh a dashboard's figures are, from the reporting mart (ADR-111 Amendment 2): a standing
 * failure first, in the sync service's own words; then the last good pull; else never pulled. */
export function feedFreshness(d: DashboardIdentity): { text: string; failing: boolean } {
  const cases = d.cases_pulled ?? 0;
  if (d.last_failure && d.failed_at) {
    const last = d.last_pulled ? `; last good pull ${utc(d.last_pulled)}` : "; never pulled";
    return { text: `Failing since ${utc(d.failed_at)}: ${d.last_failure}${last}`, failing: true };
  }
  if (d.last_pulled) {
    return { text: `Pulled ${utc(d.last_pulled)} · ${cases} ${cases === 1 ? "case" : "cases"}`, failing: false };
  }
  // The cases chosen for it, where the reader may know them (FE10): chosen and not yet pulled, or none chosen; another unit's
  // dashboard (`cases_read` null) says nothing of its cases.
  const read = d.cases_read ?? null;
  return { text: read !== null && read.length === 0 ? "Never pulled: no case is chosen for it yet" : "Never pulled yet", failing: false };
}
