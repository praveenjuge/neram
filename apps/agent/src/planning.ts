import type { Value } from "convex/values";
import type { z } from "zod";

import { AgentError } from "./errors.js";
import { schemas } from "./schemas.js";

export type OrganizationRole = "org:admin" | "org:member";
export type SprintPlacement = "backlog" | "current";
export type SprintDuration = 1 | 2 | 4 | "open";

export type Organization = {
  organizationId: string;
  slug: string;
  name: string;
  state: "active" | "deleting";
};

export type OrganizationMember = {
  membershipId: string;
  userId: string;
  role: OrganizationRole;
  displayName: string;
  email?: string;
  imageUrl?: string;
};

export type OrganizationSettings = {
  sprintDuration: SprintDuration;
};

export type WorkspaceSummary = {
  organizationId: string;
  slug: string;
  name: string;
  role: OrganizationRole;
  active: boolean;
};

export type WorkspaceContext = {
  organization: Organization;
  membership: OrganizationMember;
  settings: OrganizationSettings | null;
};

export type Sprint = {
  _id: string;
  number: number;
  goal?: string;
  state: "current" | "closed";
  startsAt: number;
  endsAt?: number;
  closedAt?: number;
  baselineCount?: number;
  completedCount?: number;
};

export type SprintTask = {
  _id: string;
  projectId: string;
  projectName: string;
  title: string;
  description?: string;
  dueDate?: string;
  status: "todo" | "inProgress" | "done";
  assigneeName?: string;
  currentSprintId?: string;
  completedAt?: number;
  totalSubtasks: number;
  completedSubtasks: number;
  activeCommentCount: number;
  updatedAt: number;
};

type Page<T> = { page: Array<T>; isDone: boolean; continueCursor: string };
type SprintView = { sprint: Sprint; tasks: Array<SprintTask> };

export type PlanningApi = {
  currentWorkspace(): Promise<WorkspaceContext>;
  listWorkspaces(): Promise<Array<WorkspaceSummary>>;
  switchWorkspace(organizationId: string): Promise<void>;
  workspaceMembers(): Promise<Array<OrganizationMember>>;
  createWorkspace(args: { name: string }): Promise<Organization>;
  inviteWorkspaceMember(args: {
    email: string;
    role: OrganizationRole;
  }): Promise<{ invitationId: string; status: string }>;
  updateWorkspaceMemberRole(args: { userId: string; role: OrganizationRole }): Promise<void>;
  removeWorkspaceMember(args: {
    organizationId: string;
    organizationSlug: string;
    userId: string;
    confirm: boolean;
  }): Promise<void>;
  deleteWorkspace(args: {
    organizationId: string;
    organizationSlug: string;
    confirm: boolean;
  }): Promise<string>;
  currentSprint(): Promise<SprintView | null>;
  backlogTasks(): Promise<Array<SprintTask>>;
  sprintHistory(args: { cursor: string | null; pageSize: number }): Promise<Page<Sprint>>;
  planSprintTasks(args: { taskIds: Array<string> }): Promise<void>;
  removeSprintTasks(args: { taskIds: Array<string> }): Promise<void>;
  updateSprintGoal(args: { goal?: string }): Promise<void>;
  updateSprintDuration(args: { duration: SprintDuration }): Promise<void>;
  startSprint(args: { goal?: string; duration?: SprintDuration }): Promise<string>;
  endSprint(args: { confirm: boolean }): Promise<string>;
};

/** Arguments for a Convex query or mutation. */
export type ConvexArgs = Record<string, Value | undefined>;

type Call<Ref> = <T>(fn: Ref, args: ConvexArgs) => Promise<T>;

