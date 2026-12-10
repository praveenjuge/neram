import { Link, useNavigate } from "@tanstack/react-router"
import { useConvexAuth } from "convex/react"
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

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

const MAIL_APPS = [
  { label: "Open Gmail", href: "https://mail.google.com/mail/u/0/#inbox" },
  { label: "Open Outlook", href: "https://outlook.live.com/mail/0/" },
]

/** Shown after an email with a link was sent. */
export function CheckEmail({
  email,
  what,
  onBack,
  onResend,
}: {
  email: string
  what: string
  onBack: () => void
  /** Sends the email again; offered after a short wait. */
  onResend?: () => Promise<void>
}) {
  const [wait, setWait] = useState(30)
  const [resending, setResending] = useState(false)
  useEffect(() => {
    if (wait <= 0) return
    const id = setTimeout(() => setWait((value) => value - 1), 1000)
    return () => clearTimeout(id)
  }, [wait])

  return (
    <AuthCard
      description={
        <>
          We sent {what} to <span className="text-foreground">{email}</span>.
          Open it in this browser to continue.
        </>
      }
      footer={
        <button
          className="text-foreground underline-offset-4 hover:underline"
          onClick={onBack}
          type="button"
        >
          Use a different email
        </button>
      }
      title="Check your email"
    >
      <div className="grid gap-2">
        <div className="grid grid-cols-2 gap-2">
          {MAIL_APPS.map((app) => (
            <Button asChild key={app.label} variant="outline">
              <a href={app.href} rel="noreferrer" target="_blank">
                {app.label}
              </a>
            </Button>
          ))}
        </div>
        {onResend ? (
          <Button
            disabled={wait > 0 || resending}
            onClick={() => {
              setResending(true)
              void onResend().finally(() => {
                setResending(false)
                setWait(30)
              })
            }}
            variant="ghost"
          >
            {resending
              ? "Sending…"
              : wait > 0
                ? `Resend in ${wait}s`
                : "Resend the email"}
          </Button>
        ) : null}
      </div>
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
