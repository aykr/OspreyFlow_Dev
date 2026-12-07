/**
 * What the GOV.UK tree's Releases walks share (slice GS3): opening the page, pressing a control by keyboard, reaching one by Tab,
 * a release folder on disk, and a download that worked. The same helpers as the Default tree's walk
 * (`apps/pages/keyboard/studio-releases.spec.ts`), against the GOV.UK service of `studioServer.ts`.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect } from "@playwright/test";
import type { Download, Locator, Page } from "@playwright/test";

import type { FakeConduit } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, openStudio } from "./studioServer.js";

export const PAGE = `/studio/releases?dataset=${DATASET}`;
export const DRAFTS = "Everything imported is a draft. Make the model live on its own page when it is ready.";

export async function openReleases(page: Page, base: string): Promise<void> {
  await openStudio(page, base, PAGE);
  await expect(page.getByRole("heading", { name: "Export" })).toBeVisible();
}

/** Presses a control with the keyboard: focused, then Enter (or Space). A disabled control takes neither, so it is waited for. */
export async function press(target: Locator, key = "Enter"): Promise<void> {
  await expect(target).toBeEnabled();
  await target.focus();
  await target.page().keyboard.press(key);
}

/** Reaches a control by Tab alone, from where focus is, or says it cannot be reached. */
// 60: R125's three leaves added three stops to the side navigation before the page's own.
export async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("the control is not reached by Tab");
}

/** A release folder: the folder's own name, then the files as the export wrote them. */
export function releaseFolder(): string {
  const folder = join(mkdtempSync(join(tmpdir(), "ospreyflow-release-")), "bundle");
  mkdirSync(join(folder, "pipelines"), { recursive: true });
  writeFileSync(join(folder, "release.yaml"), "apiVersion: ospreyflow.io/v1\n");
  writeFileSync(join(folder, "pipelines", "visits.yaml"), "name: visits\n");
  return folder;
}

export const importCalls = (conduit: FakeConduit) => conduit.calls.filter((c) => c.path.endsWith("/release/import"));

/** A download that worked: named as the page names it, not failed, and holding the file's own text. */
export async function savedAs(download: Download, name: string, text: string): Promise<void> {
  expect(download.suggestedFilename()).toBe(name);
  expect(await download.failure()).toBeNull();
  const saved = await download.path();
  expect(saved).not.toBeNull();
  expect(readFileSync(saved as string, "utf8")).toBe(text);
}
