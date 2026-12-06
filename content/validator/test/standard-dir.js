// The plugin's own standard, shared by every validator test that runs the checks. Tests use the
// real standard rather than a copy, so a fixture can never drift from what ships.
import { fileURLToPath } from "node:url";

export const STANDARD_DIR = fileURLToPath(new URL("../../../toolkit/plugins/a4e/standard/", import.meta.url));
