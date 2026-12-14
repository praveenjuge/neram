import type { CompactActivity, CompactProject, CompactTask, createTools } from "./agent.js";
import type { WorkspaceStatus } from "./agent-types.js";
import type { AgentError } from "./errors.js";
import type { claims } from "./session.js";

type Tools = ReturnType<typeof createTools>;
type ToolResult<Name extends keyof Tools> = Awaited<ReturnType<Tools[Name]>>;

export const MCP_INFO = {
  stdio: "neram mcp",
  hosted: "https://neram.praveenjuge.com/mcp",
} as const;

/** Result of the best-effort refresh-token revocation performed on logout. */
export type RevocationResult = "succeeded" | "skipped" | "failed";

type Claims = ReturnType<typeof claims>;

function colorEnabled() {
  return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
}

function bold(text: string) {
  return colorEnabled() ? `\u001b[1m${text}\u001b[22m` : text;
}

function dim(text: string) {
  return colorEnabled() ? `\u001b[2m${text}\u001b[22m` : text;
}

function asString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function identityLabel(name?: string, email?: string) {
  if (name && email) {
    return `${name} <${email}>`;
  }
  return name ?? email ?? "your account";
}

function claimsLabel(user: Claims) {
  return identityLabel(asString(user.name), asString(user.email));
}

export type LoginWorkspace = { name: string; slug: string; role: string };

export function formatLogin(input: {
  user: Claims;
  organization: LoginWorkspace;
  convexUrl: string;
}) {
  return [
    `You are now logged in as ${bold(claimsLabel(input.user))}.`,
    "",
    `Workspace: ${input.organization.name} (${input.organization.slug}) · ${input.organization.role}`,
    dim(`Server:    ${input.convexUrl}`),
    "",
    "Next:",
    `  ${bold("neram whoami")}  Check your workspace status`,
    `  ${bold("neram daily")}   Get your daily brief`,
    `  ${bold("neram mcp")}     Start the MCP server for your agent`,
  ].join("\n");
}

const EXPIRY_WARNING_WINDOW_MS = 10 * 60 * 1000;

export function formatWhoami(input: {
  identity: WorkspaceStatus["identity"];
  organization: WorkspaceStatus["organization"];
  convexUrl: string;
  workspace: WorkspaceStatus["workspace"];
  expiresAt: number;
  hasRefreshToken: boolean;
}) {
  const w = input.workspace;
  const lines = [
    `Logged in as ${bold(identityLabel(input.identity.name, input.identity.email))}.`,
    "",
    `Workspace:  ${input.organization.name} (${input.organization.slug})`,
    `Role:       ${input.organization.role}`,
    "",
    `Projects:   ${w.projects}`,
    `Open tasks: ${w.openTasks}`,
    "",
    dim(`Convex: ${input.convexUrl}`),
    "",
    "MCP:",
    `  stdio    ${MCP_INFO.stdio}`,
    `  hosted   ${MCP_INFO.hosted}`,
  ];
  if (input.expiresAt - Date.now() < EXPIRY_WARNING_WINDOW_MS) {
    lines.push(
      "",
      input.hasRefreshToken
        ? "Your session expires soon."
        : "Your session expires soon and can't refresh. Run `neram login` to sign in again.",
    );
  }
  return lines.join("\n");
}

const REVOCATION_LINE: Record<RevocationResult, string> = {
  succeeded: "Signed out on the server too.",
  skipped: "There was no server session to sign out of.",
  failed: "Couldn't sign out on the server, but saved credentials are cleared.",
};

export function formatLogout(input: { revocation: RevocationResult; configRetained: boolean }) {
  const lines = [
    "You're logged out. Saved credentials are cleared.",
    REVOCATION_LINE[input.revocation],
  ];
  if (input.configRetained) {
    lines.push(dim("Kept your server config for the next login."));
  }
  return lines.join("\n");
}

