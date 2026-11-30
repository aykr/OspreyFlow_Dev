// A keyboard-only walk of the site plan upload (ADR-010 Amendment 2, `spec/02_GLASS_FRONTEND.md`
// §3.5, `CLAUDE.md` rule 13): a marking is chosen, none being chosen beforehand, and the image is
// sent with it. No `page.mouse`, no `.click()`; what is proved is what reached the server.
import { expect, test, type Locator, type Page } from "@playwright/test";

import { chooseByTyping } from "./chooseByTyping";

const CLASSIFICATIONS = ["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"];
const REFUSAL =
  "SECRET is above this case's ceiling, OFFICIAL: no site plan in this case may be marked above OFFICIAL";
const IMAGE = { name: "plan.png", mimeType: "image/png", buffer: Buffer.from("not-read-here") };

/** The `marking` field of each upload the page sent. A SECRET one is refused in words. */
async function serve(page: Page): Promise<string[]> {
  const sent: string[] = [];
  await page.route("**/*/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (path === "/v1/handling-scheme") return json(200, { classification: CLASSIFICATIONS });
    if (path === "/v1/investigations/inv-1/sites" && route.request().method() === "POST") {
      const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
      const marking = /name="marking"\r\n\r\n([^\r]*)\r\n/.exec(body)?.[1] ?? "(none sent)";
      sent.push(marking);
      if (marking === "SECRET") return json(409, { error: "above_the_ceiling", detail: REFUSAL });
      return json(201, {
        id: "site-1", investigation_id: "inv-1", owning_unit: "u", created_at: "2026-01-01T00:00:00Z",
        created_by: "a", label: "plan.png", image_object_key: "sites/site-1/image",
        image_width_px: 10, image_height_px: 10, control_points: null, grid_rows: null,
        grid_cols: null, marking,
      });  // prettier-ignore
    }
    return json(404, { error: "site_not_found" });
  });
  return sent;
}

async function tabUntilFocused(page: Page, target: Locator, max = 12): Promise<void> {
  await expect(target).toBeVisible();
  for (let i = 0; i < max && !(await target.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Opens the focused file input as a person does, by a key, and gives the chooser the image. */
async function chooseImage(page: Page, input: Locator): Promise<void> {
  await tabUntilFocused(page, input);
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles(IMAGE);
}

// Set aside on CI only, from 0.7.0 (the owner, 30 November 2026): on GitHub's headless Chrome the file chooser opened by
// Enter on the file input does not always come (3 of 4 runs red on 29 November, before WS4b), so the case waits out its
// 60 s. It still runs on every Mac merge. Making the chooser steady on CI is backlog row 86 (0.7.1).
test.fixme(!!process.env.CI, "the file chooser opened by Enter is not steady on CI's headless Chrome (backlog row 86)");
test("a site plan's marking is chosen and sent by keyboard, and a refusal is said in words", async ({
  page,
}) => {
  const sent = await serve(page);
  await page.goto("/keyboard/site-wizard-harness.html");
  const marking = page.getByLabel("Marking");
  const image = page.getByLabel("Site image");

  // None is chosen beforehand, and no image can be sent until one is.
  await tabUntilFocused(page, marking);
  await expect(marking).toHaveValue("");
  await expect(marking.locator("option")).toHaveText(["Choose a marking", ...CLASSIFICATIONS]);
  await expect(image).toBeDisabled();

  await chooseByTyping(page, marking, "SECRET");
  await expect(image).toBeEnabled();
  await chooseImage(page, image);

  await expect(page.getByRole("alert")).toHaveText(REFUSAL);
  expect(sent).toEqual(["SECRET"]);

  // The refusal leaves the step as it was: another marking, and the same image again.
  await chooseByTyping(page, marking, "OFFICIAL");
  await chooseImage(page, image);

  await expect(page.getByText("corner on the image")).toBeVisible();
  expect(sent).toEqual(["SECRET", "OFFICIAL"]);
});
