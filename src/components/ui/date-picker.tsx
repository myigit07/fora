"use client";

import * as React from "react";
import { format, isValid, parse } from "date-fns";
import { tr } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useFormItemId } from "@/components/ui/form";

function formatDisplayDate(date: Date) {
  return format(date, "dd MMMM yyyy", { locale: tr });
}

function autoSlash(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const segments: string[] = [];
  segments.push(digits.slice(0, 2));
  if (digits.length > 2) segments.push(digits.slice(2, 4));
  if (digits.length > 4) segments.push(digits.slice(4, 8));
  return segments.join("/");
}

function parseTypedDate(raw: string): Date | undefined {
  const match = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return undefined;
  const parsed = parse(raw.trim(), "d/M/yyyy", new Date());
  return isValid(parsed) ? parsed : undefined;
}

export function DatePicker({
  value,
  onChange,
  placeholder = "GG/AA/YYYY",
  disabled,
}: {
  value?: Date;
  onChange: (date: Date | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [textValue, setTextValue] = React.useState(() =>
    value ? formatDisplayDate(value) : ""
  );
  // Adopt the FormItem's id so a paired <FormLabel htmlFor=...> focuses this
  // input (undefined outside a form → no id rendered).
  const formItemId = useFormItemId();

  React.useEffect(() => {
    // Syncs the display text to the `value` prop except while the user is
    // actively typing — an escape hatch that a render-time derivation can't
    // express as cleanly as this effect does.
    if (!editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTextValue(value ? formatDisplayDate(value) : "");
    }
  }, [value, editing]);

  function commitTypedValue(raw: string) {
    if (raw.trim() === "") {
      onChange(undefined);
      setEditing(false);
      return;
    }
    const parsed = parseTypedDate(raw);
    if (parsed) {
      onChange(parsed);
      setTextValue(formatDisplayDate(parsed));
    } else {
      setTextValue(value ? formatDisplayDate(value) : "");
    }
    setEditing(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative flex items-center">
        <Input
          id={formItemId}
          value={textValue}
          placeholder={placeholder}
          disabled={disabled}
          className={cn("pr-9", !value && !editing && "text-muted-foreground")}
          onFocus={() => setEditing(true)}
          onChange={(e) => {
            setEditing(true);
            setTextValue(autoSlash(e.target.value));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitTypedValue(textValue);
            }
          }}
          onBlur={() => commitTypedValue(textValue)}
        />
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={disabled}
              className="absolute right-1"
            />
          }
        >
          <CalendarIcon className="h-4 w-4" />
          <span className="sr-only">Takvimi aç</span>
        </PopoverTrigger>
      </div>
      <PopoverContent className="w-auto p-0">
        <Calendar
          mode="single"
          locale={tr}
          weekStartsOn={1}
          selected={value}
          onSelect={(date) => {
            onChange(date);
            setTextValue(date ? formatDisplayDate(date) : "");
            setEditing(false);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
