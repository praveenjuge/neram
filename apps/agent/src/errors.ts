import { ConvexError } from "convex/values";
import { ZodError } from "zod";

export class AgentError extends Error {
  readonly code: string;
  // oxlint-disable-next-line quality/no-unsafe-dictionary-type -- free-form error context (zod issues, Convex error data, ambiguous matches), only ever serialized to JSON
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, details?: AgentError["details"]) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export function toAgentError(error: unknown) {
  if (error instanceof AgentError) {
    return error;
  }
  if (error instanceof ZodError) {
    return new AgentError("VALIDATION", error.issues[0]?.message ?? "Invalid input.", {
      issues: error.issues,
    });
  }
  if (
    error instanceof ConvexError ||
    (typeof error === "object" &&
      error !== null &&
      "data" in error &&
      typeof error.data === "object")
  ) {
    const data: unknown = error.data;
    if (typeof data === "object" && data && "code" in data && "message" in data) {
      const { code, message, ...details } = data;
      return new AgentError(
        String(code),
        String(message),
        Object.keys(details).length > 0 ? details : undefined,
      );
    }
  }
  const message = error instanceof Error ? error.message : "Unexpected error.";
  return new AgentError("INTERNAL", message);
}
