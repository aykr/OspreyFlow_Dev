// The site plan upload's keyboard harness (ADR-010 Amendment 2, `CLAUDE.md` rule 13). Every call
// is intercepted by `site-wizard.spec.ts`. There is no map: the walk ends once the image is sent.
import { createRoot } from "react-dom/client";

import "../../../packages/design/tokens.css";
import "../../../packages/design/primitives.css";
import { SiteCalibrationWizard } from "../src/site/SiteCalibrationWizard";

createRoot(document.getElementById("root")!).render(
  <SiteCalibrationWizard
    apiBaseUrl="http://keyboard-test.invalid"
    bearerToken="unused"
    investigationId="inv-1"
    map={null}
    onClose={() => undefined}
  />,
);
