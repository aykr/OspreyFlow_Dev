/** The About page's words (REQ-062). The product is named here and in the licence notices, never in the header or a page title. */
export const ABOUT_WORDS = {
  heading: "About this service",
  service: (name: string): string => `${name} is run on OspreyFlow.`,
  builtWith: "OspreyFlow is open-source software for analysing networks of people, places, things and events in data you load.",
  licence: "OspreyFlow is published under the Apache License 2.0.",
  licenceText: "Read the licence",
  licenceHref: "https://www.apache.org/licenses/LICENSE-2.0",
} as const;
