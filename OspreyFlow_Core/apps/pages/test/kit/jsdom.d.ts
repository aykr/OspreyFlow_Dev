/** The little of jsdom the kit uses (its own types are not installed): a document parsed from served HTML, with no scripts run, at the `url` given (its own option, which the live frame's test passes). */
declare module "jsdom" {
  export class JSDOM {
    constructor(html: string, options?: { runScripts?: "outside-only" | "dangerously"; pretendToBeVisual?: boolean; url?: string });
    readonly window: Window & typeof globalThis & { eval(code: string): unknown; close(): void };
  }
}
