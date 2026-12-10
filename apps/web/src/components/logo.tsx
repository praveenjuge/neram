import { cn } from "@/lib/utils"

/** The mark: a plain checkmark on brand lime. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={cn("size-6 shrink-0", className)}
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect fill="#8ff044" height="512" rx="116" width="512" />
      <path
        d="M146 263L223 340L366 172"
        fill="none"
        stroke="#244515"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="42"
      />
    </svg>
  )
}

/** Mark plus the Sora wordmark, for headers and nav. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span
        className="font-wordmark text-[1.0625rem] font-bold tracking-tight"
      >
        Neram
      </span>
    </span>
  )
}