const ERROR_HINTS: Record<string, string> = {
  UNAUTHENTICATED: "Run `neram login` to sign in.",
  MISSING_CONFIG: "Check your Neram config, or set NERAM_CONVEX_URL.",
  AUTH_FAILED: "Run `neram login` to sign in again.",
  AMBIGUOUS: "Pick one with --project-id or --task-id.",
  NOT_FOUND: "Check the project or task name.",
  FORBIDDEN: "You don't have access to do that.",
  VALIDATION: "Check the command's options.",
  INCOMPLETE_SUBTASKS: "Re-run with --confirm-incomplete-subtasks to mark it done anyway.",
  CASCADE_CONFIRMATION_REQUIRED:
    "Re-run with --confirm-cascade to delete the task and its children.",
};

export function formatError(err: { code: string; message: string }) {
  const hint = ERROR_HINTS[err.code];
  return hint ? `${err.message}\n${hint}` : err.message;
}

const STATUS_LABEL: Record<string, string> = {
  todo: "todo",
  inProgress: "in progress",
  done: "done",
};

function statusLabel(status?: string) {
  return status ? (STATUS_LABEL[status] ?? status) : "";
}

function shortDate(value?: string) {
  return value ? value.slice(0, 10) : undefined;
}

function section(title: string, lines: Array<string>) {
  if (lines.length === 0) {
    return `${bold(title)}\n  ${dim("none")}`;
  }
  return [bold(title), ...lines].join("\n");
}

function bullet(text: string) {
  return `  • ${text}`;
}

function taskBullet(task: CompactTask) {
  const meta: Array<string> = [];
  const label = statusLabel(task.status);
  if (label) {
    meta.push(label);
  }
  if (task.dueDate) {
    meta.push(`due ${task.dueDate}`);
  }
  if (task.assigneeName) {
    meta.push(task.assigneeName);
  }
  if (task.totalSubtasks) {
    meta.push(`${task.completedSubtasks ?? 0}/${task.totalSubtasks} subtasks`);
  }
  if (task.activeCommentCount) {
    meta.push(`${task.activeCommentCount} comments`);
  }
  const project = task.projectName ? ` ${dim(`· ${task.projectName}`)}` : "";
  const tail = meta.length ? ` ${dim(`(${meta.join(", ")})`)}` : "";
  return bullet(`${task.title}${project}${tail}`);
}

function projectBullet(project: CompactProject) {
  const bits = [`${project.openTasks} open`, `${project.taskCount} total`, project.role];
  return bullet(`${project.name} ${dim(`(${bits.join(", ")})`)}`);
}

function activityBullet(item: CompactActivity) {
  const parts = [item.actorName, item.type.replaceAll(/[._]/g, " ")];
  if (item.taskTitle) {
    parts.push(`"${item.taskTitle}"`);
  }
  parts.push(`in ${item.projectName}`);
  const when = shortDate(item.createdAt);
  const tail = when ? ` ${dim(`(${when})`)}` : "";
  return bullet(`${parts.join(" · ")}${tail}`);
}

export function formatDailyBrief(brief: ToolResult<"daily_brief">) {
  return [
    bold("Daily brief"),
    dim(
      `${brief.projects} projects · ${brief.assignedOpenTasks.length} assigned to you · ${brief.openTasks.length} open`,
    ),
    "",
    section(
      "Next actions",
      brief.suggestedNextActions.map((a) => {
        const meta: Array<string> = [statusLabel(a.status)];
        if (a.dueDate) {
          meta.push(`due ${a.dueDate}`);
        }
        return bullet(`${a.title} ${dim(`(${meta.filter(Boolean).join(", ")})`)}`);
      }),
    ),
    "",
    section("Assigned to you", brief.assignedOpenTasks.map(taskBullet)),
    "",
    section("Recent activity", brief.recentActivity.map(activityBullet)),
  ].join("\n");
}

export function formatProjectList(result: ToolResult<"list_projects">) {
  return section(`Projects (${result.projects.length})`, result.projects.map(projectBullet));
}

