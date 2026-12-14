import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";

import { z } from "zod";

import { mcpServerEntry } from "./format.js";
import type { McpConfigKey } from "./format.js";

type WriteOptions = { merge?: boolean };

const configSchema = z.record(z.string(), z.unknown());

function targetPath(client: string): string | null {
  const home = homedir();
  switch (client.toLowerCase()) {
    case "claude-code":
      return join(home, ".claude.json");
    case "cursor":
      return join(home, ".cursor", "mcp.json");
    case "vscode":
      return join(home, ".vscode", "mcp.json");
    case "opencode":
      return join(home, ".config", "opencode", "mcp.json");
    case "goose":
      return join(home, ".config", "goose", "mcp.json");
    default:
      return null;
  }
}

export async function writeMcpInstall(
  client: string | undefined,
  opts: WriteOptions = {},
): Promise<{ human: string; json: unknown }> {
  const target = (client ?? "generic").toLowerCase();
  const path = targetPath(target);
  if (!path) {
    const human = `Unknown client "${target}". Use claude-code, cursor, vscode, opencode, or goose.`;
    return { human, json: { ok: false, client: target, error: human } };
  }
  let existing: z.infer<typeof configSchema>;
  try {
    const parsed = configSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
    if (!parsed.success) {
      throw new Error("not a JSON object");
    }
    existing = parsed.data;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      existing = {};
    } else {
      const reason = error instanceof Error ? error.message : String(error);
      const human = `Couldn't read ${path} (${reason}), so it was left as is. Fix it or back it up, then run this again.`;
      return { human, json: { ok: false, client: target, path, error: human } };
    }
  }
  const key: McpConfigKey = target === "vscode" ? "servers" : "mcpServers";
  const current = configSchema.safeParse(existing[key]).data ?? {};
  if (!opts.merge && current["neram"]) {
    const human = `${path} already has a neram entry. Run again with --merge to replace it.`;
    return { human, json: { ok: false, client: target, path } };
  }
  const next = {
    ...existing,
    [key]: { ...current, neram: mcpServerEntry(key) },
  };
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(next, null, 2) + "\n");
  const human = `Added neram to ${path} under ${key}. Sign in first: npx neram login`;
  return { human, json: { ok: true, client: target, path, key } };
}
