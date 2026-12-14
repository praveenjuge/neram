#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const __dirname = import.meta.dirname;
const root = resolve(__dirname, "..");
const agent = resolve(root, "../agent/src");

const log = (line) => process.stdout.write(`${line}\n`);
const logError = (line) => process.stderr.write(`${line}\n`);

function extractMcpTools() {
  const content = readFileSync(resolve(agent, "mcp.ts"), "utf8");
  const re = /register\(\s*"([^"]+)"/g;
  const tools = [];
  let m;
  while ((m = re.exec(content))) {
    tools.push(m[1]);
  }
  return tools;
}

function check() {
  const mcpTools = extractMcpTools();
  const mcpDoc = readFileSync(resolve(root, "content/docs/mcp.md"), "utf8");
  const missingMcp = mcpTools.filter((t) => !mcpDoc.includes(t));
  if (missingMcp.length) {
    logError(`[drift] MCP doc missing tools: ${missingMcp.join(", ")}`);
    logError(`  Expected ${mcpTools.length} tools, found ${mcpTools.length - missingMcp.length}`);
    process.exitCode = 1;
  } else {
    log(`[drift] MCP tools ok: ${mcpTools.length} tools present`);
  }

  const cliDoc = readFileSync(resolve(root, "content/docs/cli.md"), "utf8");
  const required = ["login", "doctor", "whoami", "daily", "task", "project", "workspace", "sprint"];
  const missingCli = required.filter((c) => !cliDoc.includes(c));
  if (missingCli.length) {
    logError(`[drift] CLI doc missing keywords: ${missingCli.join(", ")}`);
    process.exitCode = 1;
  } else {
    log(`[drift] CLI doc ok: contains ${required.join(", ")}`);
  }

  if (process.exitCode) {
    logError("[drift] Drift detected — update docs to match agent/src/mcp.ts and cli.ts");
    process.exit(1);
  }
  log("[drift] All checks passed");
}

check();
