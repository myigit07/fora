"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CURRENCY_OPTIONS } from "@/lib/labels";

const OTHER = "__OTHER__";

export function CurrencyField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const isKnown = (CURRENCY_OPTIONS as readonly string[]).includes(value);
  const [isOther, setIsOther] = useState(value !== "" && !isKnown);

  if (isOther) {
    return (
      <Input
        placeholder="Para birimi kodu (örn. CHF)"
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
    );
  }

  return (
    <Select
      value={value || undefined}
      onValueChange={(v) => {
        if (v === OTHER) {
          setIsOther(true);
          onChange("");
        } else if (v) {
          onChange(v);
        }
      }}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder="Seçin">
          {(v: string | null) => v || "Seçin"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {CURRENCY_OPTIONS.map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
        <SelectItem value={OTHER}>Diğer</SelectItem>
      </SelectContent>
    </Select>
  );
}
