import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useAuthActions } from "@convex-dev/auth/react"
import { useMutation } from "convex/react"
import { clearSavedQueries, useQuery } from "@/lib/query"
import type { FunctionReturnType } from "convex/server"
import { Send, Trash as Trash2, X } from "vadivam-react"
import { type FormEvent, type ReactNode, useState } from "react"
import { toast } from "sonner"

import { api } from "@neram/convex/api"
import type { Id } from "@neram/convex/data-model"
import { FormError } from "@/components/auth-card"
import { DashboardSkeleton } from "@/components/route-skeleton"
import { Badge } from "@/components/ui/badge"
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
import { UserAvatar } from "@/components/user-avatar"
import { messageFromError } from "@/lib/errors"
import { useOrganizationMembers } from "@/lib/use-organization-members"

export const Route = createFileRoute("/_app/w/$organizationSlug/settings")({
  head: () => ({ meta: [{ title: "Members and settings — Neram" }] }),
  component: SettingsPage,
})

type Role = "org:admin" | "org:member"
type Current = FunctionReturnType<typeof api.organizations.current>

const roleLabels: Record<Role, string> = {
  "org:admin": "Admin",
  "org:member": "Member",
}

/** A section's anchor id, from its title: "Workspace name" -> "workspace-name". */
const sectionId = (title: string) => title.toLowerCase().replace(/\s+/g, "-")

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section
      className="grid scroll-mt-4 gap-4 rounded-2xl border p-5"
      id={sectionId(title)}
    >
      <div className="grid gap-1">
        <h2 className="font-medium">{title}</h2>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  )
}

function SettingsPage() {
  const current = useQuery(api.organizations.current)
  if (current === undefined) {
    return (
      <section className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,48rem)] gap-5 p-5">
        <DashboardSkeleton />
      </section>
    )
  }
  const isAdmin = current.membership.role === "org:admin"
  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,48rem)] gap-5 p-5">
      <div className="grid gap-1">
        <h1 className="font-heading text-lg font-medium">
          Members and settings
        </h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? "Invite people, change roles and manage this workspace."
            : "See who works in this workspace."}
        </p>
      </div>
      <nav
        aria-label="Settings sections"
        className="flex flex-wrap gap-1 text-sm"
      >
        {(isAdmin
          ? [
              "Workspace name",
              "Invite people",
              "Members",
              "Leave workspace",
              "Delete workspace",
              "Delete account",
            ]
          : ["Members", "Leave workspace", "Delete account"]
        ).map((title) => (
          <a
            className="rounded-full px-2.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            href={`#${sectionId(title)}`}
            key={title}
          >
            {title}
          </a>
        ))}
      </nav>
      {isAdmin ? <RenameWorkspace name={current.organization.name} /> : null}
      {isAdmin ? <InviteMembers /> : null}
      <Members current={current} />
      <LeaveWorkspace />
      {isAdmin ? <DeleteWorkspace current={current} /> : null}
      <DeleteAccount />
    </section>
  )
}

function RenameWorkspace({ name: initialName }: { name: string }) {
  const rename = useMutation(api.workspaces.rename)
  const [name, setName] = useState(initialName)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      await rename({ name: name.trim() })
      toast.success("Workspace renamed.")
    } catch (reason) {
      setError(messageFromError(reason, "Could not rename the workspace."))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Section title="Workspace name">
      <form className="flex flex-wrap items-start gap-3" onSubmit={onSubmit}>
        <Input
          aria-label="Workspace name"
          className="max-w-sm flex-1"
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
        <Button
          disabled={working || !name.trim() || name.trim() === initialName}
          type="submit"
          variant="outline"
        >
          {working ? "Saving…" : "Save"}
        </Button>
      </form>
      <FormError message={error} />
    </Section>
  )
}

function RoleSelect({
  value,
  onChange,
  disabled,
  label,
}: {
  value: Role
  onChange: (role: Role) => void
  disabled?: boolean
  label: string
}) {
  return (
    <Select
      disabled={disabled}
      onValueChange={(next) => onChange(next as Role)}
      value={value}
    >
      <SelectTrigger aria-label={label} className="w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="org:member">Member</SelectItem>
        <SelectItem value="org:admin">Admin</SelectItem>
      </SelectContent>
    </Select>
  )
}