/** `Ref` is however the caller names a Convex function, such as `anyApi` entries. */
export function createPlanningApi<Ref>(
  api: Record<string, Record<string, Ref>>,
  calls: { query: Call<Ref>; mutation: Call<Ref> },
): PlanningApi {
  return {
    currentWorkspace: () => calls.query(api.organizations.current, {}),
    listWorkspaces: () => calls.query(api.workspaces.listMine, {}),
    switchWorkspace: async (organizationId) => {
      await calls.mutation(api.workspaces.setActive, { organizationId });
    },
    workspaceMembers: async () => {
      const members: Array<OrganizationMember> = [];
      let cursor: string | null = null;
      for (;;) {
        const result: Page<OrganizationMember> = await calls.query(api.organizations.members, {
          paginationOpts: { cursor, numItems: 100 },
        });
        members.push(...result.page);
        if (result.isDone) {
          return members;
        }
        cursor = result.continueCursor;
      }
    },
    // Creating a workspace also makes it this session's active workspace.
    createWorkspace: async ({ name }) => {
      const created: { organizationId: string; slug: string } = await calls.mutation(
        api.workspaces.create,
        { name },
      );
      return { ...created, name: name.trim(), state: "active" as const };
    },
    inviteWorkspaceMember: async (args) => {
      const invitationId: string = await calls.mutation(api.workspaces.invite, args);
      return { invitationId, status: "pending" };
    },
    updateWorkspaceMemberRole: async (args) => {
      await calls.mutation(api.workspaces.updateRole, args);
    },
    // The confirmation is checked against the active workspace before the
    // call, so a stale id can't remove someone from the wrong workspace.
    removeWorkspaceMember: async ({ organizationId, organizationSlug, userId, confirm }) => {
      if (!confirm) {
        throw new AgentError(
          "CONFIRMATION_REQUIRED",
          "Confirm with the exact workspace ID and slug.",
        );
      }
      const current: WorkspaceContext = await calls.query(api.organizations.current, {});
      if (
        current.organization.organizationId !== organizationId ||
        current.organization.slug !== organizationSlug
      ) {
        throw new AgentError(
          "CONFIRMATION_REQUIRED",
          "Confirm with the exact workspace ID and slug.",
        );
      }
      await calls.mutation(api.workspaces.removeMember, { userId });
    },
    deleteWorkspace: ({ organizationSlug, ...args }) =>
      calls.mutation(api.organizations.beginDeletion, {
        ...args,
        slug: organizationSlug,
      }),
    currentSprint: () => calls.query(api.sprints.current, {}),
    backlogTasks: () => calls.query(api.sprints.backlog, {}),
    sprintHistory: ({ cursor, pageSize }) =>
      calls.query(api.sprints.history, {
        paginationOpts: { cursor, numItems: pageSize },
      }),
    planSprintTasks: async (args) => {
      await calls.mutation(api.sprints.plan, args);
    },
    removeSprintTasks: async (args) => {
      await calls.mutation(api.sprints.remove, args);
    },
    updateSprintGoal: async (args) => {
      await calls.mutation(api.sprints.updateGoal, args);
    },
    updateSprintDuration: async (args) => {
      await calls.mutation(api.sprints.updateDuration, args);
    },
    startSprint: (args) => calls.mutation(api.sprints.start, args),
    endSprint: (args) => calls.mutation(api.sprints.end, args),
  };
}

function iso(value?: number) {
  return value ? new Date(value).toISOString() : undefined;
}

function compactSprint(sprint: Sprint) {
  return {
    sprintId: sprint._id,
    number: sprint.number,
    goal: sprint.goal,
    state: sprint.state,
    startsAt: iso(sprint.startsAt),
    endsAt: iso(sprint.endsAt),
    closedAt: iso(sprint.closedAt),
    counts: {
      committed: sprint.baselineCount,
      completed: sprint.completedCount,
    },
  };
}

function compactSprintTask(task: SprintTask) {
  return {
    taskId: task._id,
    projectId: task.projectId,
    projectName: task.projectName,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    status: task.status,
    assigneeName: task.assigneeName,
    totalSubtasks: task.totalSubtasks,
    completedSubtasks: task.completedSubtasks,
    activeCommentCount: task.activeCommentCount,
    completedAt: iso(task.completedAt),
    updatedAt: iso(task.updatedAt),
  };
}

