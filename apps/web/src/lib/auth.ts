/** Where people land after signing in when nothing else was asked for. */
export const DEFAULT_AFTER_AUTH = "/w"

const AFTER_AUTH_KEY = "neram.afterAuth"

/**
 * A same-site path to return to after signing in, or the default. Anything
 * that could leave the site (`//host`, `https:`, `\\`) is ignored.
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_AFTER_AUTH
  if (!value.startsWith("/") || value.startsWith("//"))
    return DEFAULT_AFTER_AUTH
  if (value.includes("\\") || [...value].some((c) => c.charCodeAt(0) < 0x20)) {
    return DEFAULT_AFTER_AUTH
  }
  return value
}

/**
 * Email links always land on fixed pages, so remember where to go next. The
 * link opens in a new tab of the same browser, so this uses localStorage.
 */
export function rememberAfterAuth(path: string) {
  try {
    localStorage.setItem(AFTER_AUTH_KEY, safeRedirect(path))
  } catch {
    // Storage can be off; the default destination still works.
  }
}

/** The remembered destination, or the default. */
export function afterAuthDestination(): string {
  try {
    return safeRedirect(localStorage.getItem(AFTER_AUTH_KEY))
  } catch {
    return DEFAULT_AFTER_AUTH
  }
}

export function forgetAfterAuth() {
  try {
    localStorage.removeItem(AFTER_AUTH_KEY)
  } catch {
    // Nothing to clear.
  }
}

const PENDING_NAME_KEY = "neram.pendingName"

/** The name typed at sign-up, saved once the address is verified. */
export function rememberPendingName(name: string) {
  try {
    if (name.trim()) localStorage.setItem(PENDING_NAME_KEY, name.trim())
    else localStorage.removeItem(PENDING_NAME_KEY)
  } catch {
    // The name can still be set from the account menu.
  }
}

export function takePendingName(): string | null {
  try {
    const name = localStorage.getItem(PENDING_NAME_KEY)
    localStorage.removeItem(PENDING_NAME_KEY)
    return name
  } catch {
    return null
  }
}

type AuthUserError = {
  error: string
  retryAfterMs?: number
  minimumLength?: number
  maximumLength?: number
}

/** A sentence for a Convex Auth `userError`. */
export function authErrorMessage(userError: AuthUserError): string {
  switch (userError.error) {
    case "INVALID_EMAIL":
      return "Enter a valid email address."
    case "INVALID_CREDENTIALS":
      return "That email and password don’t match. Try again, or email yourself a sign-in link."
    case "EMAIL_NOT_FOUND":
    case "USER_NOT_FOUND":
      return "No account uses this email yet. Email yourself a sign-in link, or create an account."
    case "WRONG_USER":
      return "This link is for another account. Sign out and try again."
    case "EMAIL_TAKEN":
      return "An account already uses this email. Sign in instead."
    case "PASSWORD_TOO_SHORT":
      return `Use at least ${userError.minimumLength ?? 10} characters.`
    case "PASSWORD_TOO_LONG":
      return `Use at most ${userError.maximumLength ?? 128} characters.`
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Remove the spaces at the start or end of the password."
    case "PASSWORD_TOO_COMMON":
      return "This password is too common. Choose another."
    case "RATE_LIMITED": {
      const seconds = Math.ceil((userError.retryAfterMs ?? 60_000) / 1000)
      return `Too many attempts. Try again in ${seconds} seconds.`
    }
    case "INVALID_CHALLENGE":
    case "INCORRECT_CODE":
      return "This link has expired or was already used. Start again."
    case "MISSING_SECRET":
      return "Open the link in the browser where you asked for it."
    case "NOT_LOGGED_IN":
      return "Sign in again to continue."
    default:
      return "Something went wrong. Try again."
  }
}
