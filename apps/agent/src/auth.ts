import { chmod, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { join } from "node:path";

import { Entry } from "@napi-rs/keyring";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import open from "open";
import { z } from "zod";

import { AgentError, createConvexApi } from "./agent.js";
import type { NeramApi } from "./agent.js";
import type { RevocationResult } from "./format.js";
import { claims } from "./session.js";

export { claims, isConvexAuthToken, requireWorkspaceToken } from "./session.js";

const appDir = () => join(homedir(), ".config", "neram");
const credentialsFile = () => join(appDir(), "credentials.json");
const configFile = () => join(appDir(), "config.json");
const lockDir = () => join(appDir(), "refresh.lock");
const service = "neram";
const account = "default";
const defaultConfigUrl = "https://neram.praveenjuge.com/.well-known/neram-agent.json";
// Access tokens live for a minute. Refresh a little before they expire so an
// in-flight request never races the token going stale.
const REFRESH_WINDOW_MS = 15_000;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 15_000;

const publicConfigSchema = z.object({
  convexUrl: z.string().url(),
});
type PublicConfig = z.infer<typeof publicConfigSchema>;

const sessionSchema = z.object({
  version: z.literal(2),
  accessToken: z.string(),
  refreshToken: z.string(),
  /** When the access token expires, in ms. */
  expiresAt: z.number(),
  refreshTokenExpiresAt: z.number(),
  config: publicConfigSchema,
});
export type Session = z.infer<typeof sessionSchema>;

type Tokens = {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: number;
};

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function ensureDir() {
  await mkdir(appDir(), { recursive: true, mode: 0o700 });
}

async function readConfig() {
  try {
    return publicConfigSchema.parse(JSON.parse(await readFile(configFile(), "utf8")));
  } catch {
    return null;
  }
}

export async function loadPublicConfig(overrides: Partial<PublicConfig> = {}) {
  const local = await readConfig();
  const convexUrl = overrides.convexUrl ?? process.env.NERAM_CONVEX_URL ?? local?.convexUrl;
  const parsed = publicConfigSchema.safeParse({ convexUrl });
  if (parsed.success) {
    return parsed.data;
  }

  const url = process.env.NERAM_AGENT_CONFIG_URL ?? defaultConfigUrl;
  const res = await fetch(url);
  if (!res.ok) {
    throw new AgentError("MISSING_CONFIG", `Unable to load Neram agent config from ${url}.`);
  }
  return publicConfigSchema.parse(await res.json());
}

async function writeConfig(config: PublicConfig) {
  await ensureDir();
  await writeFile(configFile(), JSON.stringify(config, null, 2), {
    mode: 0o600,
  });
  await chmod(configFile(), 0o600);
}

/**
 * The stored session, or null. Sessions from CLIs before 0.5 read as null, so
 * the next command asks for `neram login`.
 */
async function readCredentialsFile() {
  try {
    return await readFile(credentialsFile(), "utf8");
  } catch {
    return null;
  }
}

// The OS keychain on macOS and Windows. On Linux the keyring often lives only
// as long as the login session (or the process tree) when no Secret Service
// runs, so sessions there go to the chmod-600 file instead.
const keyringEnabled = () => process.platform === "darwin" || process.platform === "win32";

function readKeyring() {
  if (!keyringEnabled()) {
    return null;
  }
  try {
    return new Entry(service, account).getPassword() ?? null;
  } catch {
    return null;
  }
}

// Once a session lives in the chmod-600 file, the file wins for both reads and
// writes. Some keyrings accept a write only now and then, and a stale keyring
// entry must never shadow (or replace) the session in use.
async function readSession(): Promise<Session | null> {
  const raw = (await readCredentialsFile()) ?? readKeyring();
  if (!raw) {
    return null;
  }
  try {
    const parsed = sessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function writeSession(session: Session) {
  const value = JSON.stringify(session);
  if (keyringEnabled() && (await readCredentialsFile()) === null) {
    try {
      const entry = new Entry(service, account);
      entry.setPassword(value);
      if (entry.getPassword() === value) {
        return;
      }
    } catch {
      // Fall back to the file below.
    }
  }
  await ensureDir();
  await writeFile(credentialsFile(), value, { mode: 0o600 });
  await chmod(credentialsFile(), 0o600);
}

export async function clearSession() {
  try {
    new Entry(service, account).deletePassword();
  } catch {
    // File fallback cleanup still runs.
  }
  await rm(credentialsFile(), { force: true });
}

function sessionFrom(tokens: Tokens, config: PublicConfig): Session {
  const exp = claims(tokens.accessToken).exp;
  return {
    version: 2,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: typeof exp === "number" ? exp * 1000 : Date.now() + 60_000,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    config,
  };
}

/**
 * Run `fn` while holding a lock shared by every `neram` process, so two of
 * them (say, the MCP server and a command) never redeem the same refresh
 * token. A lock left by a crashed process goes stale after 30 seconds.
 */
async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  await ensureDir();
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      await mkdir(lockDir());
      break;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
        throw error;
      }
      const info = await stat(lockDir()).catch(() => null);
      if (info && Date.now() - info.mtimeMs > LOCK_STALE_MS) {
        await rm(lockDir(), { recursive: true, force: true });
        continue;
      }
      if (Date.now() > deadline) {
        throw new AgentError(
          "AUTH_FAILED",
          "Another neram process is refreshing the session. Try again.",
        );
      }
      await sleep(100);
    }
  }
  try {
    return await fn();
  } finally {
    await rm(lockDir(), { recursive: true, force: true });
  }
}