export function formatTaskList(result: ToolResult<"list_tasks">) {
  return [
    bold(result.project.name),
    dim(`${result.tasks.length} task(s)`),
    "",
    section("Tasks", result.tasks.map(taskBullet)),
  ].join("\n");
}

export function formatTaskDetail(task: CompactTask) {
  const lines = [taskBullet(task), dim(`  Task ${task.taskId}`)];
  if (task.description) {
    lines.push(`  ${task.description}`);
  }
  return lines.join("\n");
}

export function formatSubtasks(result: ToolResult<"list_subtasks">) {
  return section(
    `Subtasks (${result.subtasks.length})`,
    result.subtasks.map((item) =>
      bullet(`${item.completed ? "[x]" : "[ ]"} ${item.title} ${dim(item.subtaskId)}`),
    ),
  );
}

export function formatComments(result: ToolResult<"list_task_comments">) {
  const level = result.parentCommentId ? "Direct replies" : "Root comments";
  const lines = result.comments.map((item) => {
    const flags = [item.tombstone ? "deleted" : "", item.edited ? "edited" : ""]
      .filter(Boolean)
      .join(", ");
    return bullet(
      `${item.authorName}: ${item.body}${flags ? ` ${dim(`(${flags})`)}` : ""}\n    ${dim(item.commentId)}`,
    );
  });
  if (result.cursor) {
    lines.push(`  ${dim(`Next cursor: ${result.cursor}`)}`);
  }
  return section(`${level} (${result.comments.length})`, lines);
}

export function formatCreated(label: string, id: string) {
  return `${label}.\n${dim(id)}`;
}

export function formatProjectSummary(result: ToolResult<"summarize_project">) {
  const c = result.counts;
  return [
    bold(result.project.name),
    dim(`${c.todo} todo · ${c.inProgress} in progress · ${c.done} done`),
    "",
    section("Tasks", result.tasks.map(taskBullet)),
  ].join("\n");
}

export function formatActivity(result: ToolResult<"recent_activity">) {
  return section(
    `Recent activity (${result.activity.length})`,
    result.activity.map(activityBullet),
  );
}

export function formatCaptureTask(result: { taskId: string; projectName: string; title: string }) {
  return `Created ${bold(`"${result.title}"`)} in ${result.projectName}.\n${dim(`Task ${result.taskId}`)}`;
}

export function formatTaskMoved(result: { taskId: string; status: string }) {
  return `Moved task to ${bold(statusLabel(result.status))}.\n${dim(`Task ${result.taskId}`)}`;
}

export function formatTaskUpdated(result: { taskId: string }) {
  return `Updated task.\n${dim(`Task ${result.taskId}`)}`;
}

export function formatTaskDeleted(result: {
  taskId: string;
  subtaskCount?: number;
  commentCount?: number;
}) {
  const children = (result.subtaskCount ?? 0) + (result.commentCount ?? 0);
  return `Deleted task${children ? ` and ${children} child item(s)` : ""}.\n${dim(`Task ${result.taskId}`)}`;
}

export function formatTaskMovedToProject(result: { taskId: string; projectName: string }) {
  return `Moved task to ${bold(result.projectName)}.\n${dim(`Task ${result.taskId}`)}`;
}

export function formatProjectCreated(result: { projectId: string; name: string }) {
  return `Created project ${bold(`"${result.name}"`)}.\n${dim(result.projectId)}`;
}

export function formatProjectUpdated(result: { projectId: string }) {
  return `Updated project.\n${dim(result.projectId)}`;
}

export function formatProjectDeleted(result: { projectId: string }) {
  return `Deleted project and all of its tasks.\n${dim(result.projectId)}`;
}

export type DoctorReport =
  | {
      ok: true;
      config: { convexUrl: string };
      token: { issuer: unknown; audience: unknown; expiresAt: string };
      convex: { authenticated: boolean; visibleProjects: number };
      mcp: { stdio: string; hosted: string };
    }
  | {
      ok: false;
      config: { convexUrl: string };
      auth: {
        authenticated: false;
        error: {
          code: string;
          message: string;
          details?: AgentError["details"];
        };
      };
      mcp: { stdio: string; hosted: string };
    };

