import type { Command } from "@commander-js/extra-typings";

import type { createTools } from "./agent.js";
import { AgentError, schemas } from "./agent.js";

type JsonFlag = { json?: boolean };
type Tools = ReturnType<typeof createTools>;

type Runtime = {
  tools: () => Promise<Tools>;
  emit: (opts: JsonFlag, human: string, json: unknown) => void;
  wrap: (opts: JsonFlag, fn: () => Promise<void>) => void;
};

const toInt = (value: string) => Number.parseInt(value, 10);

const SPRINT_PLACEMENT_TITLE = { current: "Current Sprint", backlog: "Backlog" } as const;
const SPRINT_PLACEMENT_DESCRIPTION = {
  current: "Show the current Sprint's tasks",
  backlog: "Show Backlog tasks",
} as const;

function workspaceLine(context: Awaited<ReturnType<Tools["get_workspace"]>>) {
  return `${context.organization.name} (${context.organization.slug}) · ${context.membership.role}`;
}

function memberLines(result: Awaited<ReturnType<Tools["list_workspace_members"]>>) {
  return result.members.length
    ? result.members
        .map(
          (member) => `${member.displayName} · ${member.role} · ${member.email ?? member.userId}`,
        )
        .join("\n")
    : "No members.";
}

function sprintLines(result: Awaited<ReturnType<Tools["list_sprint_tasks"]>>) {
  const heading = `${SPRINT_PLACEMENT_TITLE[result.sprint]} · ${result.tasks.length} tasks`;
  const tasks = result.tasks.map(
    (task) => `  ${task.taskId}  ${task.title} · ${task.projectName} · ${task.status}`,
  );
  return [heading, ...tasks].join("\n");
}

function sprintDuration(value: string) {
  if (value === "open") {
    return value;
  }
  const weeks = toInt(value);
  if (weeks === 1 || weeks === 2 || weeks === 4) {
    return weeks;
  }
  throw new AgentError("VALIDATION", "Use duration 1, 2, 4, or open.");
}

