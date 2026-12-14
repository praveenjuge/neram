export type ErrorData = {
  code?: string;
  message?: string;
  latestValue?: string;
  unfinishedCount?: number;
};

export function dataFromError(error: unknown): ErrorData | null {
  if (typeof error !== "object" || error === null || !("data" in error)) {
    return null;
  }
  const { data } = error;
  if (typeof data !== "object" || data === null) {
    return null;
  }
  return {
    code: "code" in data && typeof data.code === "string" ? data.code : undefined,
    message: "message" in data && typeof data.message === "string" ? data.message : undefined,
    latestValue:
      "latestValue" in data && typeof data.latestValue === "string" ? data.latestValue : undefined,
    unfinishedCount:
      "unfinishedCount" in data && typeof data.unfinishedCount === "number"
        ? data.unfinishedCount
        : undefined,
  };
}

export function messageFromError(error: unknown, fallback: string) {
  const message = dataFromError(error)?.message;
  if (message) {
    return message;
  }
  return fallback;
}
