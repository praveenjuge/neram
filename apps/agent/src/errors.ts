import { ConvexError } from "convex/values";
import { ZodError, z } from "zod";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | Array<JsonValue>
  | { [key: string]: JsonValue };

export type AgentErrorDetails =
  | { issues: Array<z.core.$ZodIssue> }
  | { [field: string]: JsonValue };

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const convexErrorDataSchema = z
  .object({ code: z.string(), message: z.string() })
  .catchall(jsonValueSchema);

export class AgentError extends Error {
  readonly code: string;
  readonly details?: AgentErrorDetails;

  constructor(code: string, message: string, details?: AgentErrorDetails) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function hasData(error: unknown): error is { data: unknown } {
  return typeof error === "object" && error !== null && "data" in error;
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
  if (error instanceof ConvexError || hasData(error)) {
    const parsed = convexErrorDataSchema.safeParse(error.data);
    if (parsed.success) {
      const { code, message, ...details } = parsed.data;
      return new AgentError(code, message, Object.keys(details).length > 0 ? details : undefined);
    }
  }
  const message = error instanceof Error ? error.message : "Unexpected error.";
  return new AgentError("INTERNAL", message);
}
