/**
 * The Welcome page's words (0.7.5 group 4, task FC16; the owner's ruling R100: "a Welcome page for a first sign-in, by role, reopened
 * from Help"; the final prototype's `welcome`). The service is named by the setting (`SERVICE`, R102), never by a product name.
 *
 * Each role's three starting points are the prototype's, each a link to the page where it begins. A starting point that lives inside a
 * case (the live graph, a dossier) begins at Your cases, where the case is chosen; Review submitted data begins at Load data's
 * Promotions; the provenance report at Load data, until it is built (FC15).
 */
import { SERVICE } from "../serviceName.js";

export interface WelcomeStep {
  title: string;
  says: string;
  link: string;
  href: string;
}

export interface WelcomeRole {
  /** The role's name as the person is told it. */
  name: string;
  steps: readonly [WelcomeStep, WelcomeStep, WelcomeStep];
}

const step = (title: string, says: string, link: string, href: string): WelcomeStep => ({ title, says, link, href });

/** The built-in roles the prototype welcomes, in the order a person holding several is shown them. */
export const WELCOME_ROLES: Readonly<Record<string, WelcomeRole>> = {
  analyst: {
    name: "Analyst",
    steps: [
      step("Open a case or start one", "Your cases are every case on your unit's datasets. A case reads one dataset and has its own purpose and questions.", "Your cases", "/cases"),
      step("Find how things connect", "On the graph, Expand items, ask how two or more are connected, and see where each fact came from.", "The live graph", "/cases"),
      step("Test a hypothesis", "Gather the evidence for and against in a dossier, cite charts from a report, and record your conclusion.", "Dossiers", "/cases"),
    ],
  },
  data_engineer: {
    name: "Data Engineer",
    steps: [
      step("Load data into a dataset", "Connect a source, map it to the domain model, and test the pipeline before it loads.", "Sources and pipelines", "/studio"),
      step("Review submitted data", "What analysts draw on a case's board is submitted data, verified by another analyst. Merge it into the dataset after a dry run, or reject it with a reason.", "Review submitted data", "/studio/review-submitted"),
      step("See where the data came from", "The provenance report shows each dataset's sources, changes and runs.", "Provenance report", "/studio"),
    ],
  },
  reports_viewer: {
    name: "Reports Viewer",
    steps: [
      step("Read published reports", "Charts and tables built by analysts, frozen when published.", "Reports", "/reports"),
      step("Read published dossiers", "Hypotheses with the evidence and the conclusion, as published.", "Published", "/reports/published"),
      step("Know what you can see", "You see what your unit, clearance and handling codes allow. Nothing hints at the rest.", "How access works", "/help#help-roles"),
    ],
  },
  "osprey-admin": {
    name: "Administrator",
    steps: [
      step("Set up the organisation", "Declare the units, then invite people and give each a role and units.", "Admin", "/admin"),
      step("Choose who can do what", "Built-in roles are fixed; make your own roles from their rights.", "Roles and rights", "/admin?section=roles"),
      step("Read how access works", "Units, roles, clearance and handling codes, in one page.", "How access works", "/help#help-roles"),
    ],
  },
};

/** The order roles are shown in, for a person holding more than one. */
export const WELCOME_ORDER = ["analyst", "data_engineer", "reports_viewer", "osprey-admin"] as const;

export const WELCOME_WORDS = {
  /** The page's own title: its name, never the product's (REQ-062); the heading names the service. */
  pageTitle: "Welcome",
  title: `Welcome to ${SERVICE}`,
  purpose: `${SERVICE} helps analysts`,
  purposeBold: "stitch intelligence together to support an investigation",
  hello: (name: string): string => `Hello ${name}.`,
  signedInAs: "You're signed in as",
  /** A person holding no role the page welcomes: told where to begin instead. */
  noRole: "You're signed in, but you don't have a role with a place to start yet. Ask an administrator to give you one.",
  inUnit: (unit: string, clearance: string): string => `in ${unit}, with clearance ${clearance}.`,
  startHeading: "Three things to start with",
  /** The heading over each role's steps, when a person holds more than one. */
  asRole: (role: string): string => `As ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role.toLowerCase()}`,
  home: "Go to your home page",
  reopen: "This page shows the first time you sign in. You can open it again from Help.",
  /** Help's link to this page. */
  helpLink: "Welcome: where to start, for your role",
  readFailed: "Your details could not be read just now. Try again in a few minutes, or go to your home page.",
} as const;
