import { z } from "zod";

import { AgentError } from "./errors.js";

const claimsSchema = z.record(z.string(), z.unknown());

export function claims(idToken: string) {
  const [, payload] = idToken.split(".");
  if (!payload) {
    throw new AgentError("AUTH_FAILED", "Invalid id_token.");
  }
  try {
    return claimsSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  } catch {
    throw new AgentError("AUTH_FAILED", "Invalid id_token.");
  }
}

/** Convex Auth access tokens are issued by `<deployment>/components/auth`. */
export function isConvexAuthToken(token: string) {
  const issuer = claims(token).iss;
  return typeof issuer === "string" && issuer.replace(/\/+$/, "").endsWith("/components/auth");
}

/**
 * Check a bearer token before sending it to Convex: it must be a Neram access
 * token. Its session carries the workspace, which Convex checks.
 */
export function requireWorkspaceToken(token: string) {
  if (!isConvexAuthToken(token)) {
    throw new AgentError("AUTH_FAILED", "Not a Neram access token. Run `neram token` for one.");
  }
  return claims(token);
}
