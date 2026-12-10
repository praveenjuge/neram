import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useMutation } from "convex/react"
import { useQuery } from "convex-helpers/react/cache"
import { CircleCheck, CircleX } from "lucide-react"
import { type FormEvent, useEffect, useState } from "react"

import { api } from "@neram/convex/api"
import { Protected } from "@/components/app-shell"
import { AuthCard, AuthSpinner, FormError } from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { messageFromError } from "@/lib/errors"

export const Route = createFileRoute("/_app/device")({
  validateSearch: (search: Record<string, unknown>) => ({
    code: typeof search.code === "string" ? search.code : "",
  }),
  head: () => ({ meta: [{ title: "Sign in a device — Neram" }] }),
  component: DevicePage,
})

const linkClass = "text-foreground underline-offset-4 hover:underline"

type Outcome = "approved" | "denied"

/**
 * Where the Neram apps listen when a sign-in they started is done. The link
 * carries no secret: the app collects its session with its own device code.
 */
function appReturnUrl(outcome: Outcome) {
  return `neram://auth?status=${outcome}`
}

function DevicePage() {
  return (
    <Protected>
      <DeviceApproval />
    </Protected>
  )
}

function DeviceApproval() {
  const { code } = Route.useSearch()
  const [outcome, setOutcome] = useState<{
    outcome: Outcome
    returnToApp: boolean
  } | null>(null)
  const request = useQuery(
    api.deviceAuth.lookup,
    code && !outcome ? { userCode: code } : "skip"
  )

  if (outcome?.returnToApp) return <ReturnToApp outcome={outcome.outcome} />
  if (outcome?.outcome === "approved") {
    return (
      <AuthCard
        description="Go back to your terminal. The CLI finishes signing in on its own."
        title="Device signed in"
      >
        <CircleCheck className="size-8 text-primary" />
      </AuthCard>
    )
  }
  if (outcome?.outcome === "denied") {
    return (
      <AuthCard
        description="The CLI won’t get access. You can close this tab."
        title="Request denied"
      >
        <CircleX className="size-8 text-muted-foreground" />
      </AuthCard>
    )
  }
  if (!code) return <CodeForm />
  if (request === undefined) return <AuthSpinner />
  if (request === null) {
    return (
      <CodeForm error="No sign-in request has this code. Check it and try again." />
    )
  }
  if (request.status !== "pending") {
    const retry = request.returnToApp
      ? "Go back to the app and sign in again."
      : "Run `neram login` again."
    return (
      <CodeForm
        error={
          request.status === "expired"
            ? `This code has expired. ${retry}`
            : `This code was already used. ${retry}`
        }
      />
    )
  }
  return (
    <ApproveRequest
      clientName={request.clientName}
      onDone={(done) =>
        setOutcome({ outcome: done, returnToApp: request.returnToApp })
      }
      returnToApp={request.returnToApp}
      userCode={request.userCode}
    />
  )
}

/** Hands the browser sheet back to the Neram app that opened it. */
function ReturnToApp({ outcome }: { outcome: Outcome }) {
  const href = appReturnUrl(outcome)
  useEffect(() => {
    window.location.assign(href)
  }, [href])
  return (
    <AuthCard
      description={
        outcome === "approved"
          ? "You’re signed in. Neram opens on its own."
          : "The app won’t get access."
      }
      title={outcome === "approved" ? "Signed in" : "Request denied"}
    >
      {outcome === "approved" ? (
        <CircleCheck className="size-8 text-primary" />
      ) : (
        <CircleX className="size-8 text-muted-foreground" />
      )}
      <Button asChild>
        <a href={href}>Open Neram</a>
      </Button>
    </AuthCard>
  )
}

function CodeForm({ error }: { error?: string }) {
  const navigate = useNavigate()
  const [value, setValue] = useState("")

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void navigate({ to: "/device", search: { code: value.trim() } })
  }

  return (
    <AuthCard
      description="Enter the code your terminal shows after `neram login`."
      title="Sign in a device"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="device-code">Code</Label>
          <Input
            autoCapitalize="characters"
            autoComplete="off"
            autoFocus
            className="font-mono tracking-widest uppercase"
            id="device-code"
            maxLength={12}
            onChange={(event) => setValue(event.target.value)}
            placeholder="BCDF-GHJK"
            required
            value={value}
          />
        </div>
        <FormError message={error ?? null} />
        <Button disabled={!value.trim()} type="submit">
          Continue
        </Button>
      </form>
    </AuthCard>
  )
}

function ApproveRequest({
  userCode,
  clientName,
  returnToApp,
  onDone,
}: {
  userCode: string
  clientName: string
  returnToApp: boolean
  onDone: (outcome: Outcome) => void
}) {
  const workspaces = useQuery(api.workspaces.listMine)
  const approve = useMutation(api.deviceAuth.approve)
  const deny = useMutation(api.deviceAuth.deny)
  const [chosen, setChosen] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (workspaces === undefined) return <AuthSpinner />
  if (workspaces.length === 0) {
    return (
      <AuthCard
        description={
          returnToApp
            ? "Neram works inside a workspace. Create one, then sign in to the app again."
            : "The CLI works inside a workspace. Create one, then run `neram login` again."
        }
        footer={
          <Link className={linkClass} to="/w">
            Create a workspace
          </Link>
        }
        title="You have no workspace yet"
      />
    )
  }
  const organizationId =
    chosen ??
    workspaces.find((workspace) => workspace.active)?.organizationId ??
    workspaces[0].organizationId

  async function run(action: Outcome) {
    setWorking(true)
    setError(null)
    try {
      if (action === "approved") {
        await approve({ userCode, organizationId })
      } else {
        await deny({ userCode })
      }
      onDone(action)
    } catch (reason) {
      setError(messageFromError(reason, "Something went wrong. Try again."))
      setWorking(false)
    }
  }

  return (
    <AuthCard
      description={
        returnToApp
          ? "Only approve this if you just started signing in from the Neram app."
          : "Only continue if you just ran `neram login` and your terminal shows this code."
      }
      title={`Sign in to ${clientName}?`}
    >
      {returnToApp ? null : (
        <div className="rounded-2xl bg-muted px-4 py-3 text-center font-mono text-lg tracking-widest">
          {userCode}
        </div>
      )}
      {workspaces.length > 1 ? (
        <div className="grid gap-2">
          <Label htmlFor="device-workspace">Workspace</Label>
          <Select onValueChange={setChosen} value={organizationId}>
            <SelectTrigger className="w-full" id="device-workspace">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {workspaces.map((workspace) => (
                <SelectItem
                  key={workspace.organizationId}
                  value={workspace.organizationId}
                >
                  {workspace.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {returnToApp
              ? "The app opens here. You can switch workspaces in the app."
              : "The CLI and your agents work here. Switch later with `neram workspace switch`."}
          </p>
        </div>
      ) : null}
      <FormError message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button
          disabled={working}
          onClick={() => void run("denied")}
          variant="outline"
        >
          Deny
        </Button>
        <Button disabled={working} onClick={() => void run("approved")}>
          Approve
        </Button>
      </div>
    </AuthCard>
  )
}