type DevicePoll =
  | { status: "pending" | "slow_down" | "expired" | "denied" }
  | ({ status: "approved" } & Tokens);

type DeviceStart = {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
};

// The Convex functions this file calls, with the results the backend returns.
const deviceAuthStart = makeFunctionReference<"mutation", { clientName: string }, DeviceStart>(
  "deviceAuth:start",
);
const deviceAuthPoll = makeFunctionReference<"mutation", { deviceCode: string }, DevicePoll>(
  "deviceAuth:poll",
);
const usersMe = makeFunctionReference<
  "query",
  Record<string, never>,
  { email: string | null } | null
>("users:me");
const organizationsCurrent = makeFunctionReference<
  "query",
  Record<string, never>,
  { organization: { name: string; slug: string }; membership: { role: string } }
>("organizations:current");
const refreshSession = makeFunctionReference<
  "mutation",
  { refreshToken: string },
  { kind: "rotated"; tokens: Tokens } | { kind: "noSession" }
>("auth:refreshSession");
const signOut = makeFunctionReference<"mutation", { refreshToken: string }>("auth:signOut");

export type LoginPrompt = Pick<
  DeviceStart,
  "userCode" | "verificationUri" | "verificationUriComplete"
>;

export type LoginIdentity = {
  user: { name?: string; email?: string };
  organization: { name: string; slug: string; role: string };
};

/** Default prompt: printed to stderr so `--json` output stays clean. */
function printPrompt(prompt: LoginPrompt) {
  process.stderr.write(
    `${[
      "To sign in, open this link and approve the code:",
      "",
      `  ${prompt.verificationUriComplete}`,
      "",
      `  Code: ${prompt.userCode}`,
      "",
      "Waiting for approval…",
    ].join("\n")}\n`,
  );
}

/**
 * Sign in with a device code: show a link and code, wait for the person to
 * approve it in the browser, then store the session.
 */
export async function login(
  overrides: Partial<PublicConfig> = {},
  options: {
    browser?: boolean;
    onPrompt?: (prompt: LoginPrompt) => void;
  } = {},
) {
  const config = await loadPublicConfig(overrides);
  const client = new ConvexHttpClient(config.convexUrl);
  const started = await client.mutation(deviceAuthStart, {
    clientName: `neram CLI on ${hostname()}`.slice(0, 80),
  });
  (options.onPrompt ?? printPrompt)(started);
  if (options.browser !== false) {
    void open(started.verificationUriComplete).catch(() => undefined);
  }

  const deadline = Date.now() + started.expiresIn * 1000;
  let interval = started.interval * 1000;
  let tokens: Tokens | null = null;
  while (!tokens) {
    if (Date.now() > deadline) {
      throw new AgentError("AUTH_FAILED", "The code expired. Run `neram login` again.");
    }
    await sleep(interval);
    let result: DevicePoll;
    try {
      result = await client.mutation(deviceAuthPoll, { deviceCode: started.deviceCode });
    } catch {
      // A dropped request is retried at the next interval.
      continue;
    }
    if (result.status === "slow_down") {
      interval += 5000;
    } else if (result.status === "denied") {
      throw new AgentError("AUTH_FAILED", "Sign-in was denied in the browser.");
    } else if (result.status === "expired") {
      throw new AgentError("AUTH_FAILED", "The code expired. Run `neram login` again.");
    } else if (result.status === "approved") {
      tokens = result;
    }
  }

  const session = sessionFrom(tokens, config);
  await writeConfig(config);
  await clearSession();
  await writeSession(session);
  const identity = await whoAmI(config.convexUrl, session.accessToken);
  return { ...identity, config };
}

