import { Link } from "@tanstack/react-router"
import { useMutation } from "convex/react"
import { useQuery } from "convex-helpers/react/cache"
import { type FormEvent, useState } from "react"
import { toast } from "sonner"

import { api } from "@neram/convex/api"
import { FormError } from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { authErrorMessage } from "@/lib/auth"
import { messageFromError } from "@/lib/errors"

export function AccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const me = useQuery(api.users.me)
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Your account</DialogTitle>
          <DialogDescription>Signed in as {me?.email ?? "…"}</DialogDescription>
        </DialogHeader>
        {open && me ? (
          <div className="grid gap-6">
            <NameForm initialName={me.name ?? ""} />
            <Separator />
            <PasswordForm email={me.email} />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function NameForm({ initialName }: { initialName: string }) {
  const updateName = useMutation(api.users.updateName)
  const [name, setName] = useState(initialName)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      await updateName({ name: name.trim() })
      toast.success("Name saved.")
    } catch (reason) {
      setError(messageFromError(reason, "Could not save your name."))
    } finally {
      setWorking(false)
    }
  }

  return (
    <form className="grid gap-3" onSubmit={onSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="account-name">Name</Label>
        <Input
          autoComplete="name"
          id="account-name"
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
      </div>
      <FormError message={error} />
      <Button
        className="justify-self-start"
        disabled={working || !name.trim() || name.trim() === initialName}
        type="submit"
        variant="outline"
      >
        {working ? "Saving…" : "Save name"}
      </Button>
    </form>
  )
}

function PasswordForm({ email }: { email: string | null }) {
  const changePassword = useMutation(api.auth.changePassword)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      const result = await changePassword({ currentPassword, newPassword })
      if (result.success) {
        toast.success("Password changed.")
        setCurrentPassword("")
        setNewPassword("")
      } else {
        setError(authErrorMessage(result.userError))
      }
    } catch (reason) {
      setError(messageFromError(reason, "Could not change your password."))
    } finally {
      setWorking(false)
    }
  }

  return (
    <form className="grid gap-3" onSubmit={onSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="account-current-password">Current password</Label>
        <Input
          autoComplete="current-password"
          id="account-current-password"
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
          type="password"
          value={currentPassword}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="account-new-password">New password</Label>
        <Input
          autoComplete="new-password"
          id="account-new-password"
          minLength={10}
          onChange={(event) => setNewPassword(event.target.value)}
          required
          type="password"
          value={newPassword}
        />
      </div>
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={working || !currentPassword || !newPassword}
          type="submit"
          variant="outline"
        >
          {working ? "Saving…" : "Change password"}
        </Button>
        <Link
          className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          search={{ email: email ?? undefined }}
          to="/forgot-password"
        >
          No password yet? Set one by email
        </Link>
      </div>
    </form>
  )
}
