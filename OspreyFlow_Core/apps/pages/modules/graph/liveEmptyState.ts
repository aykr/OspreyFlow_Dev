/**
 * P4 (the owner's 7b, R223): the empty graph's list of the reader's most connected items is drawn by the server outside the canvas
 * region, so that it is there with scripts off (R201). With scripts the module takes it into the stage, the canvas's own box, as its first
 * part: the stylesheet then sets it at the canvas's top left and caps its height to the canvas, so it cannot run past the canvas onto the
 * timeline. First, so the keyboard's order is as it was: the list, the zoom, the legend, the canvas.
 */
export function adoptEmptyState(empty: HTMLElement | null, stage: HTMLElement | null): void {
  if (empty === null || stage === null) return;
  if (empty.parentElement === stage && stage.firstElementChild === empty) return;
  stage.prepend(empty);
}
