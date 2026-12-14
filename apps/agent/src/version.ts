import { readFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

const packageSchema = z.object({ version: z.string() });

// Single source of truth for the package version so the CLI banner and the MCP
// server advertise the same number as package.json. Both the compiled cli.mjs
// and the compiled mcp.mjs live in dist/ next to package.json's parent, so the
// relative "../package.json" resolves the same way from either entry point.
export function packageVersion(): string {
  try {
    const packagePath = join(import.meta.dirname, "../package.json");
    return packageSchema.parse(JSON.parse(readFileSync(packagePath, "utf8"))).version;
  } catch {
    return "0.0.0";
  }
}
