#!/usr/bin/env node
const log = (text) => process.stdout.write(`${text}\n`);

const url = process.env.NERAM_MCP_URL ?? "https://neram.praveenjuge.com/mcp";
const token = process.env.NERAM_ID_TOKEN;

if (!token) {
  log("SKIP: NERAM_ID_TOKEN is not set; refusing to run without a short-lived token.");
  process.exit(0);
}

const TIMEOUT_MS = Number(process.env.NERAM_MCP_TIMEOUT_MS ?? 30_000);

// The server negotiates the protocol version in the initialize response;
// every later request must send that version back, not our proposal.
let protocolVersion = "2025-11-25";

async function post(body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
        "mcp-protocol-version": protocolVersion,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, text };
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(
        `request timed out after ${TIMEOUT_MS}ms: ${JSON.stringify(body).slice(0, 120)}`,
        { cause: error },
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

let nextId = 1;
async function rpc(method, params = {}) {
  const id = nextId++;
  const { status, text } = await post({ jsonrpc: "2.0", id, method, params });
  return { id, status, text };
}

// Streamable HTTP may answer JSON directly or as an SSE data frame; accept both.
function parseBody(text) {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("empty response body");
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    const data = trimmed
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .join("\n");
    if (!data) {
      throw new Error(`non-JSON response: ${trimmed.slice(0, 200)}`);
    }
    return JSON.parse(data);
  }
}

function assertOk(label, { id, status, text }, check) {
  if (status !== 200) {
    throw new Error(`${label}: expected HTTP 200, got ${status}: ${text.slice(0, 300)}`);
  }
  const payload = parseBody(text);
  if (payload.jsonrpc !== "2.0" || payload.id !== id) {
    throw new Error(`${label}: not a matching JSON-RPC response: ${text.slice(0, 300)}`);
  }
  if (payload.error) {
    throw new Error(`${label}: error: ${JSON.stringify(payload.error)}`);
  }
  check?.(payload.result);
  log(`ok: ${label} (http 200, id ${id})`);
  return payload.result;
}

const init = await rpc("initialize", {
  protocolVersion: "2025-11-25",
  capabilities: {},
  clientInfo: { name: "live-hosted-handshake", version: "1.0.0" },
});
assertOk("initialize", init, (result) => {
  if (!result?.serverInfo) {
    throw new Error("initialize missing serverInfo");
  }
  if (typeof result.protocolVersion !== "string") {
    throw new Error("initialize missing negotiated protocolVersion");
  }
  protocolVersion = result.protocolVersion;
  log(`  negotiated protocol version: ${protocolVersion}`);
});

await post({ jsonrpc: "2.0", method: "notifications/initialized" });

const tools = await rpc("tools/list");
assertOk("tools/list", tools, (result) => {
  const names = (result.tools ?? []).map((t) => t.name);
  if (!names.includes("workspace_status")) {
    throw new Error(`tools/list missing workspace_status (got ${names.length} tools)`);
  }
  log(`  tools: ${names.length} advertised`);
});

const call = await rpc("tools/call", {
  name: "workspace_status",
  arguments: {},
});
assertOk("tools/call workspace_status", call, (result) => {
  if (result?.isError) {
    throw new Error(`workspace_status isError: ${JSON.stringify(result).slice(0, 300)}`);
  }
});

log("\nHOSTED HANDSHAKE PASS");
