"""WS4b-perf, on review: labelSides takes its bound as an argument (no recursion at the bound), and the tests the review
found missing: the edge to the pixel with a non-empty text, the bound, and no empty text in the walk."""

import pathlib

D = pathlib.Path("/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Core/apps/workspace/src/canvas")


def edit(path: pathlib.Path, pairs: list[tuple[str, str]]) -> None:
    s = path.read_text()
    for old, new in pairs:
        assert s.count(old) == 1, old
        s = s.replace(old, new)
    path.write_text(s)


edit(
    D / "labelStyle.ts",
    [
        (
            "loading is measured again after its `loadingdone`. */",
            "loading is measured again after its `loadingdone`. `limit` is how many widths are kept before starting again. */",
        ),
        (
            '  fonts: Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined,\n): LabelSides {',
            '  fonts: Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined,\n  limit = 200_000,\n): LabelSides {',
        ),
        ("  const LIMIT = 200_000;\n", ""),
        (
            """    let inFace = widths.get(font);
    if (inFace === undefined) {
      inFace = new Map();
      widths.set(font, inFace);
    }
    let width = inFace.get(text);
    if (width === undefined) {
      if (kept >= LIMIT) {
        forget();
        return widthOf(text, font);
      }
      width = measure(text, font);""",
            """    let width = widths.get(font)?.get(text);
    if (width === undefined) {
      if (kept >= limit) forget();
      let inFace = widths.get(font);
      if (inFace === undefined) {
        inFace = new Map();
        widths.set(font, inFace);
      }
      width = measure(text, font);""",
        ),
    ],
)

edit(
    D / "labelStyle.test.ts",
    [
        (
            '  it("puts a label that starts past the right-hand edge on the left without measuring it", () => {',
            '''  it("decides a label by the right-hand edge from its width, to the pixel, and past the edge without measuring", () => {
    const f = face();
    const sides = labelSides(f.measure, fontSet().target);
    // "a" is 6 pixels; a 10-pixel node; the label starts 3 pixels out: at x 381 it ends on the 400-pixel edge.
    const at = (x: number) => sides.sideOf({ x, size: 10, text: "a", font: UI, canvasWidth: 400 });
    expect(at(381)).toBe("right");
    expect(at(382)).toBe("left");
    expect(f.asked).toEqual([`${UI}|a`]);
    // At 388 a label would start at 401, past the edge: on the left, a text never seen not measured.
    expect(sides.sideOf({ x: 388, size: 10, text: "Volkov, Anna", font: UI, canvasWidth: 400 })).toBe("left");
    expect(f.asked).toEqual([`${UI}|a`]);
  });

  it("keeps no more widths than its bound, and starts again past it", () => {
    const f = face();
    const sides = labelSides(f.measure, fontSet().target, 2);
    for (const text of ["a", "b", "c", "c", "d", "c", "a"]) {
      sides.sideOf({ x: 100, size: 10, text, font: UI, canvasWidth: 400 });
    }
    // a and b kept; c starts again (c kept); c kept; d kept beside it; c kept; a starts again.
    expect(f.asked.map((k) => k.split("|")[1])).toEqual(["a", "b", "c", "d", "a"]);
  });

  it("puts a label that starts past the right-hand edge on the left without measuring it", () => {''',
        ),
        (
            '    const texts = ["", "a", "Volkov, Anna", "jeffrey.holloway@enron.example.com", "n12345", "Ω"];',
            '    // No empty text: the canvas never asks for one (an empty label is on the right before it gets here).\n'
            '    const texts = ["a", "Volkov, Anna", "jeffrey.holloway@enron.example.com", "n12345", "Ω"];',
        ),
    ],
)
print("edited")