export function registerPlanningCommands(program: Command, runtime: Runtime) {
  const { emit, tools, wrap } = runtime;
  const workspace = program.command("workspace").description("Manage your workspaces");

  workspace
    .command("current")
    .description("Show the active workspace")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (await tools()).get_workspace({});
        emit(opts, workspaceLine(result), result);
      }),
    );

  workspace
    .command("list")
    .description("List the workspaces you belong to")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (await tools()).list_workspaces({});
        emit(
          opts,
          result.workspaces.length
            ? result.workspaces
                .map((w) => `${w.active ? "*" : " "} ${w.name} (${w.slug}) · ${w.role}`)
                .join("\n")
            : "No workspaces. Create one with `neram workspace create --name <name>`.",
          result,
        );
      }),
    );

  workspace
    .command("create")
    .description("Create a workspace and switch to it")
    .requiredOption("--name <name>")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (
          await tools()
        ).create_workspace({
          name: opts.name,
        });
        emit(opts, `Created ${result.name} (${result.slug}) and switched to it.`, result);
      }),
    );

  workspace
    .command("switch <slug>")
    .description("Switch the active workspace for this CLI and its MCP server")
    .option("--json")
    .action((slug, opts) =>
      wrap(opts, async () => {
        const result = await (await tools()).switch_workspace({ slug });
        emit(
          opts,
          `Switched to ${result.organization.name} (${result.organization.slug}) · ${result.organization.role}.`,
          result,
        );
      }),
    );

  workspace
    .command("members")
    .description("List members of the active workspace")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (await tools()).list_workspace_members({});
        emit(opts, memberLines(result), result);
      }),
    );

  workspace
    .command("invite")
    .description("Invite a member by email")
    .requiredOption("--email <email>")
    .option("--role <org:admin|org:member>", "Member role", "org:member")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const neram = await tools();
        const result = await neram.invite_workspace_member(
          schemas.invite_workspace_member.parse(opts),
        );
        emit(opts, `Invitation ${result.status}: ${result.invitationId}`, result);
      }),
    );

  workspace
    .command("role")
    .description("Update a member's role")
    .requiredOption("--user-id <id>")
    .requiredOption("--role <org:admin|org:member>")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const neram = await tools();
        const result = await neram.update_workspace_member_role(
          schemas.update_workspace_member_role.parse(opts),
        );
        emit(opts, `Updated ${result.userId} to ${result.role}.`, result);
      }),
    );

  workspace
    .command("remove-member")
    .description("Remove a member and unassign their open tasks")
    .requiredOption("--user-id <id>")
    .requiredOption("--organization-id <id>")
    .requiredOption("--organization-slug <slug>")
    .option("--confirm", "Confirm the removal")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const neram = await tools();
        const result = await neram.remove_workspace_member(
          schemas.remove_workspace_member.parse(opts),
        );
        emit(opts, `Removed ${result.userId}.`, result);
      }),
    );

  workspace
    .command("delete")
    .description("Delete the workspace and all of its data")
    .requiredOption("--organization-id <id>")
    .requiredOption("--organization-slug <slug>")
    .option("--confirm", "Confirm the deletion")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const neram = await tools();
        const result = await neram.delete_workspace(schemas.delete_workspace.parse(opts));
        emit(opts, `Deleting the workspace (job ${result.jobId}).`, result);
      }),
    );

  const sprint = program.command("sprint").description("Plan and manage Sprints");

  for (const placement of ["current", "backlog"] as const) {
    sprint
      .command(placement)
      .description(SPRINT_PLACEMENT_DESCRIPTION[placement])
      .option("--json")
      .action((opts) =>
        wrap(opts, async () => {
          const result = await (
            await tools()
          ).list_sprint_tasks({
            sprint: placement,
          });
          emit(opts, sprintLines(result), result);
        }),
      );
  }

  sprint
    .command("history")
    .description("List closed Sprints with committed and completed counts")
    .option("--cursor <cursor>")
    .option("--limit <n>", "Page size (1-50)", toInt)
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (
          await tools()
        ).sprint_history({
          cursor: opts.cursor,
          pageSize: opts.limit,
        });
        emit(opts, JSON.stringify(result, null, 2), result);
      }),
    );

  sprint
    .command("start")
    .description("Start a Sprint")
    .option("--goal <goal>")
    .option("--duration <1|2|4|open>")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (
          await tools()
        ).start_sprint({
          goal: opts.goal,
          duration: opts.duration ? sprintDuration(opts.duration) : undefined,
        });
        emit(opts, `Started Sprint ${result.sprintId}.`, result);
      }),
    );

  sprint
    .command("plan")
    .description("Add Backlog tasks to the active Sprint")
    .requiredOption("--task-id <ids...>")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (
          await tools()
        ).plan_sprint_tasks({
          taskIds: opts.taskId,
        });
        emit(opts, `Added ${result.taskIds.length} task(s) to the current Sprint.`, result);
      }),
    );

  sprint
    .command("remove")
    .description("Return active Sprint tasks to Backlog")
    .requiredOption("--task-id <ids...>")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (
          await tools()
        ).remove_sprint_tasks({
          taskIds: opts.taskId,
        });
        emit(opts, `Returned ${result.taskIds.length} task(s) to Backlog.`, result);
      }),
    );

  sprint
    .command("goal")
    .description("Set or clear the active Sprint goal")
    .option("--goal <goal>")
    .option("--clear", "Clear the goal")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        if (opts.goal === undefined && !opts.clear) {
          throw new AgentError("VALIDATION", "Pass --goal or --clear.");
        }
        const result = await (
          await tools()
        ).update_sprint_goal({
          goal: opts.clear ? undefined : opts.goal,
        });
        emit(opts, "Updated the Sprint goal.", result);
      }),
    );

  sprint
    .command("duration")
    .description("Set the default duration for the next Sprint")
    .requiredOption("--value <1|2|4|open>")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const result = await (
          await tools()
        ).update_sprint_duration({
          duration: sprintDuration(opts.value),
        });
        emit(opts, `Default duration updated to ${result.duration}.`, result);
      }),
    );

  sprint
    .command("end")
    .description("End the current Sprint and move unfinished tasks to Backlog")
    .option("--confirm", "Confirm ending the Sprint")
    .option("--json")
    .action((opts) =>
      wrap(opts, async () => {
        const neram = await tools();
        const result = await neram.end_sprint(schemas.end_sprint.parse({ confirm: opts.confirm }));
        emit(opts, `Ending the Sprint (job ${result.jobId}).`, result);
      }),
    );
}
