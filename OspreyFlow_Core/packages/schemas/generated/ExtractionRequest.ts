// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type DocumentId = string;
export type Text = string;
export type Model = string;
export type Classification = string;
export type HandlingCode = string;
export type ActionCode = string | null;
export type SanitisationCode = string | null;
export type OrgUnitId = string;
export type ReviewDate = string | null;
export type LegalBasis = string | null;
export type Engine = string | null;
export type Datasets = string[] | null;
export type Role = "extraction" | "ask";

export interface ExtractionRequest {
  document_id: DocumentId;
  text: Text;
  json_schema: JsonSchema;
  model: Model;
  handling?: Handling | null;
  engine?: Engine;
  datasets?: Datasets;
  role?: Role;
  [k: string]: unknown;
}
export interface JsonSchema {
  [k: string]: unknown;
}
export interface Handling {
  classification: Classification;
  handling_code: HandlingCode;
  action_code?: ActionCode;
  sanitisation_code?: SanitisationCode;
  originator: OrgUnitId;
  owning_unit: OrgUnitId;
  review_date?: ReviewDate;
  legal_basis?: LegalBasis;
  [k: string]: unknown;
}
