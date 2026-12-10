import { AgentError } from "./errors.js"

export function claims(idToken: string) {
  const [, payload] = idToken.split(".")
  if (!payload) throw new AgentError("AUTH_FAILED", "Invalid id_token.")
  try {
    return JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as Record<string, unknown>
  } catch {
    throw new AgentError("AUTH_FAILED", "Invalid id_token.")
  }
}

export function requireOrganizationClaims(idToken: string) {
  const user = claims(idToken)
  if (typeof user.org_id !== "string" || user.org_id.length === 0) {
    throw new AgentError(
      "ORGANIZATION_REQUIRED",
      "Choose a Neram workspace during authorization."
    )
  }
  return user as Record<string, unknown> & {
    org_id: string
  }
}

/** Convex Auth access tokens are issued by `<deployment>/components/auth`. */
export function isConvexAuthToken(token: string) {
  const issuer = claims(token).iss
  return (
    typeof issuer === "string" &&
    issuer.replace(/\/+$/, "").endsWith("/components/auth")
  )
}

/**
 * Check a bearer token before sending it to Convex. A Neram access token
 * carries its workspace in the session, which Convex checks; a Clerk
 * id_token (from CLIs before 0.5) must name its Organization.
 */
export function requireWorkspaceToken(token: string) {
  if (isConvexAuthToken(token)) return claims(token)
  return requireOrganizationClaims(token)
}
