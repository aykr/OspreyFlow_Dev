// The rights grouped by the places they work in (ADR-145 decision 7), kept once for both front ends (ADR-152 decision 6; slice AD3f1
// moved it, byte for byte, out of the React `admin/sections/Roles.tsx`, which imports it back): the GOV.UK tree's role form draws its
// fieldsets from it as the React form does.

/** The rights grouped as the places they work in (decision 7); a right named in no group is still
 * offered, under *Other*, so no right is ever left out of the form. */
export const RIGHT_GROUPS: { label: string; rights: string[] }[] = [
  { label: "Cases", rights: ["create_case", "work_cases", "read_cases", "remove_case", "export", "export_override"] },
  {
    label: "Investigation (the Glass)",
    rights: ["investigate", "edit_graph", "confirm_inferred", "extract_files", "resolve_entities", "record_assessment",
             "ask_model", "run_analysis", "propose_link_type", "manage_strength_influencers", "draw_on_boards",
             "promote_to_dataset", "propose_types", "submit_data", "verify_submitted"],  // prettier-ignore
  },
  {
    label: "Alerts and rules",
    rights: ["read_alert_queue", "triage_alerts", "author_rules", "deploy_rules", "read_rule_audit", "trace_ownership",
             "keep_watches", "load_screening_lists"],  // prettier-ignore
  },
  {
    label: "Ingest Studio",
    rights: ["edit_pipelines", "verify_pipelines", "publish_pipelines", "run_pipelines", "schedule_pipelines",
             "add_ingest_files", "revert_loads", "edit_target_model", "review_promotions", "accept_types", "merge_datasets",
             "merge_submitted",
             // ADR-112 Amendment 13 (R128): held rows are a dataset's, so Load data's.
             "read_held_rows", "decide_held_rows"],  // prettier-ignore
  },
  { label: "Reporting", rights: ["read_reports", "read_report_feed", "read_data_feeds"] },
  // ADR-112 Amendment 11 (the 6 December prototype): the Maps group.
  { label: "Maps", rights: ["add_site_plans"] },
  {
    label: "Administration",
    rights: ["administer_system", "manage_people", "manage_organisation", "manage_dashboards", "operate_schedules", "manage_ontology",
             "manage_geospatial", "read_audit", "read_export_ledger", "manage_models"],  // prettier-ignore
  },
];

/** Every right offered, by group, with any the groups do not name under *Other*. */
export function groupsFor(all: string[]): { label: string; rights: string[] }[] {
  const named = new Set(RIGHT_GROUPS.flatMap((g) => g.rights));
  const groups = RIGHT_GROUPS.map((g) => ({ label: g.label, rights: g.rights.filter((r) => all.includes(r)) }));
  const other = all.filter((r) => !named.has(r));
  return [...groups, ...(other.length ? [{ label: "Other", rights: other }] : [])].filter((g) => g.rights.length);
}
