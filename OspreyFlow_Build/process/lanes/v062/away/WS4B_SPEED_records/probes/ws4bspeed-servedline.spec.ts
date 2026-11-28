// WS4b-speed, a diagnostic probe (not a gate): prints the lines Vite serves for a module around a line a stack named
// (the served file is transformed, so its line numbers are not the source's). WS4B_LINE=<path>:<line>.
import { test } from "@playwright/test";

test("probe: the served lines around a stack's line", async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  const [path, line] = (process.env.WS4B_LINE ?? "/src/canvas/GlassCanvas.tsx:1208").split(":");
  const text = await (await page.request.get(path!)).text();
  const lines = text.split("\n");
  const at = Number(line);
  for (let i = at - 25; i <= at + 3; i += 1) console.log(`probe served ${i}: ${lines[i - 1]?.slice(0, 160)}`);
});