export function formatDoctor(report: DoctorReport) {
  const lines = [
    bold("Neram doctor"),
    "",
    bold("Config"),
    `  Convex:  ${report.config.convexUrl}`,
    "",
  ];
  if (report.ok) {
    lines.push(
      bold("Auth"),
      "  Authenticated: yes",
      `  Issuer:   ${String(report.token.issuer)}`,
      `  Expires:  ${report.token.expiresAt}`,
      `  Visible projects: ${report.convex.visibleProjects}`,
    );
  } else {
    lines.push(
      bold("Auth"),
      "  Authenticated: no",
      `  ${report.auth.error.code}: ${report.auth.error.message}`,
    );
    const hint = ERROR_HINTS[report.auth.error.code];
    if (hint) {
      lines.push(`  ${dim(hint)}`);
    }
  }
  lines.push("", bold("MCP"), `  stdio    ${report.mcp.stdio}`, `  hosted   ${report.mcp.hosted}`);
  return lines.join("\n");
}

const MCP_COMMAND = { command: "npx", args: ["neram", "mcp"] } as const;

export type McpConfigKey = "mcpServers" | "servers";

export function mcpServerEntry(key: McpConfigKey) {
  // VS Code's `servers` entries require an explicit stdio transport type.
  return key === "servers" ? { type: "stdio", ...MCP_COMMAND } : MCP_COMMAND;
}

function serverSnippet(key: McpConfigKey) {
  return JSON.stringify({ [key]: { neram: mcpServerEntry(key) } }, null, 2);
}

export function formatMcpInstall(client?: string) {
  const target = (client ?? "generic").toLowerCase();
  const footer = [
    "",
    dim(`Sign in first: ${MCP_INFO.stdio.replace("mcp", "login")} then ${MCP_INFO.stdio}`),
    dim(`Hosted endpoint: ${MCP_INFO.hosted}`),
  ];
  const blocks: Record<string, Array<string>> = {
    "claude-code": [
      bold("Claude Code"),
      "Add it with one command:",
      "  claude mcp add neram -- npx neram mcp",
      "",
      "Or add it to your MCP config yourself:",
      serverSnippet("mcpServers"),
    ],
    cursor: [
      bold("Cursor"),
      "Add to ~/.cursor/mcp.json (global) or .cursor/mcp.json (project):",
      serverSnippet("mcpServers"),
    ],
    vscode: [bold("VS Code"), "Add to .vscode/mcp.json:", serverSnippet("servers")],
    opencode: [
      bold("OpenCode"),
      "Add to ~/.config/opencode/mcp.json:",
      serverSnippet("mcpServers"),
    ],
    goose: [bold("Goose"), "Add to ~/.config/goose/mcp.json:", serverSnippet("mcpServers")],
    generic: [
      bold("MCP client"),
      "Add this server to your client's MCP configuration:",
      serverSnippet("mcpServers"),
      "",
      dim("Write it directly: npx neram mcp install <client> --write [--merge]"),
    ],
  };
  const block = blocks[target] ?? [
    dim(`Unknown client "${target}". Showing a generic config.`),
    "",
    ...blocks.generic,
  ];
  return [...block, ...footer].join("\n");
}

export function loginPayload(user: Claims, convexUrl: string, organization?: LoginWorkspace) {
  return { ok: true as const, user, organization, convexUrl, mcp: MCP_INFO };
}

export function whoamiPayload(
  user: Claims,
  convexUrl: string,
  workspace: WorkspaceStatus["workspace"],
  organization: WorkspaceStatus["organization"],
) {
  return {
    ok: true as const,
    user,
    convexUrl,
    organization,
    workspace,
    mcp: MCP_INFO,
  };
}

export function logoutPayload(input: { revocation: RevocationResult; configRetained: boolean }) {
  return {
    ok: true as const,
    configRetained: input.configRetained,
    revocation: input.revocation,
  };
}
