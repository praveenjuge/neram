import { describe, expect, test } from "vitest"

import { needsClerk } from "./clerk-scope"

describe("needsClerk", () => {
  test("covers workspace pages and server functions", () => {
    expect(needsClerk("/w")).toBe(true)
    expect(needsClerk("/w/")).toBe(true)
    expect(needsClerk("/w/acme/dashboard")).toBe(true)
    expect(needsClerk("/_serverFn/abc123")).toBe(true)
  })

  test("matches paths case-insensitively, like the router", () => {
    expect(needsClerk("/W")).toBe(true)
    expect(needsClerk("/W/acme/tasks")).toBe(true)
  })

  test("leaves public and bearer-token routes alone", () => {
    for (const path of [
      "/",
      "/mcp",
      "/api/agent-config",
      "/api/search",
      "/.well-known/neram-agent.json",
      "/docs/cli",
      "/workspace",
    ]) {
      expect(needsClerk(path)).toBe(false)
    }
  })
})
