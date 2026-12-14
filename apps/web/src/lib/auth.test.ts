import { describe, expect, it } from "vite-plus/test";

import { authErrorMessage, DEFAULT_AFTER_AUTH, safeRedirect } from "./auth";

describe("safeRedirect", () => {
  it("keeps paths on this site", () => {
    expect(safeRedirect("/w/acme/tasks")).toBe("/w/acme/tasks");
    expect(safeRedirect("/invite?token=abc")).toBe("/invite?token=abc");
  });

  it("drops anything that could leave the site", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      String.raw`/\evil.example`,
      "javascript:alert(1)",
      "w/acme",
      "/w\n",
      undefined,
      42,
    ]) {
      expect(safeRedirect(value)).toBe(DEFAULT_AFTER_AUTH);
    }
  });
});

describe("authErrorMessage", () => {
  it("explains rate limits with their wait", () => {
    expect(authErrorMessage({ error: "RATE_LIMITED", retryAfterMs: 1500 })).toBe(
      "Too many attempts. Try again in 2 seconds.",
    );
  });

  it("falls back for unknown errors", () => {
    expect(authErrorMessage({ error: "OTHER_ERROR" })).toBe("Something went wrong. Try again.");
  });
});
