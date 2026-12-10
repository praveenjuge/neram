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
          <NameForm initialName={me.name ?? ""} />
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
