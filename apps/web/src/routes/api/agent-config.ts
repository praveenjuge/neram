import { createFileRoute } from "@tanstack/react-router";

import { agentConfigGet, agentConfigOptions } from "@/lib/agent-config";

export const Route = createFileRoute("/api/agent-config")({
  server: { handlers: { GET: agentConfigGet, OPTIONS: agentConfigOptions } },
});
