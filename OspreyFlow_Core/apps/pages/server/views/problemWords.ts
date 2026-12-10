/**
 * The words of the service's own failure page (N9, R242 and R246; the prototype's `#errors` screen, "Sorry, there is a problem with the
 * service"): said for any error the service did not expect, and for nothing else. They say nothing of what went wrong; the reference is
 * how an administrator finds that (`problemReference.ts`, logged beside the error by `app.ts`).
 */
export const PROBLEM_PAGE = {
  title: "Sorry, there is a problem with the service",
  message: "Try again later.",
  lines: ["Anything you had saved is kept. If you were part-way through a form, you may need to start it again."],
  tell: "If it keeps happening, tell an administrator and give them this reference:",
} as const;
