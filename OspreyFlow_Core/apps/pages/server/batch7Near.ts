// "Who was near" (0.7.5 batch 7, piece 4 builds piece 6's page): a red stub until the next commit.
import type { Request, Response } from "express";

import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";

async function nearRoute(_req: Request, res: Response): Promise<void> {
  res.status(404).render("error", { ...NOT_FOUND });
}

export const nearPage: PageModule = {
  id: "who-was-near",
  path: "/cases/map/near",
  methods: ["GET"],
  trees: ["govuk"],
  handler: nearRoute,
};
