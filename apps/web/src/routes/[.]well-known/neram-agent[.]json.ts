import { createFileRoute } from "@tanstack/react-router";

import { agentConfigGet, agentConfigOptions } from "@/lib/agent-config";

export const Route = createFileRoute("/.well-known/neram-agent.json")({
  server: { handlers: { GET: agentConfigGet, OPTIONS: agentConfigOptions } },
});
