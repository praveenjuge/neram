/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { convexTest } from "convex-test";
import { vi } from "vite-plus/test";

import { components } from "../convex/_generated/api";
import schema from "../convex/schema";

type Modules = NonNullable<Parameters<typeof convexTest>[0]["modules"]>;
type Role = "org:admin" | "org:member";

const ISSUER = "https://test.convex.cloud/components/auth";
vi.stubEnv("CONVEX_CLOUD_URL", "https://test.convex.cloud");

export function testConvex(modules: Modules) {
  const t = convexTest(schema, modules);
  registerCore(t);
  return t;
}

export type TestConvex = ReturnType<typeof testConvex>;

export async function addWorkspace(
  t: TestConvex,
  workspace: { organizationId: string; slug: string; name: string },
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("organizations", {
      ...workspace,
      state: "active",
      createdAt: now,
      updatedAt: now,
    });
  });
}

export async function addMember(
  t: TestConvex,
  member: {
    organizationId: string;
    userId: string;
    role: Role;
    displayName: string;
    email?: string;
  },
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("organizationMembers", {
      ...member,
      membershipId: `mem_${member.userId}`,
      createdAt: now,
      updatedAt: now,
    });
  });
}

export async function signInAs(
  t: TestConvex,
  user: { email: string; organizationId?: string; role?: Role },
) {
  const { userId, tokens } = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: user.email,
      createdAt: now,
      updatedAt: now,
    });
    const tokens = await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
      userId,
      claims: { method: "test", profile: {} },
      componentPath: "test",
      accessTokenTtlSeconds: 60,
      refreshInactivityTimeoutSeconds: 3600,
      sessionMaxLifetimeSeconds: 3600,
    });
    if (user.organizationId) {
      await ctx.db.insert("sessionWorkspaces", {
        sessionId: sessionIdentity(tokens).subject,
        userId,
        organizationId: user.organizationId,
        updatedAt: now,
      });
    }
    return { userId, tokens };
  });
  if (user.organizationId && user.role) {
    await addMember(t, {
      organizationId: user.organizationId,
      userId,
      role: user.role,
      displayName: user.email,
      email: user.email,
    });
  }
  return Object.assign(t.withIdentity({ ...sessionIdentity(tokens), issuer: ISSUER }), { userId });
}

export async function organizationFixture(modules: Modules) {
  const t = testConvex(modules);
  await addWorkspace(t, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  });
  return {
    t,
    alice: await signInAs(t, {
      email: "alice@example.com",
      organizationId: "org_acme",
      role: "org:admin",
    }),
    bob: await signInAs(t, {
      email: "bob@example.com",
      organizationId: "org_acme",
      role: "org:member",
    }),
  };
}
