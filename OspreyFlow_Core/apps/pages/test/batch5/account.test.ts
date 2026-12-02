/**
 * Your account (0.7.5 batch 5, slices B1 and B2): the page on the design-system pack, and the workbook's rows for "Account and sign-in":
 *  - REQ-002: no button of its own (the sign-out is the frame's); REQ-072: the every-page rules (`checkPage`);
 *  - REQ-043: "'Ask your administrator' gives a way to ask": the page says what an administrator changes on an account and how to ask:
 *    the deployment's own help with accounts (`welcome.account_help`) as a link when it names one, otherwise whom to ask.
 * Reached from where a person looks for it: the frame's "Your account", with scripts off.
 *
 * Which test fails if it is broken (rule 12):
 *  - the template left in the tree's legacy folder, or a govuk- class written into it              -> AC1
 *  - the page breaking an every-page rule, or holding a button                                      -> AC2
 *  - no way to ask, a link to nowhere when none is named, or the help not linked when it is         -> AC3
 *  - the page not reached by its frame link with scripts off                                       -> AC4
 */
import { existsSync, readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { buttonProblems } from "./support/controls.js";
import { buttonsIn } from "./support/read.js";

afterEach(closeAll);

const at = (path: string): URL => new URL(`../../${path}`, import.meta.url);
const HELP = "https://help.example.org/account";

describe("Your account", () => {
  it("AC1: the template is in views/ and writes no govuk- class of its own", () => {
    expect(existsSync(at("tree-govuk/account.njk"))).toBe(false);
    expect([...readFileSync(at("views/account.njk"), "utf8").matchAll(/\bgovuk-[a-z0-9_-]+/g)]).toEqual([]);
  });

  it("AC2 (REQ-002, REQ-072): the every-page rules, and no button of its own", async () => {
    const page = await openPage("/account", { recording: "account" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(buttonProblems(page.html)).toEqual([]);
    expect(buttonsIn(page.html)).toEqual([]);
    expect(page.text).toContain("Clearance OFFICIAL-SENSITIVE");
  });

  it("AC3 (REQ-043): what an administrator changes, and how to ask: the deployment's help when named, whom to ask when not", async () => {
    const withHelp = await openPage("/account", { recording: "account", app: { frame: { phase: "none", accountHelp: HELP } } });
    expect(withHelp.text).toContain("Your clearance, unit, handling codes and roles are set by an administrator.");
    expect(withHelp.html).toContain(`<a href="${HELP}"`);
    expect(withHelp.text).toContain("To ask for a change: Help with your account");
    const without = await openPage("/account", { recording: "account" });
    expect(without.html).not.toContain(HELP);
    expect(without.text).toContain("To ask for a change, ask the person who looks after accounts on this service.");
  });

  it("AC4: reached from any page by the frame's Your account (here from Help), with scripts off", async () => {
    const home = await openPage("/help", { recording: recording("account") });
    const account = await follow(home, "Your account");
    expect(account.url).toBe("/account");
    expect(account.status).toBe(200);
  });
});
