/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as agent from "../agent.js";
import type * as auth from "../auth.js";
import type * as clerkImport from "../clerkImport.js";
import type * as clerkWebhook from "../clerkWebhook.js";
import type * as crons from "../crons.js";
import type * as deviceAuth from "../deviceAuth.js";
import type * as email from "../email.js";
import type * as emailAddress from "../emailAddress.js";
import type * as http from "../http.js";
import type * as model from "../model.js";
import type * as organizationActions from "../organizationActions.js";
import type * as organizationJobs from "../organizationJobs.js";
import type * as organizationPagination from "../organizationPagination.js";
import type * as organizations from "../organizations.js";
import type * as projects from "../projects.js";
import type * as sprintModel from "../sprintModel.js";
import type * as sprintRollover from "../sprintRollover.js";
import type * as sprintTime from "../sprintTime.js";
import type * as sprints from "../sprints.js";
import type * as subtasks from "../subtasks.js";
import type * as taskComments from "../taskComments.js";
import type * as taskModel from "../taskModel.js";
import type * as tasks from "../tasks.js";
import type * as tokens from "../tokens.js";
import type * as users from "../users.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  agent: typeof agent;
  auth: typeof auth;
  clerkImport: typeof clerkImport;
  clerkWebhook: typeof clerkWebhook;
  crons: typeof crons;
  deviceAuth: typeof deviceAuth;
  email: typeof email;
  emailAddress: typeof emailAddress;
  http: typeof http;
  model: typeof model;
  organizationActions: typeof organizationActions;
  organizationJobs: typeof organizationJobs;
  organizationPagination: typeof organizationPagination;
  organizations: typeof organizations;
  projects: typeof projects;
  sprintModel: typeof sprintModel;
  sprintRollover: typeof sprintRollover;
  sprintTime: typeof sprintTime;
  sprints: typeof sprints;
  subtasks: typeof subtasks;
  taskComments: typeof taskComments;
  taskModel: typeof taskModel;
  tasks: typeof tasks;
  tokens: typeof tokens;
  users: typeof users;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
};
