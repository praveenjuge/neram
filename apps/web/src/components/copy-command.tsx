import { useState } from "react";
import { Check, Copy } from "vadivam-react";

export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="inline-flex max-w-full items-center gap-3 rounded-full border bg-muted/40 py-1 pr-1 pl-4 font-mono text-[13px] tracking-tight">
      <span aria-hidden className="text-muted-foreground select-none">
        $
      </span>
      <code className="truncate">{command}</code>
      <button
        aria-label={copied ? "Copied" : "Copy command"}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background hover:text-foreground"
        onClick={() => void onCopy()}
        type="button"
      >
        {copied ? (
          <Check aria-hidden="true" className="size-3.5" />
        ) : (
          <Copy aria-hidden="true" className="size-3.5" />
        )}
      </button>
    </div>
  );
}