async function whoAmI(convexUrl: string, accessToken: string): Promise<LoginIdentity> {
  const client = new ConvexHttpClient(convexUrl);
  client.setAuth(accessToken);
  const me = await client.query(usersMe, {});
  const current = await client.query(organizationsCurrent, {});
  return {
    user: { email: me?.email ?? undefined },
    organization: {
      name: current.organization.name,
      slug: current.organization.slug,
      role: current.membership.role,
    },
  };
}

/** Refresh under the lock, unless another process already did. */
async function refresh(): Promise<Session> {
  return await withRefreshLock(async () => {
    const latest = await readSession();
    if (!latest) {
      throw new AgentError("UNAUTHENTICATED", "Run `neram login` first.");
    }
    if (latest.expiresAt - Date.now() > REFRESH_WINDOW_MS) {
      return latest;
    }
    const client = new ConvexHttpClient(latest.config.convexUrl);
    const result = await client.mutation(refreshSession, {
      refreshToken: latest.refreshToken,
    });
    if (result.kind !== "rotated") {
      throw new AgentError(
        "UNAUTHENTICATED",
        "Your Neram session ended. Run `neram login` to sign in again.",
      );
    }
    const next = sessionFrom(result.tokens, latest.config);
    await writeSession(next);
    return next;
  });
}

/**
 * Load a stored session and hand back a token provider without touching the
 * network. Unlike {@link authClient} this never throws for a missing session —
 * and critically it never refreshes eagerly, so starting a process (e.g. the
 * MCP stdio server) cannot fail over an expired session, a revoked refresh
 * token, or an unreachable deployment. All of those surface at use time on
 * the first token resolution, as UNAUTHENTICATED.
 */
export async function authClientSession(): Promise<
  | {
      session: Session;
      getToken: () => Promise<string>;
      /** The Convex deployment this session's tokens are bound to. */
      convexUrl: string;
    }
  | { session: null; getToken: null; convexUrl: null }
> {
  const stored = await readSession();
  if (!stored) {
    return { session: null, getToken: null, convexUrl: null };
  }
  // Cache the session in the closure so the hot path (token still valid)
  // returns without touching disk, keyring, or the network.
  let current = stored;
  const provider = async () => {
    if (current.expiresAt - Date.now() > REFRESH_WINDOW_MS) {
      return current.accessToken;
    }
    try {
      current = await refresh();
    } catch (error) {
      const err =
        error instanceof AgentError ? error : new AgentError("AUTH_FAILED", String(error));
      if (err.code === "UNAUTHENTICATED") {
        throw err;
      }
      throw new AgentError(
        "UNAUTHENTICATED",
        `Unable to refresh Neram session (${err.code}). Run "neram login" to sign in.`,
        { reason: err.code, message: err.message },
      );
    }
    return current.accessToken;
  };
  return {
    session: stored,
    getToken: provider,
    convexUrl: stored.config.convexUrl,
  };
}

export async function authClient(): Promise<{
  client: NeramApi;
  session: Session;
}> {
  const current = await authClientSession();
  if (!current.session || !current.getToken || !current.convexUrl) {
    throw new AgentError("UNAUTHENTICATED", "Run `neram login` first.");
  }
  return {
    client: createConvexApi(current.convexUrl, current.getToken),
    session: current.session,
  };
}

export async function logout(): Promise<{
  revocation: RevocationResult;
  configRetained: boolean;
}> {
  const session = await readSession();
  // Best-effort sign-out of the session on the server. "skipped" when there's
  // nothing to sign out, "failed" (non-fatal) when the request fails. Local
  // credentials are always cleared below.
  let revocation: RevocationResult = "skipped";
  if (session) {
    try {
      await new ConvexHttpClient(session.config.convexUrl).mutation(signOut, {
        refreshToken: session.refreshToken,
      });
      revocation = "succeeded";
    } catch {
      revocation = "failed";
    }
  }
  await clearSession();
  // Cached public config (config.json) is intentionally kept for the next login.
  return { revocation, configRetained: true };
}
