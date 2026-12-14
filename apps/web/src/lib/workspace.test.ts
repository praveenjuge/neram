import { describe, expect, it } from "vite-plus/test";

import { workspaceGateState, workspaceHref } from "./workspace";

const acme = { organizationId: "org_acme", slug: "acme", active: false };
const beta = { organizationId: "ws_beta", slug: "beta", active: true };

describe("workspaceGateState", () => {
  it("waits for the list", () => {
    expect(workspaceGateState(undefined, "acme", null)).toEqual({
      kind: "loading",
    });
  });

  it("reports a workspace the person isn't in", () => {
    expect(workspaceGateState([beta], "acme", null)).toEqual({
      kind: "missing",
    });
  });

  it("opens the workspace once, then asks before switching back", () => {
    expect(workspaceGateState([acme, beta], "acme", null)).toEqual({
      kind: "activate",
      organizationId: "org_acme",
    });
    expect(workspaceGateState([{ ...acme, active: true }], "acme", "org_acme")).toEqual({
      kind: "ready",
      organizationId: "org_acme",
    });
    expect(workspaceGateState([acme, beta], "acme", "org_acme")).toEqual({
      kind: "switched",
      organizationId: "org_acme",
    });
  });
});

describe("workspaceHref", () => {
  it("rejects slugs that aren't slugs", () => {
    expect(workspaceHref("acme")).toBe("/w/acme/tasks");
    expect(workspaceHref("../evil")).toBe("/");
  });
});
