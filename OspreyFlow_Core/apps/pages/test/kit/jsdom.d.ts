/** The little of jsdom the kit uses (its own types are not installed): a document parsed from served HTML, with no scripts run. */
declare module "jsdom" {
  export class JSDOM {
    constructor(html: string, options?: { runScripts?: "outside-only" | "dangerously"; pretendToBeVisual?: boolean });
    readonly window: Window & typeof globalThis & { eval(code: string): unknown; close(): void };
  }
}