function InviteMembers() {
  const invite = useMutation(api.workspaces.invite)
  const revoke = useMutation(api.workspaces.revokeInvitation)
  const invitations = useQuery(api.workspaces.invitations)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<Role>("org:member")
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Several addresses can go in at once, separated by commas, spaces or
  // new lines.
  const addresses = [
    ...new Set(
      email
        .split(/[\s,;]+/)
        .map((address) => address.trim())
        .filter(Boolean)
    ),
  ]

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    const failed: string[] = []
    const errors: string[] = []
    for (const address of addresses) {
      try {
        await invite({ email: address, role })
      } catch (reason) {
        failed.push(address)
        errors.push(
          `${address}: ${messageFromError(reason, "Could not send the invitation.")}`
        )
      }
    }
    const sent = addresses.length - failed.length
    if (sent > 0) {
      toast.success(
        sent === 1 && addresses.length === 1
          ? `Invitation sent to ${addresses[0]}.`
          : `${sent} invitation${sent === 1 ? "" : "s"} sent.`
      )
    }
    setEmail(failed.join(", "))
    setError(errors.length ? errors.join(" ") : null)
    setWorking(false)
  }

  async function onResend(address: string, inviteRole: Role) {
    try {
      // A new invitation replaces the pending one and sends a fresh email.
      await invite({ email: address, role: inviteRole })
      toast.success(`Sent the invitation to ${address} again.`)
    } catch (reason) {
      toast.error(messageFromError(reason, "Could not resend the invitation."))
    }
  }

  async function onRevoke(invitationId: Id<"workspaceInvitations">) {
    try {
      await revoke({ invitationId })
      toast.success("Invitation withdrawn.")
    } catch (reason) {
      toast.error(
        messageFromError(reason, "Could not withdraw the invitation.")
      )
    }
  }

  return (
    <Section
      description="They get an email with a link that works for 7 days."
      title="Invite people"
    >
      <form className="flex flex-wrap items-end gap-3" onSubmit={onSubmit}>
        <div className="grid min-w-56 flex-1 gap-2">
          <Label htmlFor="invite-email">Email addresses</Label>
          <Input
            autoComplete="off"
            id="invite-email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com, other@example.com"
            required
            type="text"
            value={email}
          />
        </div>
        <RoleSelect
          label="Role for the invitation"
          onChange={setRole}
          value={role}
        />
        <Button disabled={working || addresses.length === 0} type="submit">
          <Send />{" "}
          {working
            ? "Sending…"
            : addresses.length > 1
              ? `Send ${addresses.length} invites`
              : "Send invite"}
        </Button>
      </form>
      <FormError message={error} />
      {invitations && invitations.length > 0 ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Pending invitations</h3>
          <ul className="divide-y rounded-xl border">
            {invitations.map((invitation) => (
              <li
                className="flex items-center gap-3 px-3 py-2"
                key={invitation._id}
              >
                <span className="min-w-0 flex-1 truncate text-sm">
                  {invitation.email}
                </span>
                <Badge variant="secondary">{roleLabels[invitation.role]}</Badge>
                <Button
                  onClick={() =>
                    void onResend(invitation.email, invitation.role)
                  }
                  size="sm"
                  variant="ghost"
                >
                  Resend
                </Button>
                <Button
                  aria-label={`Withdraw the invitation for ${invitation.email}`}
                  onClick={() => void onRevoke(invitation._id)}
                  size="icon-sm"
                  variant="ghost"
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Section>
  )
}

function Members({ current }: { current: Current }) {
  const { members, loading } = useOrganizationMembers()
  const updateRole = useMutation(api.workspaces.updateRole)
  const removeMember = useMutation(api.workspaces.removeMember)
  const isAdmin = current.membership.role === "org:admin"
  const me = current.membership.userId

  async function onRoleChange(userId: string, role: Role) {
    try {
      await updateRole({ userId, role })
      toast.success("Role changed.")
    } catch (reason) {
      toast.error(messageFromError(reason, "Could not change the role."))
    }
  }

  async function onRemove(userId: string, name: string) {
    if (!window.confirm(`Remove ${name} from this workspace?`)) return
    try {
      await removeMember({ userId })
      toast.success(`${name} was removed.`)
    } catch (reason) {
      toast.error(messageFromError(reason, "Could not remove the member."))
    }
  }

  return (
    <Section title="Members">
      {loading && members.length === 0 ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {members.map((member) => (
            <li className="flex items-center gap-3 px-3 py-2" key={member._id}>
              <UserAvatar
                className="size-8 text-xs"
                name={member.displayName}
              />
              <div className="grid min-w-0 flex-1">
                <span className="truncate text-sm font-medium">
                  {member.displayName}
                  {member.userId === me ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      (you)
                    </span>
                  ) : null}
                </span>
              </div>
              {isAdmin ? (
                <RoleSelect
                  label={`Role for ${member.displayName}`}
                  onChange={(role) => void onRoleChange(member.userId, role)}
                  value={member.role}
                />
              ) : (
                <Badge variant="secondary">{roleLabels[member.role]}</Badge>
              )}
              {isAdmin && member.userId !== me ? (
                <Button
                  aria-label={`Remove ${member.displayName}`}
                  onClick={() =>
                    void onRemove(member.userId, member.displayName)
                  }
                  size="icon-sm"
                  variant="ghost"
                >
                  <Trash2 />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function LeaveWorkspace() {
  const leave = useMutation(api.workspaces.leave)
  const navigate = useNavigate()
  const [working, setWorking] = useState(false)

  async function onLeave() {
    if (
      !window.confirm(
        "Leave this workspace? You’ll need an invitation to come back."
      )
    ) {
      return
    }
    setWorking(true)
    try {
      await leave({})
      toast.success("You left the workspace.")
      await navigate({ to: "/w" })
    } catch (reason) {
      toast.error(messageFromError(reason, "Could not leave the workspace."))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Section
      description="You lose access to its projects and tasks. If you’re the last member, the workspace is deleted."
      title="Leave workspace"
    >
      <Button
        className="justify-self-start"
        disabled={working}
        onClick={() => void onLeave()}
        variant="outline"
      >
        Leave workspace
      </Button>
    </Section>
  )
}

function DeleteWorkspace({ current }: { current: Current }) {
  const beginDeletion = useMutation(api.organizations.beginDeletion)
  const navigate = useNavigate()
  const { organizationId, slug } = current.organization
  const [confirmation, setConfirmation] = useState("")
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      await beginDeletion({ organizationId, slug, confirm: true })
      toast.success("The workspace is being deleted.")
      await navigate({ to: "/w" })
    } catch (reason) {
      setError(messageFromError(reason, "Could not delete the workspace."))
      setWorking(false)
    }
  }

  return (
    <Section
      description="Deletes every project, task and Sprint for everyone. This can’t be undone."
      title="Delete workspace"
    >
      <form className="grid gap-3" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="delete-confirmation">
            Type <span className="font-mono">{slug}</span> to confirm
          </Label>
          <Input
            autoComplete="off"
            className="max-w-sm"
            id="delete-confirmation"
            onChange={(event) => setConfirmation(event.target.value)}
            value={confirmation}
          />
        </div>
        <FormError message={error} />
        <Button
          className="justify-self-start"
          disabled={working || confirmation !== slug}
          type="submit"
          variant="destructive"
        >
          {working ? "Deleting…" : "Delete workspace"}
        </Button>
      </form>
    </Section>
  )
}

const DELETE_ACCOUNT_WORD = "delete"

function DeleteAccount() {
  const deleteAccount = useMutation(api.account.deleteAccount)
  const { signOut } = useAuthActions()
  const navigate = useNavigate()
  const [confirmation, setConfirmation] = useState("")
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      await deleteAccount({ confirm: true })
    } catch (reason) {
      setError(messageFromError(reason, "Could not delete your account."))
      setWorking(false)
      return
    }
    clearSavedQueries()
    // The server already ended every session; this clears the local one.
    await signOut().catch(() => undefined)
    await navigate({ to: "/", reloadDocument: true })
  }

  return (
    <Section
      description="Deletes your account and signs you out everywhere. Workspaces where you’re the only member are deleted. In shared ones, your comments and history stay but show “Deleted user”, and if you’re the only admin, the longest-standing member becomes admin. This can’t be undone."
      title="Delete account"
    >
      <form className="grid gap-3" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="delete-account-confirmation">
            Type <span className="font-mono">{DELETE_ACCOUNT_WORD}</span> to
            confirm
          </Label>
          <Input
            autoComplete="off"
            className="max-w-sm"
            id="delete-account-confirmation"
            onChange={(event) => setConfirmation(event.target.value)}
            value={confirmation}
          />
        </div>
        <FormError message={error} />
        <Button
          className="justify-self-start"
          disabled={working || confirmation.trim() !== DELETE_ACCOUNT_WORD}
          type="submit"
          variant="destructive"
        >
          {working ? "Deleting…" : "Delete account"}
        </Button>
      </form>
    </Section>
  )
}
