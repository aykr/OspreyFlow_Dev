// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
/**
 * LiteLLM's name for the provider: openai, anthropic, gemini, azure, bedrock…
 */
export type Name = string;
/**
 * ADR-135: the name analysts see for this engine. Default: OpenAI, Anthropic or Gemini for those three, else the provider's name capitalised.
 */
export type Label = string | null;
/**
 * The provider's address, where it is not LiteLLM's default (an Azure deployment, a proxy)
 */
export type ApiBase = string | null;
/**
 * ADR-136: true when the deployment's organisation holds a data-processing agreement with the provider covering this key. A dataset whose egress is `contracted` is sent only to a provider marked so. Default: false.
 */
export type PrivacyContract = boolean;
/**
 * ADR-136: the agreement's reference, in words (for example DPA 2026/07); never a secret. Shown beside the mark.
 */
export type ContractReference = string | null;
/**
 * ADR-135 Amendments 4, 7 and 14: provider (a hosted provider LiteLLM knows by name), gateway (your organisation's own OpenAI-compatible AI gateway, at api_base; on every profile) or, at profile: cloud-platform only, bedrock (Amazon Bedrock in London). Default: provider.
 */
export type Kind = "provider" | "gateway" | "bedrock";
/**
 * ADR-135 Amendments 4 and 7: key (entered in Admin › Models, kept by the model gateway alone), or at profile: cloud-platform only, iam_role (the gateway's own IAM role: no key is stored). Default: iam_role for bedrock, else key.
 */
export type Auth = ("key" | "iam_role") | null;
/**
 * Bedrock's region (profile: cloud-platform): eu-west-2 (London) only, and the default for bedrock.
 */
export type Region = string | null;
export type KeyState = "set" | "none" | "lost" | "iam_role";
export type KeySetAt = string | null;
export type KeySetBy = string | null;
export type DefaultFor = string[];
export type RequestsPerMinute = number | null;
export type TokensPerMinute = number | null;
export type BudgetTokens = number | null;
export type BudgetPeriod = ("day" | "month") | null;
export type NotMade = string | null;
export type Engines = AdminEngine[];
export type LocalOnly = boolean;
export type SendableHandlingCodes = string[];
export type Source = "osprey.yaml" | "models file";
export type EngineKinds = ("provider" | "gateway" | "bedrock")[];
export type ExtractionEngine = "deep_read" | "laurium";
export type Id = string;
export type Label1 = string;
export type Kind1 = "provider" | "gateway" | "bedrock";
export type Address = string | null;
export type AddressAsked = boolean;
export type Key = boolean;
export type Example = string | null;
export type Jobs = string[];
export type Prefix = string;
export type Note = string;
export type Providers = CatalogueEntry[];
export type Id1 = string;
export type Engine = string;
export type Label2 = string;
export type By = string;
export type At = string;
export type ExpiresAt = string;
export type Checks = HeldCheck[];
export type Installed = string[];
export type Chosen = string | null;
export type RunsOn = string;
export type Default = string;
export type Name1 = string;
export type DownloadBytes = number;
export type Digest = string;
export type Name2 = string;
export type Country = string | null;
export type Licence = string;
export type ContextTokens = number | null;
export type NeedsGpuGb = number | null;
export type Jobs1 = string[];
export type UsedFor = string[];
export type MayAnswerAsk = boolean;
export type AskRunsOn = boolean;
export type AskDefault = boolean;
export type OnThisService = LocalModelEntry[];
export type KeysToEnterAgain = string[];

/**
 * `GET /v1/admin/models`.
 */
export interface ModelsAdminView {
  engines: Engines;
  defaults: Defaults;
  local_models: LocalModels;
  local_only: LocalOnly;
  sendable_handling_codes: SendableHandlingCodes;
  source: Source;
  engine_kinds?: EngineKinds;
  extraction_engine?: ExtractionEngine;
  providers?: Providers;
  checks?: Checks;
  ask?: AskLocalView | null;
  on_this_service?: OnThisService;
  effective_defaults?: EffectiveDefaults;
  keys_to_enter_again?: KeysToEnterAgain;
  [k: string]: unknown;
}
/**
 * One hosted engine as *Admin › Models* shows it: its settings, its limits, and its key's state
 * and record — never the key.
 */
