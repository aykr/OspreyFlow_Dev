export const ALLOWED_DRAWING: string[];
export const DRAWING_MODULES: Record<string, string[]>;
/** The package an import path names: its first segment, or its first two when scoped (slice GG5f). */
export function packageOf(path: string): string;
/** Whether a bundle whose allowance is `allowed` may import `path`, by its package's whole name (slice GG5f). */
export function drawingAllowed(path: string, allowed: readonly string[]): boolean;
/** The allowed package whose own declared dependency `path` is, when `importer` lies inside it; otherwise `undefined` (slice GG5f). */
export function bundledBy(importer: string, path: string, allowed: readonly string[]): string | undefined;
export const DRAWING_WORKERS: Record<string, { package: string; file: string; stem: string }>;

export interface FontEntry {
  family: string;
  role: string;
  source: string;
  weights: number[];
  licence: string;
  only_when?: string;
  only_on?: string;
}

export function defaultFaces(list: { fonts: FontEntry[] }): FontEntry[];
export function withoutGovukBrand(css: string): string;
export function buildAssets(options: {
  outDir: string;
  modulesDir?: string;
  extraStylesheets?: string[];
}): Promise<{ manifest: Record<string, string>; outDir: string }>;
export function buildDrawingModule(options: {
  name: string;
  outDir: string;
  modulesDir?: string;
  minify?: boolean;
}): Promise<{ manifest: Record<string, string>; outDir: string }>;
export function identityPattern(list: { fonts: (FontEntry & { self_hosted_under?: string })[] }): RegExp;
