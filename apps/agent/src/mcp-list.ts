/** Shared `neram mcp list` aggregation so the CLI action is unit-testable.
 * Extracted from cli.ts: the action only wires auth/transport and emits. */

export type McpLister = {
  listTools(): Promise<{ tools: Array<{ name: string }> }>;
  listResources(): Promise<{ resources: Array<{ uri?: string; name?: string }> }>;
  listResourceTemplates(): Promise<{
    resourceTemplates: Array<{ uriTemplate?: string; name?: string }>;
  }>;
  listPrompts(): Promise<{ prompts: Array<{ name?: string }> }>;
};

export type McpListPayload = {
  tools: Array<string>;
  resources: Array<string>;
  resourceTemplates: Array<string>;
  prompts: Array<string>;
};

export async function buildMcpList(
  client: McpLister,
): Promise<{ payload: McpListPayload; human: string }> {
  const [{ tools }, { resources }, { resourceTemplates }, { prompts }] = await Promise.all([
    client.listTools(),
    client.listResources().catch(() => ({ resources: [] })),
    client.listResourceTemplates().catch(() => ({ resourceTemplates: [] })),
    client.listPrompts().catch(() => ({ prompts: [] })),
  ]);
  const payload: McpListPayload = {
    tools: tools.map((t) => t.name),
    resources: resources.map((r) => r.uri ?? r.name ?? String(r)),
    resourceTemplates: resourceTemplates.map((t) => t.uriTemplate ?? t.name ?? String(t)),
    prompts: prompts.map((p) => p.name ?? String(p)),
  };
  const human = [
    ...payload.tools,
    "",
    `Resources: ${payload.resources.join(", ")}`,
    `Resource templates: ${payload.resourceTemplates.join(", ")}`,
    `Prompts: ${payload.prompts.join(", ")}`,
  ].join("\n");
  return { payload, human };
}