export interface AdminEngine {
  provider: ModelProviderConfig;
  key_state: KeyState;
  key_set_at?: KeySetAt;
  key_set_by?: KeySetBy;
  default_for?: DefaultFor;
  limits?: EngineLimits;
  not_made?: NotMade;
  [k: string]: unknown;
}
/**
 * A client's own model provider (ADR-114 decision 11, Amendment 6 point 4; ADR-135), reached
 * through the deployment's LiteLLM gateway, for material whose handling code is in
 * `models.sendable_handling_codes` only; anything else runs on the local model. Its key is never
 * here: it is `OSPREY_MODEL_KEY_<NAME>` at install (`OSPREY_MODEL_PROVIDER_KEY` for the single
 * `models.provider`), kept in the deployment's `deployment.env` and read by the gateway alone.
 */
export interface ModelProviderConfig {
  name: Name;
  label?: Label;
  roles: Roles;
  api_base?: ApiBase;
  privacy_contract?: PrivacyContract;
  contract_reference?: ContractReference;
  kind?: Kind;
  auth?: Auth;
  region?: Region;
}
/**
 * The roles it takes, each with the provider's model for it
 */
export interface Roles {
  [k: string]: string;
}
/**
 * An engine's limits (ADR-135 Amendment 3), applied by the model gateway to every call the
 * Conduit sends that engine. Each is optional; none set is no limit. A budget is in tokens (prompt
 * and completion together) per day or per calendar month, UTC; the call that crosses it is
 * answered and the next one refused.
 */
export interface EngineLimits {
  requests_per_minute?: RequestsPerMinute;
  tokens_per_minute?: TokensPerMinute;
  budget_tokens?: BudgetTokens;
  budget_period?: BudgetPeriod;
}
export interface Defaults {
  [k: string]: string;
}
export interface LocalModels {
  [k: string]: string | null;
}
/**
 * One provider of *Admin › Models*' list (ADR-135 Amendment 14 point 1), as the form shows it:
 * its own address or that it asks one, whether it signs in by a key, its jobs alone, a current
 * model as the example beside the typed name, and LiteLLM's prefix, which the form takes off a
 * name typed with it. The hosts a check calls stay in the Conduit.
 */
export interface CatalogueEntry {
  id: Id;
  label: Label1;
  kind: Kind1;
  address: Address;
  address_asked: AddressAsked;
  key: Key;
  example: Example;
  jobs: Jobs;
  prefix: Prefix;
  note?: Note;
  [k: string]: unknown;
}
/**
 * A passed check waiting for **Add** (ADR-135 Amendment 14 point 2), shown in Admin as being
 * checked so it can be cancelled; never an engine, never offered to analysts.
 */
export interface HeldCheck {
  id: Id1;
  engine: Engine;
  label: Label2;
  by: By;
  at: At;
  expires_at: ExpiresAt;
  [k: string]: unknown;
}
/**
 * ADR-135 Amendment 17 decision 3: which installed local model Ask runs on, and why.
 */
export interface AskLocalView {
  installed: Installed;
  chosen: Chosen;
  runs_on: RunsOn;
  default: Default;
  [k: string]: unknown;
}
/**
 * ADR-135 Amendment 18 decision 4: one model this deployment runs on its own server, its facts
 * read from the model catalogue and ADR-154's parties, never a sample.
 */
export interface LocalModelEntry {
  name: Name1;
  download_bytes: DownloadBytes;
  digest: Digest;
  publisher: Party;
  origin: Party;
  licence: Licence;
  context_tokens?: ContextTokens;
  needs_gpu_gb?: NeedsGpuGb;
  jobs: Jobs1;
  used_for: UsedFor;
  may_answer_ask: MayAnswerAsk;
  ask_runs_on: AskRunsOn;
  ask_default: AskDefault;
  [k: string]: unknown;
}
/**
 * A model's publisher or origin (ADR-154 decision 3): who, and the country they are seated
 * in, an ISO 3166-1 alpha-2 code; null until it is read (the register says what to read).
 */
export interface Party {
  name: Name2;
  country: Country;
}
export interface EffectiveDefaults {
  [k: string]: string;
}
