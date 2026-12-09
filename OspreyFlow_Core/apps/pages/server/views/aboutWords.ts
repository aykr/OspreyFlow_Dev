import { PRODUCT_NAME } from "../frame.js";
/** The About page's words (REQ-062). The product is named here and in the licence notices, never in the header or a page title. */
/** The software the service runs on, named on the About page alone (REQ-062; R102 keeps it there). */
const PRODUCT = PRODUCT_NAME;

export const ABOUT_WORDS = {
  heading: "About this service",
  /** FE7 (R99): what the service is for, first under the heading; its aim in bold (the final prototype's "What OspreyFlow is for"). */
  purpose: `${PRODUCT} lets analysts`,
  purposeBold: "stitch intelligence together to support an investigation",
  purposeRest:
    ". It brings records from many sources into one dataset, shows how people, places, phones, vehicles and events connect, and lets analysts test hypotheses in dossiers that answer the case's questions. Every fact keeps where it came from, and what an analyst adds is checked by a second person before it joins the data.",
  /** FE7 (R91): the three explainers. */
  explainersIntro: "How access, cases and data work, for each role:",
  explainers: "How this works",
  explainersHref: "/how-this-works",
  service: (name: string): string => `${name} is run on ${PRODUCT}.`,
  builtWith: "OspreyFlow is open-source software for analysing networks of people, places, things and events in data you load.",
  licence: "OspreyFlow is published under the Apache License 2.0.",
  licenceText: "Read the licence",
  licenceHref: "https://www.apache.org/licenses/LICENSE-2.0",
} as const;
