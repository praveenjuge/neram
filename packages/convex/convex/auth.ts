import { setupConvexAuth } from "@convex-dev/auth/server";
import { createFunctionHandle } from "convex/server";
import { setupEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/server";
import type { EmailSenderOptions } from "@convex-dev/auth/methods/email-magic-link/server";

import { components, internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import { emailFrom, siteUrl } from "./email";

export const SESSION_TTL = {
  accessTokenTtlSeconds: 60,
  refreshInactivityTimeoutSeconds: 30 * 24 * 60 * 60,
  sessionMaxLifetimeSeconds: 30 * 24 * 60 * 60,
};

export type VerifiedBy = "approvedDevice" | "emailCode";

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: number;
  userId: string;
};

const verifiedSignIns = {
  approvedDevice: { method: "deviceCode", componentPath: "deviceAuth", runsOnSignIn: false },
  emailCode: { method: "emailCode", componentPath: "authEmail", runsOnSignIn: true },
} as const satisfies Record<
  VerifiedBy,
  { method: string; componentPath: string; runsOnSignIn: boolean }
>;

export function signInClaims(verifiedBy: VerifiedBy) {
  return { method: verifiedSignIns[verifiedBy].method, profile: {} };
}

export async function startSessionForVerifiedUser(
  ctx: MutationCtx,
  userId: string,
  verifiedBy: VerifiedBy,
): Promise<SessionTokens> {
  const { componentPath, runsOnSignIn } = verifiedSignIns[verifiedBy];
  return await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
    userId,
    claims: signInClaims(verifiedBy),
    componentPath,
    ...(runsOnSignIn
      ? { onSignInHandle: await createFunctionHandle(internal.users.onSignIn) }
      : null),
    ...SESSION_TTL,
  });
}

const core = setupConvexAuth({ component: components.auth, ...SESSION_TTL });

export const { signOut, refreshSession, isAuthenticated } = core;

// The method expects the Resend component's `lib.sendEmail`; this mutation
// takes the same arguments and sends through Cloudflare instead, so the API
// key is unused.
const emailSender: EmailSenderOptions = {
  kind: "resend",
  sendEmail: internal.email.sendAuthEmail,
  apiKey: "cloudflare",
  from: emailFrom(),
};

export const { sendEmailMagicLink, signInWithEmailMagicLink } = setupEmailMagicLink(core, {
  component: components.authEmail,
  emailSender,
  url: `${siteUrl()}/auth/magic-link`,
}).attachUserCallbacks({
  createUser: internal.users.createUser,
  onSignIn: internal.users.onSignIn,
});
