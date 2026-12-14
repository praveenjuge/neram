import { Command } from "@commander-js/extra-typings";
import { expect, test, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

import { registerPlanningCommands } from "../src/cli-planning.js";

function setup(tools: Record<string, Mock>) {
  const program = new Command();
  program.exitOverride();
  const emit = vi.fn();
  registerPlanningCommands(program, {
    tools: vi.fn().mockResolvedValue(tools),
    emit,
    wrap: (_opts, fn) => void fn(),
  });
  return { program, emit };
}

test("workspace switch activates the workspace by slug", async () => {
  const switchWorkspace = vi.fn().mockResolvedValue({
    switched: true,
    organization: {
      organizationId: "org_2",
      slug: "beta",
      name: "Beta",
      role: "org:admin",
    },
  });
  const { program, emit } = setup({ switch_workspace: switchWorkspace });
  await program.parseAsync(["node", "neram", "workspace", "switch", "beta"], {
    from: "node",
  });
  await vi.waitFor(() => expect(emit).toHaveBeenCalledOnce());
  expect(switchWorkspace).toHaveBeenCalledWith({ slug: "beta" });
  expect(emit).toHaveBeenCalledWith(
    expect.anything(),
    "Switched to Beta (beta) · org:admin.",
    expect.objectContaining({ switched: true }),
  );
});

test("workspace list marks the active workspace", async () => {
  const listWorkspaces = vi.fn().mockResolvedValue({
    workspaces: [
      {
        organizationId: "o1",
        slug: "acme",
        name: "Acme",
        role: "org:admin",
        active: true,
      },
      {
        organizationId: "o2",
        slug: "beta",
        name: "Beta",
        role: "org:member",
        active: false,
      },
    ],
  });
  const { program, emit } = setup({ list_workspaces: listWorkspaces });
  await program.parseAsync(["node", "neram", "workspace", "list"], {
    from: "node",
  });
  await vi.waitFor(() => expect(emit).toHaveBeenCalledOnce());
  expect(emit.mock.calls[0][1]).toBe("* Acme (acme) · org:admin\n  Beta (beta) · org:member");
});
