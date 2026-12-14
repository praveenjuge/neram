/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { convexTest } from "convex-test";
import { vi } from "vite-plus/test";

import { components } from "../convex/_generated/api";
import schema from "../convex/schema";

// oxlint-disable-next-line quality/no-unknown-returns -- the module map `import.meta.glob` returns
type Modules = Record<string, () => Promise<unknown>>;
type Role = "org:admin" | "org:member";

const ISSUER = "https://test.convex.cloud/components/auth";
vi.stubEnv("CONVEX_CLOUD_URL", "https://test.convex.cloud");

/** A test backend with the Convex Auth core registered. */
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

/**
 * Signs in a user whose key is `key` (the id members and assignees use) and
 * returns a client calling as their new session, working in `organizationId`.
 * The key is stored the way an imported user's is, so tests can name users.
 */
export async function signInAs(
  t: TestConvex,
  user: { key: string; email: string; organizationId?: string },
) {
  const tokens = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: user.email,
      legacyClerkUserId: user.key,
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
    return tokens;
  });
  return t.withIdentity({ ...sessionIdentity(tokens), issuer: ISSUER });
}

/** Acme, with Alice (admin) and Bob (member) signed in to it. */
export async function organizationFixture(modules: Modules) {
  const t = testConvex(modules);
  await addWorkspace(t, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  });
  for (const member of [
    {
      userId: "user_alice",
      role: "org:admin" as const,
      email: "alice@example.com",
    },
    {
      userId: "user_bob",
      role: "org:member" as const,
      email: "bob@example.com",
    },
  ]) {
    await addMember(t, {
      organizationId: "org_acme",
      displayName: member.email,
      ...member,
    });
  }
  return {
    t,
    alice: await signInAs(t, {
      key: "user_alice",
      email: "alice@example.com",
      organizationId: "org_acme",
    }),
    bob: await signInAs(t, {
      key: "user_bob",
      email: "bob@example.com",
      organizationId: "org_acme",
    }),
  };
}
