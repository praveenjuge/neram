/** Shown while a page's code loads: the page's outline, not a spinner. */
export function OfflineAwareLoading() {
  return (
    <div
      aria-label="Loading"
      className="mx-auto grid w-full max-w-7xl content-start gap-5 p-5"
      role="status"
    >
      <div className="h-6 w-40 animate-pulse rounded bg-muted" />
      <div className="grid gap-0 divide-y rounded-lg border">
        {[0, 1, 2, 3].map((row) => (
          <div className="flex items-center gap-3 px-4 py-3" key={row}>
            <div className="size-4 animate-pulse rounded bg-muted" />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
