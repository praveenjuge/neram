import { Link, useNavigate } from "@tanstack/react-router"
import { useConvexAuth } from "convex/react"
import { MailCheck } from "lucide-react"
import { type ReactNode, useEffect, useEffectEvent, useRef } from "react"

import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/** The centered card every sign-in page uses. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
}) {
  return (
    <main className="grid min-h-svh place-items-center bg-muted/30 p-6">
      <div className="grid w-full max-w-sm gap-6">
        <Link aria-label="Neram home" className="justify-self-center" to="/">
          <Logo />
        </Link>
        <div className="grid gap-5 rounded-3xl border bg-background p-6 shadow-sm">
          <div className="grid gap-1.5">
            <h1 className="text-lg font-semibold">{title}</h1>
            {description ? (
              <p className="text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {children}
        </div>
        {footer ? (
          <div className="text-center text-sm text-muted-foreground">
            {footer}
          </div>
        ) : null}
      </div>
    </main>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="text-sm text-destructive" role="alert">
      {message}
    </p>
  )
}

export function AuthSpinner() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <Spinner className="size-6 text-muted-foreground" />
    </main>
  )
}

/** Shown after an email with a link was sent. */
export function CheckEmail({
  email,
  what,
  onBack,
}: {
  email: string
  what: string
  onBack: () => void
}) {
  return (
    <AuthCard
      description={
        <>
          We sent {what} to <span className="text-foreground">{email}</span>.
          Open it in this browser to continue.
        </>
      }
      title="Check your email"
    >
      <MailCheck className="size-8 text-muted-foreground" />
      <Button onClick={onBack} type="button" variant="outline">
        Use a different email
      </Button>
    </AuthCard>
  )
}

/**
 * Once a session exists, leave for `destination`. Pages that sign people in
 * rely on this instead of navigating themselves.
 */
export function useRedirectWhenSignedIn(
  destination: string,
  onLeave?: () => void
) {
  const { isAuthenticated } = useConvexAuth()
  const navigate = useNavigate()
  const left = useRef(false)
  const leave = useEffectEvent(() => {
    onLeave?.()
    void navigate({ href: destination, replace: true })
  })
  useEffect(() => {
    if (!isAuthenticated || left.current) return
    left.current = true
    leave()
  }, [isAuthenticated])
  return isAuthenticated
}
