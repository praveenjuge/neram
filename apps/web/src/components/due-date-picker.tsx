import { CalendarIcon, X } from "vadivam-react";
import { useState } from "react";

import { dueDateFromToday, formatDate, parseDueDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function daysUntilNextMonday() {
  const day = new Date().getDay();
  return (8 - day) % 7 || 7;
}

const QUICK_PICKS = [
  { label: "Today", days: () => 0 },
  { label: "Tomorrow", days: () => 1 },
  { label: "Next Monday", days: daysUntilNextMonday },
  { label: "In a week", days: () => 7 },
];

/**
 * Picks an optional due date: a few quick choices plus the browser's own date
 * input. `value` is the stored `yyyy-MM-dd` string (empty when unset);
 * `onChange` receives the next string, with `""` meaning "cleared".
 */
export function DueDatePicker({
  value,
  onChange,
  id,
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = parseDueDate(value);

  function pick(next: string) {
    onChange(next);
    setOpen(false);
  }

  return (
    <div className="flex items-center gap-2">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger asChild>
          <Button
            className={cn("flex-1 justify-start font-normal", !selected && "text-muted-foreground")}
            data-testid={testId}
            id={id}
            type="button"
            variant="outline"
          >
            <CalendarIcon />
            {selected ? formatDate(selected) : "Pick a date"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-60 gap-1 p-2">
          {QUICK_PICKS.map((choice) => {
            const next = dueDateFromToday(choice.days());
            return (
              <Button
                className="justify-between font-normal"
                key={choice.label}
                onClick={() => pick(next)}
                type="button"
                variant={next === value ? "secondary" : "ghost"}
              >
                {choice.label}
                <span className="text-xs text-muted-foreground">
                  {formatDate(parseDueDate(next) ?? new Date())}
                </span>
              </Button>
            );
          })}
          <label className="mt-1 grid gap-1 border-t px-1 pt-2 text-xs text-muted-foreground">
            Other date
            <input
              aria-label="Due date"
              className="h-8 rounded-lg border bg-transparent px-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
              onChange={(event) => {
                if (parseDueDate(event.target.value)) {
                  pick(event.target.value);
                }
              }}
              type="date"
              value={value}
            />
          </label>
        </PopoverContent>
      </Popover>
      {selected ? (
        <Button
          aria-label="Clear due date"
          onClick={() => onChange("")}
          size="icon"
          type="button"
          variant="ghost"
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}
