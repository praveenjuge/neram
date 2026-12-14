import { cn } from "@/lib/utils";
import { LoaderCircleIcon as Loader2Icon } from "vadivam-react";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin appear-late", className)}
      {...props}
    />
  );
}

export { Spinner };
