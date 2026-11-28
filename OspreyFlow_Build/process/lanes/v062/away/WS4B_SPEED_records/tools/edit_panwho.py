"""WS4b-speed: the pan diagnostic probe made to pan as the keyboard spec does (its empty row, the pointer settled first)."""
import pathlib

p = pathlib.Path(__file__).resolve().parent.parent / "probes/ws4bspeed-panwho.spec.ts"
s = p.read_text()
old = '''  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  const y = box.y + 120;
  await page.mouse.move(box.x + 20, y);
  await page.mouse.down();'''
new = '''  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  // The keyboard spec's own row (`canvas-reducer-passes.spec.ts`'s emptyRow): 40 px from every node.
  const at = await page.evaluate(() => ["n0", "n1", "n2", "n3", "n4"].map((id) => window.__CANVAS__!.viewportPositionOf(id)));
  let rowY = 100;
  while (!at.every((p) => !p || Math.abs(p.y - rowY) >= 40)) rowY += 10;
  console.log(`probe panwho: nodes at ${JSON.stringify(at)}, row ${rowY}, box ${JSON.stringify(box)}`);
  const y = box.y + rowY;
  await page.mouse.move(box.x + 20, y);
  await page.waitForTimeout(2000);
  await page.evaluate(() => (window as unknown as { __LOG__: string[] }).__LOG__.push("---- pointer arrived, settled; the drag starts"));
  await page.mouse.down();'''
assert old in s
s = s.replace(old, new)
s = s.replace('for (const name of ["refresh", "refreshState", "setGraphState", "_setPanning"])',
              'for (const name of ["refresh", "refreshState", "setGraphState", "_setPanning", "setNodeState", "setEdgeState"])')
p.write_text(s)
print("edited")
