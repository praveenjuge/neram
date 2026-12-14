import { Spinner } from "@/components/ui/spinner";

function Bar({ className }: { className: string }) {
  return <div aria-hidden="true" className={`appear-late rounded-xl bg-muted ${className}`} />;
}

export function AppShellSkeleton() {
  return (
    <div aria-label="Loading" className="flex min-h-svh w-full" role="status">
      <div className="shell-sidebar w-52 shrink-0 flex-col gap-2 overflow-hidden bg-sidebar p-2">
        <Bar className="h-10 w-full" />
        <div className="mt-2 grid gap-1">
          <Bar className="h-8 w-full" />
          <Bar className="h-8 w-full" />
          <Bar className="h-8 w-full" />
        </div>
      </div>
      <div className="shell-content mx-auto w-full max-w-7xl content-start gap-5 p-5">
        <Bar className="h-6 w-40" />
        <div className="grid gap-2">
          <Bar className="h-12 w-full" />
          <Bar className="h-12 w-full" />
          <Bar className="h-12 w-full" />
        </div>
      </div>
      <div className="grid flex-1 place-items-center [[data-shell=workspace]_&]:hidden">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    </div>
  );
}
