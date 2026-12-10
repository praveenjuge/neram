import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, test, vi } from "vitest"

import {
  isConvexAuthToken,
  requireOrganizationClaims,
  requireWorkspaceToken,
} from "../src/session.js"

// readSession() falls back to ~/.config/neram/credentials.json when the OS
// keyring is unavailable; force that path so tests are deterministic and never
// touch a real keyring or a real saved session.
vi.mock("@napi-rs/keyring", () => ({
  Entry: class {
    getPassword() {
      throw new Error("no keyring in tests")
    }
    setPassword() {
      throw new Error("no keyring in tests")
    }
    deletePassword() {
      throw new Error("no keyring in tests")
    }
  },
}))

afterEach(() => {
  vi.doUnmock("convex/browser")
})

function token(payload: Record<string, unknown>) {
  return `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`
}

const convexAuthToken = (exp: number) =>
  token({
    iss: "https://example.convex.cloud/components/auth",
    sub: "session_1",
    aud: "convex",
    exp,
  })

test("Clerk OAuth tokens still require the selected Organization id", () => {
  expect(
    requireOrganizationClaims(
      token({
        sub: "user_1",
        org_id: "org_1",
        org_slug: "acme",
        org_role: "org:member",
      })
    )
  ).toMatchObject({
    org_id: "org_1",
  })
  for (const payload of [
    { sub: "user_1" },
    { sub: "user_1", org_id: null },
    { sub: "user_1", org_id: "" },
  ]) {
    expect(() => requireOrganizationClaims(token(payload))).toThrow(
      "Choose a Neram workspace"
    )
  }
})

test("Convex Auth tokens pass without Organization claims", () => {
  const accessToken = convexAuthToken(1)
  expect(isConvexAuthToken(accessToken)).toBe(true)
  expect(requireWorkspaceToken(accessToken)).toMatchObject({
    sub: "session_1",
  })
  expect(
    isConvexAuthToken(token({ iss: "https://clerk.example", sub: "u" }))
  ).toBe(false)
  expect(() =>
    requireWorkspaceToken(token({ iss: "https://clerk.example", sub: "u" }))
  ).toThrow("Choose a Neram workspace")
})

async function withFakeHome(fn: (home: string) => Promise<void>) {
  const home = mkdtempSync(join(tmpdir(), "neram-auth-test-"))
  const previous = process.env.HOME
  process.env.HOME = home
  try {
    await fn(home)
  } finally {
    process.env.HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
}

function writeCredentials(home: string, value: unknown) {
  const dir = join(home, ".config", "neram")
  mkdirSync(dir, { recursive: true })
  const file = join(dir, "credentials.json")
  writeFileSync(file, JSON.stringify(value), { mode: 0o600 })
  return file
}

function storedSession(convexUrl: string, expiresAt: number) {
  return {
    version: 2,
    accessToken: convexAuthToken(Math.floor(expiresAt / 1000)),
    refreshToken: "rt_1",
    expiresAt,
    refreshTokenExpiresAt: Date.now() + 86_400_000,
    config: { convexUrl },
  }
}

test("authClientSession never refreshes (or touches the network) at startup", async () => {
  await withFakeHome(async (home) => {
    // Expired, and the deployment is unreachable: a refresh would fail fast.
    writeCredentials(
      home,
      storedSession("http://127.0.0.1:1", Date.now() - 60_000)
    )
    vi.resetModules()
    const { authClientSession } = await import("../src/auth.js")
    const started = await authClientSession()
    expect(started.session).not.toBeNull()
    expect(started.convexUrl).toBe("http://127.0.0.1:1")
    expect(started.getToken).toBeTypeOf("function")
    // The first token request fails with a structured UNAUTHENTICATED error.
    // (assert on the code property: after vi.resetModules() the dynamically
    // imported module carries a distinct AgentError class identity)
    const err = await started.getToken!().then(
      () => null,
      (e: unknown) => e
    )
    expect((err as { code?: string }).code).toBe("UNAUTHENTICATED")
  })
})

test("sessions from CLIs before 0.5 ask for a new login", async () => {
  await withFakeHome(async (home) => {
    writeCredentials(home, {
      idToken: token({ sub: "user_1", org_id: "org_1" }),
      refreshToken: "rt_1",
      expiresAt: Date.now() + 60_000,
      config: {
        convexUrl: "https://example.convex.cloud",
        clerkFrontendApiUrl: "https://clerk.example",
        oauthClientId: "test",
      },
    })
    vi.resetModules()
    const { authClientSession } = await import("../src/auth.js")
    expect((await authClientSession()).session).toBeNull()
  })
})

test("an expiring access token is refreshed once and the session is rotated", async () => {
  const nextExp = Math.floor(Date.now() / 1000) + 60
  const mutation = vi.fn(async () => ({
    kind: "rotated",
    tokens: {
      accessToken: convexAuthToken(nextExp),
      refreshToken: "rt_2",
      refreshTokenExpiresAt: Date.now() + 86_400_000,
      userId: "user_1",
    },
  }))
  vi.doMock("convex/browser", () => ({
    ConvexHttpClient: class {
      mutation = mutation
      query = vi.fn()
      setAuth = vi.fn()
    },
  }))
  await withFakeHome(async (home) => {
    const file = writeCredentials(
      home,
      storedSession("https://example.convex.cloud", Date.now() + 1_000)
    )
    vi.resetModules()
    const { authClientSession } = await import("../src/auth.js")
    const started = await authClientSession()
    const [first, second] = await Promise.all([
      started.getToken!(),
      started.getToken!(),
    ])
    expect(first).toBe(convexAuthToken(nextExp))
    expect(second).toBe(first)
    expect(mutation).toHaveBeenCalledTimes(1)
    expect(mutation).toHaveBeenCalledWith(expect.anything(), {
      refreshToken: "rt_1",
    })
    const saved = JSON.parse(readFileSync(file, "utf8"))
    expect(saved).toMatchObject({ version: 2, refreshToken: "rt_2" })
    expect(saved.expiresAt).toBe(nextExp * 1000)
  })
})

test("a session in the credentials file wins over a stale keyring entry", async () => {
  vi.doMock("@napi-rs/keyring", () => ({
    Entry: class {
      getPassword() {
        return JSON.stringify(
          storedSession("https://stale.convex.cloud", Date.now() + 600_000)
        )
      }
      setPassword() {}
      deletePassword() {}
    },
  }))
  await withFakeHome(async (home) => {
    writeCredentials(
      home,
      storedSession("https://example.convex.cloud", Date.now() + 600_000)
    )
    vi.resetModules()
    const { authClientSession } = await import("../src/auth.js")
    expect((await authClientSession()).convexUrl).toBe(
      "https://example.convex.cloud"
    )
  })
  vi.doUnmock("@napi-rs/keyring")
})
