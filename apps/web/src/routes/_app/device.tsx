import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useMutation } from "convex/react"
import { useQuery } from "convex-helpers/react/cache"
import { CircleCheck, CircleX, Terminal } from "lucide-react"
import { type FormEvent, useState } from "react"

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

function DevicePage() {
  return (
    <Protected>
      <DeviceApproval />
    </Protected>
  )
}

function DeviceApproval() {
  const { code } = Route.useSearch()
  const [outcome, setOutcome] = useState<"approved" | "denied" | null>(null)
  const request = useQuery(
    api.deviceAuth.lookup,
    code && !outcome ? { userCode: code } : "skip"
  )

  if (outcome === "approved") {
    return (
      <AuthCard
        description="Go back to your terminal. The CLI finishes signing in on its own."
        title="Device signed in"
      >
        <CircleCheck className="size-8 text-primary" />
      </AuthCard>
    )
  }
  if (outcome === "denied") {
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
    return (
      <CodeForm
        error={
          request.status === "expired"
            ? "This code has expired. Run `neram login` again."
            : "This code was already used. Run `neram login` again."
        }
      />
    )
  }
  return (
    <ApproveRequest
      clientName={request.clientName}
      onDone={setOutcome}
      userCode={request.userCode}
    />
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
  onDone,
}: {
  userCode: string
  clientName: string
  onDone: (outcome: "approved" | "denied") => void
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
        description="The CLI works inside a workspace. Create one, then run `neram login` again."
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

  async function run(action: "approve" | "deny") {
    setWorking(true)
    setError(null)
    try {
      if (action === "approve") {
        await approve({ userCode, organizationId })
        onDone("approved")
      } else {
        await deny({ userCode })
        onDone("denied")
      }
    } catch (reason) {
      setError(messageFromError(reason, "Something went wrong. Try again."))
      setWorking(false)
    }
  }

  return (
    <AuthCard
      description="Only continue if you just ran `neram login` and your terminal shows this code."
      title={`Sign in to ${clientName}?`}
    >
      <div className="flex items-center gap-3 rounded-2xl bg-muted px-4 py-3">
        <Terminal className="size-5 text-muted-foreground" />
        <span className="font-mono text-lg tracking-widest">{userCode}</span>
      </div>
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
          The CLI and your agents work here. Switch later with `neram workspace
          switch`.
        </p>
      </div>
      <FormError message={error} />
      <Button disabled={working} onClick={() => void run("approve")}>
        Approve
      </Button>
      <Button
        disabled={working}
        onClick={() => void run("deny")}
        variant="ghost"
      >
        Deny
      </Button>
    </AuthCard>
  )
}