export function createPlanningTools(neram: PlanningApi) {
  return {
    async get_workspace(raw?: z.input<typeof schemas.get_workspace>) {
      schemas.get_workspace.parse(raw ?? {});
      return await neram.currentWorkspace();
    },
    async list_workspaces(raw?: z.input<typeof schemas.list_workspaces>) {
      schemas.list_workspaces.parse(raw ?? {});
      return { workspaces: await neram.listWorkspaces() };
    },
    async switch_workspace(raw: z.input<typeof schemas.switch_workspace>) {
      const { slug } = schemas.switch_workspace.parse(raw);
      const workspaces = await neram.listWorkspaces();
      const target = workspaces.find((w) => w.slug.toLowerCase() === slug.toLowerCase());
      if (!target) {
        throw new AgentError(
          "NOT_FOUND",
          `You are not a member of a workspace with the slug "${slug}".`,
          { available: workspaces.map((w) => w.slug) },
        );
      }
      if (!target.active) {
        await neram.switchWorkspace(target.organizationId);
      }
      return {
        switched: true as const,
        organization: {
          organizationId: target.organizationId,
          slug: target.slug,
          name: target.name,
          role: target.role,
        },
      };
    },
    async create_workspace(raw: z.input<typeof schemas.create_workspace>) {
      const input = schemas.create_workspace.parse(raw);
      const organization = await neram.createWorkspace(input);
      return { ...organization, switched: true as const };
    },
    async list_workspace_members(raw?: z.input<typeof schemas.list_workspace_members>) {
      schemas.list_workspace_members.parse(raw ?? {});
      return { members: await neram.workspaceMembers() };
    },
    async invite_workspace_member(raw: z.input<typeof schemas.invite_workspace_member>) {
      return await neram.inviteWorkspaceMember(schemas.invite_workspace_member.parse(raw));
    },
    async update_workspace_member_role(raw: z.input<typeof schemas.update_workspace_member_role>) {
      const input = schemas.update_workspace_member_role.parse(raw);
      await neram.updateWorkspaceMemberRole(input);
      return input;
    },
    async remove_workspace_member(raw: z.input<typeof schemas.remove_workspace_member>) {
      const input = schemas.remove_workspace_member.parse(raw);
      await neram.removeWorkspaceMember(input);
      return { userId: input.userId, removed: true as const };
    },
    async delete_workspace(raw: z.input<typeof schemas.delete_workspace>) {
      const input = schemas.delete_workspace.parse(raw);
      const jobId = await neram.deleteWorkspace(input);
      return { jobId, deleting: true as const };
    },
    async get_sprint(raw?: z.input<typeof schemas.get_sprint>) {
      schemas.get_sprint.parse(raw ?? {});
      const view = await neram.currentSprint();
      return {
        sprint: view ? compactSprint(view.sprint) : null,
        taskCount: view?.tasks.length ?? 0,
      };
    },
    async list_sprint_tasks(raw?: z.input<typeof schemas.list_sprint_tasks>) {
      const { sprint } = schemas.list_sprint_tasks.parse(raw ?? {});
      if (sprint === "backlog") {
        return {
          sprint,
          details: null,
          tasks: (await neram.backlogTasks()).map(compactSprintTask),
        };
      }
      const view = await neram.currentSprint();
      return {
        sprint,
        details: view ? compactSprint(view.sprint) : null,
        tasks: view?.tasks.map(compactSprintTask) ?? [],
      };
    },
    async sprint_history(raw?: z.input<typeof schemas.sprint_history>) {
      const input = schemas.sprint_history.parse(raw ?? {});
      const result = await neram.sprintHistory({
        cursor: input.cursor ?? null,
        pageSize: input.pageSize,
      });
      return {
        sprints: result.page.map(compactSprint),
        cursor: result.isDone ? null : result.continueCursor,
      };
    },
    async plan_sprint_tasks(raw: z.input<typeof schemas.plan_sprint_tasks>) {
      const input = schemas.plan_sprint_tasks.parse(raw);
      await neram.planSprintTasks({ taskIds: input.taskIds });
      return { taskIds: input.taskIds };
    },
    async remove_sprint_tasks(raw: z.input<typeof schemas.remove_sprint_tasks>) {
      const input = schemas.remove_sprint_tasks.parse(raw);
      await neram.removeSprintTasks({ taskIds: input.taskIds });
      return { taskIds: input.taskIds };
    },
    async update_sprint_goal(raw: z.input<typeof schemas.update_sprint_goal>) {
      const input = schemas.update_sprint_goal.parse(raw);
      await neram.updateSprintGoal({ goal: input.goal });
      return { updated: true as const };
    },
    async update_sprint_duration(raw: z.input<typeof schemas.update_sprint_duration>) {
      const input = schemas.update_sprint_duration.parse(raw);
      await neram.updateSprintDuration(input);
      return input;
    },
    async start_sprint(raw?: z.input<typeof schemas.start_sprint>) {
      const input = schemas.start_sprint.parse(raw ?? {});
      const sprintId = await neram.startSprint(input);
      return { sprintId, started: true as const };
    },
    async end_sprint(raw: z.input<typeof schemas.end_sprint>) {
      const input = schemas.end_sprint.parse(raw);
      const jobId = await neram.endSprint(input);
      return { jobId, started: true as const };
    },
  };
}
